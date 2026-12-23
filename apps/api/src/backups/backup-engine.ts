import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { copyFile, cp, mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { PassThrough, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { Prisma, PrismaClient, type Backup, type BackupTrigger, type BackupType } from "@prisma/client";

import { EdgeSink, readArchive, sha256File, writeArchive, type ArchiveEntry, type EntryHeader } from "./archive";
import {
  ARCHIVE_NAME,
  archiveName,
  backupsToKeep,
  compareCounts,
  includesDatabase,
  includesFiles,
  keyFingerprint,
  safeToolError,
  splitCommand,
  toolConnection,
} from "./backup.rules";

export type BackupConfig = {
  databaseUrl: string;
  storageDir: string;
  backupDir: string;
  offsiteDir?: string | undefined;
  key: Buffer | null;
  pgDumpCommand: string;
  psqlCommand: string;
  toolsHost?: string | undefined;
  toolsPort?: number | undefined;
  appVersion: string;
};

export type ActivityEntry = { userId: string | null; action: string; description: string; entityId?: string; metadata?: Record<string, unknown> };

export class BackupBusyError extends Error {}
export class BackupConfigError extends Error {}

const DUMP_ENTRY = "database.dump";
const MANIFEST_ENTRY = "manifest.json";
const FILES_PREFIX = "files/";
/** Restored separately: a backup's own history must survive restoring an older backup. */
const HISTORY_TABLE = "backups";

type Manifest = {
  format: 1;
  app: "company-project-hub";
  appVersion: string;
  backupType: BackupType;
  createdAt: string;
  keyId: string;
  database: { entry: string; sizeBytes: number; tables: number; rowCounts: Record<string, number>; migrations: string[] } | null;
  files: { count: number; totalBytes: number } | null;
  /** Variables a recovery needs to set again. Names only, never values. */
  environment: string[];
};

const RECOVERY_ENV = [
  "POSTGRES_DB",
  "POSTGRES_USER",
  "POSTGRES_PASSWORD",
  "DATABASE_URL",
  "APP_ORIGIN",
  "WEB_ORIGIN",
  "COOKIE_SECURE",
  "SESSION_TTL_HOURS",
  "STORAGE_DIR",
  "MAX_UPLOAD_MB",
  "VAULT_ITEM_URL_TEMPLATE",
  "BACKUP_ENCRYPTION_KEY",
  "BACKUP_DIR",
  "BACKUP_OFFSITE_DIR",
  "BACKUP_DAILY_AT",
];

/**
 * Creates, verifies, tests, prunes and restores encrypted backups
 * (PRD §3.17). One operation runs at a time.
 */
export class BackupEngine {
  private busy: string | null = null;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: BackupConfig,
    private readonly record: (entry: ActivityEntry) => Promise<unknown> = async () => undefined,
  ) {}

  get runningOperation() {
    return this.busy;
  }

  /** What stops backups from running, in words for the owner. Empty when ready. */
  problems(): string[] {
    const problems: string[] = [];
    if (!this.config.key) problems.push("BACKUP_ENCRYPTION_KEY is not set, so archives cannot be encrypted.");
    return problems;
  }

  get keyId() {
    return this.config.key ? keyFingerprint(this.config.key) : null;
  }

  private requireKey(): Buffer {
    if (!this.config.key) throw new BackupConfigError("Backups are not configured: set BACKUP_ENCRYPTION_KEY.");
    return this.config.key;
  }

  private async exclusive<T>(operation: string, run: () => Promise<T>): Promise<T> {
    if (this.busy) throw new BackupBusyError(`Another backup operation is running (${this.busy}).`);
    this.busy = operation;
    try {
      return await run();
    } finally {
      this.busy = null;
    }
  }

  archivePath(fileName: string, offsite = false) {
    if (!ARCHIVE_NAME.test(fileName)) throw new Error("Unexpected archive name");
    const dir = offsite ? this.config.offsiteDir : this.config.backupDir;
    if (!dir) throw new Error("No offsite folder is configured");
    return join(dir, fileName);
  }

  /** Rows left RUNNING by a stopped process can never finish. */
  async markInterrupted() {
    const stale = await this.prisma.backup.findMany({ where: { status: "RUNNING" }, select: { id: true, filePath: true } });
    for (const row of stale) {
      if (row.filePath) await rm(this.archivePath(row.filePath), { force: true });
      await this.prisma.backup.update({
        where: { id: row.id },
        data: { status: "FAILED", error: "Interrupted: the server stopped before the backup finished.", completedAt: new Date() },
      });
    }
    return stale.length;
  }

  // ---------------------------------------------------------------------------
  // Create
  // ---------------------------------------------------------------------------

  /**
   * Starts a backup and returns its RUNNING row at once. `done` settles when
   * the backup is verified or has failed; it never rejects.
   */
  async start(type: BackupType, trigger: BackupTrigger, userId: string | null): Promise<{ row: Backup; done: Promise<Backup> }> {
    const key = this.requireKey();
    if (this.busy) throw new BackupBusyError(`Another backup operation is running (${this.busy}).`);
    this.busy = `${type.toLowerCase()} backup`;
    let row: Backup;
    try {
      row = await this.prisma.backup.create({ data: { backupType: type, trigger, createdById: userId, keyId: keyFingerprint(key) } });
    } catch (error) {
      this.busy = null;
      throw error;
    }
    const done = this.runBackup(row, key)
      .catch(async (error: unknown) => this.fail(row.id, error))
      .finally(() => {
        this.busy = null;
      });
    return { row, done };
  }

  /** Runs a backup to completion. */
  async create(type: BackupType, trigger: BackupTrigger, userId: string | null) {
    return (await this.start(type, trigger, userId)).done;
  }

  private async fail(id: string, error: unknown): Promise<Backup> {
    const message = safeToolError(error instanceof Error ? error.message : String(error));
    const row = await this.prisma.backup.findUnique({ where: { id } });
    if (row?.filePath) await rm(this.archivePath(row.filePath), { force: true });
    const failed = await this.prisma.backup.update({
      where: { id },
      data: { status: "FAILED", error: message || "Backup failed", completedAt: new Date(), filePath: null, sizeBytes: null, checksum: null },
    });
    await this.record({ userId: row?.createdById ?? null, action: "BACKUP_FAILED", entityId: id, description: `${label(failed.backupType)} backup failed` });
    return failed;
  }

  private async runBackup(row: Backup, key: Buffer): Promise<Backup> {
    const type = row.backupType;
    await mkdir(this.config.backupDir, { recursive: true });
    const work = await mkdtemp(join(this.config.backupDir, ".work-"));
    try {
      const entries: ArchiveEntry[] = [];
      let database: Manifest["database"] = null;
      let files: Manifest["files"] = null;

      if (includesDatabase(type)) {
        const { rowCounts, migrations } = await this.databaseFacts(this.prisma);
        const dumpPath = join(work, DUMP_ENTRY);
        await this.dumpDatabase(dumpPath);
        const info = await stat(dumpPath);
        database = { entry: DUMP_ENTRY, sizeBytes: info.size, tables: Object.keys(rowCounts).length, rowCounts, migrations };
        entries.push({ name: DUMP_ENTRY, size: info.size, sha256: await sha256File(dumpPath), open: () => createReadStream(dumpPath) });
      }

      if (includesFiles(type)) {
        const listed = await this.listStorage();
        let totalBytes = 0;
        for (const file of listed) {
          const info = await stat(file.path);
          totalBytes += info.size;
          entries.push({ name: FILES_PREFIX + file.name, size: info.size, sha256: await sha256File(file.path), open: () => createReadStream(file.path) });
        }
        files = { count: listed.length, totalBytes };
      }

      const manifest: Manifest = {
        format: 1,
        app: "company-project-hub",
        appVersion: this.config.appVersion,
        backupType: type,
        createdAt: row.startedAt.toISOString(),
        keyId: keyFingerprint(key),
        database,
        files,
        environment: RECOVERY_ENV,
      };
      const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2), "utf8");
      const manifestPath = join(work, MANIFEST_ENTRY);
      await writeFile(manifestPath, manifestBytes, { mode: 0o600 });
      entries.unshift({
        name: MANIFEST_ENTRY,
        size: manifestBytes.length,
        sha256: createHash("sha256").update(manifestBytes).digest("hex"),
        open: () => createReadStream(manifestPath),
      });

      const fileName = archiveName(type, row.startedAt, row.id.replace(/-/g, ""));
      await this.prisma.backup.update({ where: { id: row.id }, data: { filePath: fileName } });
      const written = await writeArchive(this.archivePath(fileName), key, entries);
      await this.prisma.backup.update({
        where: { id: row.id },
        data: {
          sizeBytes: BigInt(written.sizeBytes),
          checksum: written.checksum,
          completedAt: new Date(),
          manifest: manifest as unknown as Prisma.InputJsonValue,
        },
      });
    } finally {
      await rm(work, { recursive: true, force: true });
    }

    // A backup only counts once it has been read back and, when it holds the
    // database, restored into a scratch database (PRD §3.17).
    await this.verifyInternal(row.id);
    if (includesDatabase(type)) {
      const check = await this.restoreCheckInternal(row.id);
      if (!check.ok) throw new Error(`Restore test failed: ${check.error ?? "see the restore check"}`);
    }
    let verified = await this.prisma.backup.update({ where: { id: row.id }, data: { status: "VERIFIED", verifiedAt: new Date(), error: null } });
    verified = await this.copyOffsite(verified);
    await this.record({
      userId: row.createdById,
      action: "BACKUP_VERIFIED",
      entityId: row.id,
      description: `${label(type)} backup created and verified`,
      metadata: { sizeBytes: Number(verified.sizeBytes ?? 0), trigger: row.trigger },
    });
    return verified;
  }

  /** Exact row counts of every table, plus applied migrations. */
  private async databaseFacts(client: PrismaClient) {
    const tables = await client.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;
    const rowCounts: Record<string, number> = {};
    for (const { tablename } of tables) {
      const quoted = `"public"."${tablename.replace(/"/g, '""')}"`;
      const [result] = await client.$queryRawUnsafe<{ count: bigint }[]>(`SELECT count(*)::bigint AS count FROM ${quoted}`);
      rowCounts[tablename] = Number(result?.count ?? 0);
    }
    let migrations: string[] = [];
    if (tables.some((table) => table.tablename === "_prisma_migrations")) {
      const rows = await client.$queryRaw<{ migration_name: string }[]>`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`;
      migrations = rows.map((item) => item.migration_name);
    }
    return { rowCounts, migrations };
  }

  private connection() {
    return toolConnection(this.config.databaseUrl, this.config.toolsHost, this.config.toolsPort);
  }

  /**
   * Runs a database tool with PGPASSWORD in its environment (never on the
   * command line). stdout goes to `output` or is discarded.
   */
  private runTool(command: string, args: string[], options: { output?: Writable; input?: (stdin: Writable) => Promise<void> } = {}) {
    const [program, ...prefix] = splitCommand(command);
    const child = spawn(program!, [...prefix, ...args], {
      env: { ...process.env, PGPASSWORD: this.connection().password, PGCONNECT_TIMEOUT: "15" },
      stdio: [options.input ? "pipe" : "ignore", options.output ? "pipe" : "ignore", "pipe"],
      windowsHide: true,
    });
    let stderr = "";
    child.stderr!.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString("utf8")).slice(-4000);
    });
    const exited = new Promise<number>((resolveExit, reject) => {
      child.on("error", (error) => reject(new Error(`Could not start ${program}: ${error.message}`)));
      child.on("close", (code) => resolveExit(code ?? 1));
    });
    const piped = options.output ? pipeline(child.stdout!, options.output) : Promise.resolve();
    let fed: Promise<void> = Promise.resolve();
    if (options.input && child.stdin) {
      child.stdin.on("error", () => undefined); // the tool may exit early; its exit code reports why
      fed = options.input(child.stdin);
    }
    return {
      kill: () => child.kill(),
      async wait() {
        const [code] = await Promise.all([exited, piped, fed]);
        return { code, stderr: safeToolError(stderr) };
      },
    };
  }

  /** Checks that pg_dump and psql can be started, and reports their versions. */
  async toolVersions() {
    const check = async (command: string) => {
      const output = new PassThrough();
      let text = "";
      output.on("data", (chunk: Buffer) => {
        text += chunk.toString("utf8");
      });
      try {
        const { code, stderr } = await this.runTool(command, ["--version"], { output }).wait();
        return code === 0 ? { ok: true, version: text.trim().slice(0, 120) } : { ok: false, error: stderr || `exit ${code}` };
      } catch (error) {
        return { ok: false, error: safeToolError((error as Error).message) };
      }
    };
    const [pgDump, psql] = await Promise.all([check(this.config.pgDumpCommand), check(this.config.psqlCommand)]);
    return { pgDump, psql };
  }

  private async dumpDatabase(path: string) {
    const db = this.connection();
    const output = createWriteStream(path, { mode: 0o600 });
    const tool = this.runTool(
      this.config.pgDumpCommand,
      ["--format=plain", "--clean", "--if-exists", "--no-owner", "--no-privileges", `--exclude-table-data=public.${HISTORY_TABLE}`, `--dbname=${db.url()}`],
      { output },
    );
    const { code, stderr } = await tool.wait();
    if (code !== 0) throw new Error(`pg_dump failed (exit ${code}): ${stderr || "no output"}`);
  }

  private async listStorage() {
    const root = resolve(this.config.storageDir);
    const skip = resolve(this.config.backupDir);
    const found: { path: string; name: string }[] = [];
    const walk = async (dir: string) => {
      let items;
      try {
        items = await readdir(dir, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        throw error;
      }
      for (const item of items) {
        const path = join(dir, item.name);
        if (path === skip || path.startsWith(skip + sep)) continue;
        if (item.isDirectory()) await walk(path);
        else if (item.isFile()) found.push({ path, name: relative(root, path).split(sep).join("/") });
      }
    };
    await walk(root);
    return found.sort((a, b) => a.name.localeCompare(b.name));
  }

  // ---------------------------------------------------------------------------
  // Verify and restore test
  // ---------------------------------------------------------------------------

  private async loadArchive(id: string) {
    const row = await this.prisma.backup.findUnique({ where: { id } });
    if (!row) throw new Error("Backup not found");
    if (!row.filePath || row.status === "PRUNED") throw new Error("This backup has no archive file any more");
    // A different key is a configuration problem, not a damaged backup: say so and leave its status alone.
    if (row.keyId && this.keyId && row.keyId !== this.keyId) {
      throw new BackupConfigError(`This backup was encrypted with key ${row.keyId}, but the configured key is ${this.keyId}. Configure the key that made it.`);
    }
    return { row, path: this.archivePath(row.filePath) };
  }

  /** Reads the whole archive back and checks it against what was recorded. */
  private async verifyArchive(path: string, key: Buffer, expected: { checksum?: string | null; manifest?: Manifest | null }) {
    if (expected.checksum) {
      const actual = await sha256File(path);
      if (actual !== expected.checksum) throw new Error("The archive file does not match its recorded checksum");
    }
    const dump = new EdgeSink(512);
    let manifest: Manifest | null = null;
    const manifestChunks: Buffer[] = [];
    const { entries } = await readArchive(path, key, (header: EntryHeader) => {
      if (header.name === DUMP_ENTRY) return dump.writable();
      if (header.name === MANIFEST_ENTRY) {
        const sink = new PassThrough();
        sink.on("data", (chunk: Buffer) => manifestChunks.push(chunk));
        return sink;
      }
      return null;
    }).catch((error: Error) => {
      if (/unable to authenticate|unsupported state/i.test(error.message)) {
        throw new Error("The archive could not be decrypted: wrong key or a damaged file");
      }
      throw error;
    });
    if (manifestChunks.length) manifest = JSON.parse(Buffer.concat(manifestChunks).toString("utf8")) as Manifest;
    if (!manifest || manifest.format !== 1) throw new Error("The archive has no readable manifest");

    const names = new Set(entries.map((entry) => entry.name));
    const fileEntries = entries.filter((entry) => entry.name.startsWith(FILES_PREFIX));
    if (manifest.database) {
      if (!names.has(DUMP_ENTRY)) throw new Error("The database dump is missing from the archive");
      const head = dump.head.toString("utf8");
      const tail = dump.tail.toString("utf8");
      if (!head.includes("PostgreSQL database dump")) throw new Error("The database dump does not start like a pg_dump file");
      if (!tail.includes("PostgreSQL database dump complete")) throw new Error("The database dump is incomplete");
    }
    if (manifest.files && fileEntries.length !== manifest.files.count) {
      throw new Error(`The archive holds ${fileEntries.length} files but the manifest lists ${manifest.files.count}`);
    }
    for (const entry of fileEntries) assertSafeEntryName(entry.name);
    return { manifest, entries: entries.length, files: fileEntries.length };
  }

  private async verifyInternal(id: string) {
    const key = this.requireKey();
    const { row, path } = await this.loadArchive(id);
    const result = await this.verifyArchive(path, key, { checksum: row.checksum, manifest: row.manifest as Manifest | null });
    await this.prisma.backup.update({ where: { id }, data: { verifiedAt: new Date() } });
    return result;
  }

  /** Re-checks an existing archive. A failure marks the backup FAILED: it can no longer be relied on. */
  async verify(id: string, userId: string | null) {
    return this.exclusive("verification", async () => {
      try {
        const result = await this.verifyInternal(id);
        await this.prisma.backup.updateMany({ where: { id, status: "FAILED", error: { startsWith: "Verification failed" } }, data: { status: "VERIFIED", error: null } });
        await this.record({ userId, action: "BACKUP_VERIFY", entityId: id, description: "Backup archive verified" });
        return { ok: true as const, entries: result.entries, files: result.files };
      } catch (error) {
        if (error instanceof BackupConfigError) throw error;
        const message = safeToolError((error as Error).message);
        await this.prisma.backup.updateMany({ where: { id, status: { not: "PRUNED" } }, data: { status: "FAILED", error: `Verification failed: ${message}` } });
        await this.record({ userId, action: "BACKUP_VERIFY_FAILED", entityId: id, description: "Backup archive failed verification" });
        return { ok: false as const, error: message };
      }
    });
  }

  /**
   * Restores the archive's database dump into a temporary database, compares
   * row counts with those recorded at backup time, then drops it. The live
   * database is never touched.
   */
  private async restoreCheckInternal(id: string) {
    const key = this.requireKey();
    const { row, path } = await this.loadArchive(id);
    const manifest = row.manifest as Manifest | null;
    if (!manifest?.database) throw new Error("This backup has no database dump to test");

    const started = Date.now();
    const scratch = `cph_restore_check_${randomBytes(4).toString("hex")}`;
    const db = this.connection();
    let result: { ok: boolean; error?: string; tables?: number; rows?: number; missing?: string[]; differences?: unknown[] };
    try {
      await this.prisma.$executeRawUnsafe(`CREATE DATABASE "${scratch}"`);
      await this.restoreDump(path, key, db.url(scratch));
      const scratchUrl = new URL(this.config.databaseUrl);
      scratchUrl.pathname = `/${scratch}`;
      const client = new PrismaClient({ datasourceUrl: scratchUrl.toString(), log: ["error"] });
      try {
        const { rowCounts } = await this.databaseFacts(client);
        const { missing, differences } = compareCounts(manifest.database.rowCounts, rowCounts, [HISTORY_TABLE]);
        result = {
          ok: missing.length === 0,
          tables: Object.keys(rowCounts).length,
          rows: Object.entries(rowCounts).reduce((sum, [table, count]) => (table === HISTORY_TABLE ? sum : sum + count), 0),
          missing,
          differences,
          ...(missing.length ? { error: `Tables missing after restore: ${missing.join(", ")}` } : {}),
        };
      } finally {
        await client.$disconnect();
      }
    } catch (error) {
      result = { ok: false, error: safeToolError((error as Error).message) };
    } finally {
      await this.prisma.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${scratch}" WITH (FORCE)`).catch(() => undefined);
    }
    const check = { ...result, durationMs: Date.now() - started, at: new Date().toISOString() };
    await this.prisma.backup.update({
      where: { id },
      data: { restoreCheckedAt: new Date(), restoreCheck: check as Prisma.InputJsonValue },
    });
    return check;
  }

  async restoreCheck(id: string, userId: string | null) {
    return this.exclusive("restore test", async () => {
      const check = await this.restoreCheckInternal(id);
      await this.record({
        userId,
        action: check.ok ? "BACKUP_RESTORE_TEST" : "BACKUP_RESTORE_TEST_FAILED",
        entityId: id,
        description: check.ok ? "Backup restored into a scratch database and checked" : "Backup restore test failed",
      });
      return check;
    });
  }

  /** Streams the archive's dump into psql against `targetUrl` in one transaction. */
  private async restoreDump(path: string, key: Buffer, targetUrl: string) {
    const input = new PassThrough();
    const tool = this.runTool(this.config.psqlCommand, ["--quiet", "--no-psqlrc", "-v", "ON_ERROR_STOP=1", "--single-transaction", `--dbname=${targetUrl}`], {
      input: async (stdin) => {
        await pipeline(input, stdin).catch(() => input.destroy());
      },
    });
    // On a read error, stop psql before its input closes: with --single-transaction
    // an orderly end of input would commit what it had received so far.
    const reading = readArchive(path, key, (header) => (header.name === DUMP_ENTRY ? input : null)).then(
      (read) => {
        input.end();
        return read;
      },
      (error: unknown) => {
        tool.kill();
        input.destroy();
        throw error;
      },
    );
    const [read, { code, stderr }] = await Promise.all([reading, tool.wait()]);
    if (!read.entries.some((entry) => entry.name === DUMP_ENTRY)) throw new Error("The archive has no database dump");
    if (code !== 0) throw new Error(`psql failed (exit ${code}): ${stderr || "no output"}`);
  }

  // ---------------------------------------------------------------------------
  // Offsite copy, retention, delete
  // ---------------------------------------------------------------------------

  private async copyOffsite(row: Backup): Promise<Backup> {
    if (!this.config.offsiteDir || !row.filePath) return row;
    try {
      await mkdir(this.config.offsiteDir, { recursive: true });
      const target = this.archivePath(row.filePath, true);
      await copyFile(this.archivePath(row.filePath), `${target}.partial`);
      if ((await sha256File(`${target}.partial`)) !== row.checksum) throw new Error("the copy does not match the original");
      await rename(`${target}.partial`, target);
      return this.prisma.backup.update({ where: { id: row.id }, data: { offsiteCopiedAt: new Date() } });
    } catch (error) {
      // The local archive is fine; record the problem so the owner sees it.
      return this.prisma.backup.update({ where: { id: row.id }, data: { error: `Offsite copy failed: ${safeToolError((error as Error).message)}` } });
    }
  }

  private async removeFiles(fileName: string | null) {
    if (!fileName) return;
    await rm(this.archivePath(fileName), { force: true });
    if (this.config.offsiteDir) await rm(this.archivePath(fileName, true), { force: true });
  }

  /** Applies the 14-day / 8-week / 12-month policy to verified backups of each type. */
  async prune(userId: string | null, now = new Date()) {
    return this.exclusive("pruning", async () => {
      const verified = await this.prisma.backup.findMany({ where: { status: "VERIFIED" }, select: { id: true, startedAt: true, backupType: true, filePath: true } });
      const pruned: string[] = [];
      for (const type of ["FULL", "DATABASE", "FILES"] as const) {
        const ofType = verified.filter((item) => item.backupType === type);
        const keep = backupsToKeep(ofType, now);
        for (const item of ofType) {
          if (keep.has(item.id)) continue;
          await this.removeFiles(item.filePath);
          await this.prisma.backup.update({ where: { id: item.id }, data: { status: "PRUNED", prunedAt: now } });
          pruned.push(item.id);
        }
      }
      // Failed runs leave nothing worth keeping on disk.
      const failed = await this.prisma.backup.findMany({ where: { status: "FAILED", filePath: { not: null } }, select: { id: true, filePath: true } });
      for (const item of failed) {
        await this.removeFiles(item.filePath);
        await this.prisma.backup.update({ where: { id: item.id }, data: { filePath: null } });
      }
      if (pruned.length) await this.record({ userId, action: "BACKUP_PRUNE", description: `Retention policy removed ${pruned.length} old backup(s)` });
      return { pruned: pruned.length, kept: verified.length - pruned.length };
    });
  }

  async remove(id: string, userId: string | null) {
    return this.exclusive("delete", async () => {
      const row = await this.prisma.backup.findUnique({ where: { id } });
      if (!row) return null;
      if (row.status === "RUNNING") throw new BackupBusyError("A running backup cannot be deleted.");
      await this.removeFiles(row.filePath);
      await this.prisma.backup.delete({ where: { id } });
      await this.record({ userId, action: "BACKUP_DELETE", entityId: id, description: `${label(row.backupType)} backup deleted` });
      return row;
    });
  }

  // ---------------------------------------------------------------------------
  // Restore (command line only)
  // ---------------------------------------------------------------------------

  /**
   * Replaces the live database and/or stored files with an archive's
   * contents. Verifies the archive first, takes a safety backup of the
   * current state, keeps the replaced files aside, and carries the backup
   * history across. Run from the command line with the app stopped or idle.
   */
  async restore(source: { id: string } | { file: string }, options: { database: boolean; files: boolean; safetyBackup: boolean; log?: (line: string) => void }) {
    const key = this.requireKey();
    const log = options.log ?? (() => undefined);
    let path: string;
    let checksum: string | null = null;
    if ("id" in source) {
      const loaded = await this.loadArchive(source.id);
      path = loaded.path;
      checksum = loaded.row.checksum;
    } else {
      path = resolve(source.file);
    }

    log("Verifying the archive…");
    const { manifest } = await this.verifyArchive(path, key, { checksum });
    const doDatabase = options.database && !!manifest.database;
    const doFiles = options.files && !!manifest.files;
    if (!doDatabase && !doFiles) throw new Error("Nothing to restore: the archive does not hold what was asked for");

    if (options.safetyBackup) {
      log("Taking a safety backup of the current state…");
      const safety = await this.create(doDatabase && doFiles ? "FULL" : doDatabase ? "DATABASE" : "FILES", "PRE_RESTORE", null);
      if (safety.status !== "VERIFIED") throw new Error(`The safety backup failed, so nothing was restored: ${safety.error ?? "unknown error"}`);
      log(`Safety backup ${safety.id} verified.`);
    }

    return this.exclusive("restore", async () => {
      const stamp = new Date().toISOString().replace(/[-:.]/g, "");
      const staging = join(this.config.backupDir, `.restore-${stamp}`);
      const history = await this.prisma.backup.findMany();
      const summary: { database: boolean; files: number; replacedFilesKeptAt: string | null } = { database: false, files: 0, replacedFilesKeptAt: null };

      try {
        if (doFiles) {
          log("Extracting files…");
          const root = join(staging, "files");
          await mkdir(root, { recursive: true });
          await readArchive(path, key, async (header) => {
            if (!header.name.startsWith(FILES_PREFIX)) return null;
            const target = safeTarget(root, header.name);
            await mkdir(dirname(target), { recursive: true });
            summary.files += 1;
            return createWriteStream(target, { mode: 0o600 });
          });
        }

        if (doDatabase) {
          log("Restoring the database (one transaction)…");
          await this.restoreDump(path, key, this.connection().url());
          summary.database = true;
          // The dump never carries backup history; put the current history back.
          const users = new Set((await this.prisma.user.findMany({ select: { id: true } })).map((user) => user.id));
          await this.prisma.backup.deleteMany();
          if (history.length) {
            await this.prisma.backup.createMany({
              data: history.map((item) => ({
                ...item,
                manifest: (item.manifest ?? Prisma.JsonNull) as Prisma.InputJsonValue,
                restoreCheck: (item.restoreCheck ?? Prisma.JsonNull) as Prisma.InputJsonValue,
                createdById: item.createdById && users.has(item.createdById) ? item.createdById : null,
              })),
            });
          }
        }

        if (doFiles) {
          log("Swapping in the restored files…");
          const aside = join(this.config.backupDir, `.replaced-files-${stamp}`);
          await mkdir(aside, { recursive: true });
          await mkdir(this.config.storageDir, { recursive: true });
          for (const item of await readdir(this.config.storageDir)) {
            await moveEntry(join(this.config.storageDir, item), join(aside, item));
          }
          for (const item of await readdir(join(staging, "files"))) {
            await moveEntry(join(staging, "files", item), join(this.config.storageDir, item));
          }
          summary.replacedFilesKeptAt = aside;
        }
      } finally {
        await rm(staging, { recursive: true, force: true });
      }

      await this.record({
        userId: null,
        action: "BACKUP_RESTORE",
        description: `Restored ${[summary.database ? "the database" : null, summary.files ? `${summary.files} file(s)` : null].filter(Boolean).join(" and ")} from a backup`,
        metadata: { manifestCreatedAt: manifest.createdAt, backupType: manifest.backupType },
      });
      return { ...summary, manifest: { createdAt: manifest.createdAt, backupType: manifest.backupType, appVersion: manifest.appVersion } };
    });
  }
}

/** Rename, or copy and delete when the folders are on different volumes. */
async function moveEntry(from: string, to: string) {
  try {
    await rename(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    await cp(from, to, { recursive: true, errorOnExist: true, force: false });
    await rm(from, { recursive: true, force: true });
  }
}

function assertSafeEntryName(name: string) {
  const rest = name.slice(FILES_PREFIX.length);
  if (!rest || rest.startsWith("/") || rest.includes("\\") || rest.split("/").some((part) => part === ".." || part === "." || part === "") || /^[A-Za-z]:/.test(rest)) {
    throw new Error(`Unsafe file name in archive: ${name}`);
  }
}

/** Resolves an archive file entry inside `root`, refusing anything that would land outside it. */
function safeTarget(root: string, name: string) {
  assertSafeEntryName(name);
  const target = resolve(root, ...name.slice(FILES_PREFIX.length).split("/"));
  if (!target.startsWith(resolve(root) + sep)) throw new Error(`Unsafe file name in archive: ${name}`);
  return target;
}

function label(type: BackupType) {
  return type === "FULL" ? "Full" : type === "DATABASE" ? "Database" : "Files";
}

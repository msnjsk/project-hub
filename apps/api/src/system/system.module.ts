import { randomBytes } from "node:crypto";
import { mkdir, rm, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { appVersion } from "../backups/backup.config";
import { BackupsModule, BackupsService } from "../backups/backups.module";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";

type Check = { ok: boolean; detail: string };

/**
 * Detailed health for the Settings page and monitoring (PRD §4.3, §9).
 * Reports states and sizes, never configuration values or secrets.
 */
@Injectable()
export class SystemService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly backups: BackupsService,
  ) {}

  private async database(): Promise<Check & { latencyMs: number | null; migrations: number }> {
    const started = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      const latencyMs = Date.now() - started;
      const [row] = await this.prisma.$queryRaw<{ count: bigint }[]>`SELECT count(*)::bigint AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
      const migrations = Number(row?.count ?? 0);
      return { ok: true, detail: `Connected in ${latencyMs} ms, ${migrations} migrations applied`, latencyMs, migrations };
    } catch {
      return { ok: false, detail: "The database cannot be reached", latencyMs: null, migrations: 0 };
    }
  }

  /** Writes and removes a probe file, then reports free space. */
  private async folder(path: string, label: string): Promise<Check & { freeBytes: number | null; totalBytes: number | null }> {
    try {
      await mkdir(path, { recursive: true });
      const probe = join(path, `.probe-${randomBytes(4).toString("hex")}`);
      await writeFile(probe, "ok");
      await rm(probe, { force: true });
      const info = await statfs(path);
      const freeBytes = info.bavail * info.bsize;
      const totalBytes = info.blocks * info.bsize;
      const lowSpace = freeBytes < 1024 ** 3 || freeBytes / totalBytes < 0.05;
      return {
        ok: !lowSpace,
        detail: lowSpace ? `${label} is writable but low on space` : `${label} is writable`,
        freeBytes,
        totalBytes,
      };
    } catch {
      return { ok: false, detail: `${label} is not writable`, freeBytes: null, totalBytes: null };
    }
  }

  async health() {
    const [database, storage, backupFolder, backups, tools] = await Promise.all([
      this.database(),
      this.folder(env.STORAGE_DIR, "File storage"),
      this.folder(env.BACKUP_DIR, "Backup folder"),
      this.backups.status(),
      this.backups.toolCheck(),
    ]);
    const backupCheck: Check = {
      ok: backups.health === "OK",
      detail:
        backups.health === "OK"
          ? "A verified backup exists from the last 36 hours"
          : backups.health === "STALE"
            ? "The last verified backup is older than 36 hours"
            : backups.health === "NONE"
              ? "No verified backup yet"
              : "Backups are not configured",
    };
    const toolsCheck: Check = {
      ok: tools.pgDump.ok && tools.psql.ok,
      detail: tools.pgDump.ok && tools.psql.ok ? "pg_dump and psql are available" : "pg_dump or psql cannot be started",
    };
    return {
      status: database.ok && storage.ok && backupFolder.ok && backupCheck.ok && toolsCheck.ok ? "ok" : database.ok ? "degraded" : "error",
      version: appVersion(),
      node: process.version,
      environment: env.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
      checks: { database, storage, backupFolder, backups: backupCheck, backupTools: toolsCheck },
      tools,
      security: {
        cookieSecure: env.COOKIE_SECURE,
        sessionHours: env.SESSION_TTL_HOURS,
        backupEncryption: backups.configured,
        offsiteCopy: !!env.BACKUP_OFFSITE_DIR,
        dailySchedule: env.BACKUP_DAILY_AT || null,
        vaultLinks: !!env.VAULT_ITEM_URL_TEMPLATE,
      },
    };
  }
}

@ApiTags("system")
@Controller("system")
export class SystemController {
  constructor(private readonly system: SystemService) {}

  @Get("health")
  health() {
    return this.system.health();
  }
}

@Module({
  imports: [BackupsModule],
  controllers: [SystemController],
  providers: [SystemService],
})
export class SystemModule {}

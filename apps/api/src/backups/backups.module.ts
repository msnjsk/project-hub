import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";

import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Backup } from "@prisma/client";
import type { Response } from "express";
import { z } from "zod";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { ReportsModule } from "../reports/reports.controller";
import { ReportsService } from "../reports/reports.service";
import { BackupBusyError, BackupConfigError, BackupEngine } from "./backup-engine";
import { appVersion, backupConfigFromEnv } from "./backup.config";
import { BACKUP_TYPES, RETENTION, dailyRunDue, nextDailyRun } from "./backup.rules";

const createBackupSchema = z.object({ type: z.enum(BACKUP_TYPES).default("FULL") });
const listQuerySchema = z.object({
  status: z.enum(["RUNNING", "VERIFIED", "FAILED", "PRUNED"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

type Manifest = {
  appVersion?: string;
  database?: { sizeBytes: number; tables: number; rowCounts: Record<string, number>; migrations: string[] } | null;
  files?: { count: number; totalBytes: number } | null;
};

const TOOL_CACHE_MS = 5 * 60 * 1000;

@Injectable()
export class BackupsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BackupsService.name);
  readonly engine: BackupEngine;
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;
  private tools: { at: number; value: Awaited<ReturnType<BackupEngine["toolVersions"]>> } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly reports: ReportsService,
  ) {
    this.engine = new BackupEngine(prisma, backupConfigFromEnv(), (entry) =>
      this.activity.record({
        userId: entry.userId,
        entityType: "BACKUP",
        entityId: entry.entityId ?? null,
        action: entry.action,
        description: entry.description,
        metadata: (entry.metadata ?? {}) as never,
      }),
    );
  }

  async onApplicationBootstrap() {
    const interrupted = await this.engine.markInterrupted();
    if (interrupted) this.logger.warn(`Marked ${interrupted} interrupted backup(s) as failed`);
    this.reports.register({
      key: "backups",
      title: "Backup history",
      description: "Every backup with its type, status, size, verification and restore test.",
      build: () => this.report(),
    });
    if (env.BACKUP_DAILY_AT && env.NODE_ENV !== "test") {
      this.timer = setInterval(() => void this.tick(), 60_000);
      this.timer.unref();
      this.logger.log(`Daily backup scheduled at ${env.BACKUP_DAILY_AT} (server time)`);
    }
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Starts the daily full backup once its time has passed, then applies retention. */
  private async tick() {
    if (this.ticking || this.engine.runningOperation || !env.BACKUP_DAILY_AT || this.engine.problems().length) return;
    this.ticking = true;
    try {
      const last = await this.prisma.backup.findFirst({ where: { trigger: "SCHEDULED" }, orderBy: { startedAt: "desc" }, select: { startedAt: true } });
      if (!dailyRunDue(env.BACKUP_DAILY_AT, new Date(), last?.startedAt ?? null)) return;
      const { done } = await this.engine.start("FULL", "SCHEDULED", null);
      const result = await done;
      this.logger.log(`Scheduled backup ${result.id} finished: ${result.status}`);
      await this.engine.prune(null);
    } catch (error) {
      this.logger.error(`Scheduled backup could not run: ${(error as Error).message}`);
    } finally {
      this.ticking = false;
    }
  }

  private wrap<T>(promise: Promise<T>): Promise<T> {
    return promise.catch((error: unknown) => {
      if (error instanceof BackupBusyError) throw new ConflictException(error.message);
      if (error instanceof BackupConfigError) throw new BadRequestException(error.message);
      if (error instanceof Error && /^Backup not found$/.test(error.message)) throw new NotFoundException("Backup not found");
      if (error instanceof Error && /no archive file/.test(error.message)) throw new ConflictException(error.message);
      throw error;
    });
  }

  present(row: Backup) {
    const manifest = row.manifest as Manifest | null;
    const rowCounts = manifest?.database?.rowCounts ?? {};
    return {
      id: row.id,
      backupType: row.backupType,
      status: row.status,
      trigger: row.trigger,
      fileName: row.filePath,
      sizeBytes: row.sizeBytes === null ? null : Number(row.sizeBytes),
      checksum: row.checksum,
      keyId: row.keyId,
      keyMatches: !!row.keyId && row.keyId === this.engine.keyId,
      error: row.error,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      verifiedAt: row.verifiedAt,
      restoreCheckedAt: row.restoreCheckedAt,
      restoreCheck: row.restoreCheck,
      offsiteCopiedAt: row.offsiteCopiedAt,
      prunedAt: row.prunedAt,
      durationMs: row.completedAt ? row.completedAt.getTime() - row.startedAt.getTime() : null,
      contents: manifest
        ? {
            appVersion: manifest.appVersion ?? null,
            database: manifest.database ? { sizeBytes: manifest.database.sizeBytes, tables: manifest.database.tables, rows: Object.values(rowCounts).reduce((sum, count) => sum + count, 0), migrations: manifest.database.migrations.length } : null,
            files: manifest.files ?? null,
          }
        : null,
    };
  }

  async toolCheck(refresh = false) {
    if (refresh || !this.tools || Date.now() - this.tools.at > TOOL_CACHE_MS) {
      this.tools = { at: Date.now(), value: await this.engine.toolVersions() };
    }
    return this.tools.value;
  }

  async status() {
    const [lastVerified, lastFailed, running, totals, count] = await Promise.all([
      this.prisma.backup.findFirst({ where: { status: "VERIFIED" }, orderBy: { startedAt: "desc" } }),
      this.prisma.backup.findFirst({ where: { status: "FAILED" }, orderBy: { startedAt: "desc" } }),
      this.prisma.backup.findFirst({ where: { status: "RUNNING" }, orderBy: { startedAt: "desc" } }),
      this.prisma.backup.aggregate({ where: { status: "VERIFIED" }, _sum: { sizeBytes: true }, _count: true }),
      this.prisma.backup.count(),
    ]);
    const problems = this.engine.problems();
    const ageHours = lastVerified ? (Date.now() - lastVerified.startedAt.getTime()) / 3_600_000 : null;
    return {
      configured: problems.length === 0,
      problems,
      keyId: this.engine.keyId,
      backupDir: env.BACKUP_DIR,
      offsiteDir: env.BACKUP_OFFSITE_DIR ?? null,
      schedule: env.BACKUP_DAILY_AT ? { dailyAt: env.BACKUP_DAILY_AT, nextRun: nextDailyRun(env.BACKUP_DAILY_AT, new Date()) } : null,
      retention: RETENTION,
      operation: this.engine.runningOperation,
      running: running ? this.present(running) : null,
      lastVerified: lastVerified ? this.present(lastVerified) : null,
      lastFailed: lastFailed && (!lastVerified || lastFailed.startedAt > lastVerified.startedAt) ? this.present(lastFailed) : null,
      /** Healthy means a verified backup from the last 36 hours. */
      health: problems.length ? "NOT_CONFIGURED" : ageHours === null ? "NONE" : ageHours <= 36 ? "OK" : "STALE",
      verifiedCount: totals._count,
      verifiedBytes: Number(totals._sum.sizeBytes ?? 0),
      total: count,
    };
  }

  async list(query: z.infer<typeof listQuerySchema>) {
    const rows = await this.prisma.backup.findMany({
      where: query.status ? { status: query.status } : {},
      orderBy: { startedAt: "desc" },
      take: query.limit,
    });
    return rows.map((row) => this.present(row));
  }

  async get(id: string) {
    const row = await this.prisma.backup.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Backup not found");
    return this.present(row);
  }

  async start(type: z.infer<typeof createBackupSchema>["type"], user: AuthUser) {
    const { row } = await this.wrap(this.engine.start(type, "MANUAL", user.id));
    return this.present(row);
  }

  async verify(id: string, user: AuthUser) {
    await this.get(id);
    const result = await this.wrap(this.engine.verify(id, user.id));
    return { result, backup: await this.get(id) };
  }

  async restoreCheck(id: string, user: AuthUser) {
    const backup = await this.get(id);
    if (backup.backupType === "FILES") throw new BadRequestException("A files-only backup has no database to test.");
    const result = await this.wrap(this.engine.restoreCheck(id, user.id));
    return { result, backup: await this.get(id) };
  }

  async prune(user: AuthUser) {
    return this.wrap(this.engine.prune(user.id));
  }

  async remove(id: string, user: AuthUser) {
    const removed = await this.wrap(this.engine.remove(id, user.id));
    if (!removed) throw new NotFoundException("Backup not found");
  }

  async file(id: string) {
    const row = await this.prisma.backup.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Backup not found");
    if (row.status !== "VERIFIED" || !row.filePath) throw new ConflictException("Only verified backups can be downloaded.");
    const path = this.engine.archivePath(row.filePath);
    const info = await stat(path).catch(() => null);
    if (!info) throw new NotFoundException("The archive file is missing from the backup folder.");
    return { path, fileName: row.filePath, size: info.size };
  }

  private async report() {
    const rows = await this.prisma.backup.findMany({ orderBy: { startedAt: "desc" }, take: 500 });
    const status = await this.status();
    return {
      columns: [
        { key: "started", label: "Started" },
        { key: "type", label: "Type" },
        { key: "trigger", label: "Trigger" },
        { key: "status", label: "Status" },
        { key: "sizeMb", label: "Size (MB)" },
        { key: "files", label: "Files" },
        { key: "verified", label: "Verified" },
        { key: "restoreTest", label: "Restore test" },
        { key: "offsite", label: "Offsite copy" },
        { key: "error", label: "Error" },
      ],
      rows: rows.map((row) => {
        const item = this.present(row);
        const check = row.restoreCheck as { ok?: boolean } | null;
        return {
          started: row.startedAt.toISOString().replace("T", " ").slice(0, 16),
          type: row.backupType,
          trigger: row.trigger,
          status: row.status,
          sizeMb: item.sizeBytes === null ? null : Math.round((item.sizeBytes / 1_048_576) * 100) / 100,
          files: item.contents?.files?.count ?? null,
          verified: row.verifiedAt ? row.verifiedAt.toISOString().slice(0, 16).replace("T", " ") : null,
          restoreTest: check ? (check.ok ? "Passed" : "Failed") : null,
          offsite: row.offsiteCopiedAt ? "Yes" : env.BACKUP_OFFSITE_DIR ? "No" : "Not configured",
          error: row.error,
        };
      }),
      summary: {
        "Backup health": status.health,
        "Last verified": status.lastVerified?.startedAt ? new Date(status.lastVerified.startedAt).toISOString().slice(0, 16).replace("T", " ") : null,
        "Verified backups": status.verifiedCount,
      },
    };
  }
}

const uuid = new ParseUUIDPipe({ version: "4" });

@ApiTags("backups")
@Controller("backups")
export class BackupsController {
  constructor(private readonly backups: BackupsService) {}

  @Get()
  async list(@Query(new ZodValidationPipe(listQuerySchema)) query: z.infer<typeof listQuerySchema>) {
    const [status, backups] = await Promise.all([this.backups.status(), this.backups.list(query)]);
    return { status, backups };
  }

  @Get("status")
  status() {
    return this.backups.status();
  }

  @Get("tools")
  tools(@Query("refresh") refresh?: string) {
    return this.backups.toolCheck(refresh === "1");
  }

  /** Starts a backup and returns at once; poll GET /backups/:id until it is VERIFIED or FAILED. */
  @Post()
  @HttpCode(202)
  create(@Body(new ZodValidationPipe(createBackupSchema)) body: z.infer<typeof createBackupSchema>, @CurrentUser() user: AuthUser) {
    return this.backups.start(body.type, user);
  }

  @Post("prune")
  @HttpCode(200)
  prune(@CurrentUser() user: AuthUser) {
    return this.backups.prune(user);
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.backups.get(id);
  }

  @Post(":id/verify")
  @HttpCode(200)
  verify(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.backups.verify(id, user);
  }

  @Post(":id/restore-check")
  @HttpCode(200)
  restoreCheck(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.backups.restoreCheck(id, user);
  }

  /** The archive stays encrypted: downloading it never exposes its contents. */
  @Get(":id/file")
  async file(@Param("id", uuid) id: string, @Res({ passthrough: true }) res: Response) {
    const file = await this.backups.file(id);
    res.setHeader("content-type", "application/octet-stream");
    res.setHeader("content-disposition", `attachment; filename="${file.fileName}"`);
    res.setHeader("content-length", String(file.size));
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("cache-control", "private, no-store");
    return new StreamableFile(createReadStream(file.path));
  }

  @Delete(":id")
  @HttpCode(204)
  async remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    await this.backups.remove(id, user);
  }
}

@Module({
  imports: [ReportsModule],
  controllers: [BackupsController],
  providers: [BackupsService],
  exports: [BackupsService],
})
export class BackupsModule {}

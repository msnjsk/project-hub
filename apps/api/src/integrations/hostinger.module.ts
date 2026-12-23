import { Body, Controller, Get, HttpCode, Injectable, Logger, Module, Post } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Prisma, type HostingServiceStatus } from "@prisma/client";
import { z } from "zod";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { env } from "../config/env";
import { DOMAIN_PATTERN, IP_PATTERN } from "../infrastructure/infrastructure.rules";
import { PrismaService } from "../prisma/prisma.service";
import { HostingerClient, type HostingerSnapshot } from "./hostinger.client";
import { buildPlan, type FieldValue, type PlanItem, type SyncPlan } from "./hostinger.rules";

/** A preview's snapshot is reused by the sync that follows it, to spare Hostinger's rate limit. */
const SNAPSHOT_TTL_MS = 10 * 60_000;

const syncSchema = z.object({
  /** Plan refs the user unticked in the preview. */
  exclude: z.array(z.string().max(300)).max(2000).default([]),
});
type SyncInput = z.infer<typeof syncSchema>;

type ItemResult = { ref: string; kind: PlanItem["kind"]; label: string; outcome: "created" | "updated" | "unchanged" | "skipped" | "failed"; error?: string };

const ENTITY: Record<PlanItem["kind"], string> = { account: "HOSTING_ACCOUNT", service: "HOSTING_SERVICE", domain: "DOMAIN" };
const KIND_LABEL: Record<PlanItem["kind"], string> = { account: "hosting account", service: "hosting service", domain: "domain" };

const asDate = (value: FieldValue) => (typeof value === "string" ? new Date(`${value}T00:00:00Z`) : null);

@Injectable()
export class HostingerSyncService {
  private readonly logger = new Logger(HostingerSyncService.name);
  private readonly client: HostingerClient;
  private cached: { snapshot: HostingerSnapshot; at: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    client?: HostingerClient,
  ) {
    this.client = client ?? new HostingerClient(env.HOSTINGER_API_TOKEN);
  }

  async status() {
    const last = await this.prisma.activityLog.findFirst({
      where: { entityType: "INTEGRATION", action: "HOSTINGER_SYNC" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, description: true },
    });
    return { configured: this.client.configured, lastSync: last ? { at: last.createdAt, summary: last.description } : null };
  }

  private async snapshot(fresh: boolean) {
    if (!fresh && this.cached && Date.now() - this.cached.at < SNAPSHOT_TTL_MS) return this.cached.snapshot;
    const snapshot = await this.client.snapshot();
    this.cached = { snapshot, at: Date.now() };
    return snapshot;
  }

  private async plan(snapshot: HostingerSnapshot): Promise<SyncPlan> {
    const [accounts, services, domains, projects] = await Promise.all([
      this.prisma.hostingAccount.findMany({ select: { id: true, provider: true, accountName: true, accountIdentifier: true, externalRef: true }, orderBy: { createdAt: "asc" } }),
      this.prisma.hostingService.findMany({
        select: { id: true, name: true, serviceType: true, hostingAccountId: true, domain: true, serverIp: true, operatingSystem: true, cpu: true, ram: true, storage: true, status: true, renewalDate: true, cost: true, currency: true, billingCycle: true, externalRef: true },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.domain.findMany({
        select: { id: true, name: true, registrar: true, hostingAccountId: true, hostingServiceId: true, projectId: true, registeredOn: true, expiryDate: true, autoRenew: true, dnsProvider: true, renewalCost: true, currency: true },
      }),
      this.prisma.project.findMany({ where: { archivedAt: null }, select: { id: true, projectCode: true, productionUrl: true, stagingUrl: true } }),
    ]);
    const plan = buildPlan(snapshot, { accounts, services, domains, projects });
    // Leave out names the hub cannot store (e.g. internationalised domains in Unicode form).
    const items = plan.items.filter((item) => item.kind !== "domain" || DOMAIN_PATTERN.test(item.label));
    const dropped = plan.items.length - items.length;
    const warnings = dropped ? [...plan.warnings, `${dropped} domain name${dropped === 1 ? "" : "s"} could not be stored and ${dropped === 1 ? "was" : "were"} skipped.`] : plan.warnings;
    for (const item of items) {
      if (typeof item.data.serverIp === "string" && !IP_PATTERN.test(item.data.serverIp)) item.data.serverIp = null;
    }
    return { ...plan, items, warnings };
  }

  async preview() {
    const plan = await this.plan(await this.snapshot(true));
    const count = (action: PlanItem["action"]) => plan.items.filter((item) => item.action === action).length;
    return { ...plan, summary: { create: count("create"), update: count("update"), unchanged: count("unchanged") } };
  }

  async sync(input: SyncInput, user: AuthUser) {
    const plan = await this.plan(await this.snapshot(false));
    const exclude = new Set(input.exclude);
    const ids = new Map<string, string>();
    for (const item of plan.items) if (item.existingId) ids.set(item.ref, item.existingId);
    const results: ItemResult[] = [];

    // Accounts first, then services, then domains, so links resolve to rows that exist.
    for (const kind of ["account", "service", "domain"] as const) {
      for (const item of plan.items.filter((candidate) => candidate.kind === kind)) {
        const base = { ref: item.ref, kind: item.kind, label: item.label };
        if (exclude.has(item.ref)) {
          results.push({ ...base, outcome: "skipped" });
          continue;
        }
        if (item.action === "unchanged") {
          // Adopt a matched row so later syncs find it by its reference.
          if (item.kind !== "domain" && item.existingId) await this.adopt(item);
          results.push({ ...base, outcome: "unchanged" });
          continue;
        }
        try {
          const id = await this.write(item, ids);
          ids.set(item.ref, id);
          const fields = item.changes.map((change) => change.field);
          await this.activity.record({
            userId: user.id,
            projectId: item.kind === "domain" ? ((item.data.projectId as string | null) ?? null) : null,
            entityType: ENTITY[item.kind],
            entityId: id,
            action: item.action === "create" ? "CREATED" : "UPDATED",
            description: `${item.action === "create" ? "Added" : "Updated"} ${KIND_LABEL[item.kind]} ${item.label} from Hostinger`,
            metadata: { source: "hostinger", fields },
          });
          results.push({ ...base, outcome: item.action === "create" ? "created" : "updated" });
        } catch (error) {
          this.logger.warn(`Hostinger sync of one ${item.kind} failed: ${(error as Error).message}`);
          results.push({ ...base, outcome: "failed", error: error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" ? "Another record already uses this name." : "Could not be saved." });
        }
      }
    }

    const tally = (outcome: ItemResult["outcome"]) => results.filter((result) => result.outcome === outcome).length;
    const summary = { created: tally("created"), updated: tally("updated"), unchanged: tally("unchanged"), skipped: tally("skipped"), failed: tally("failed") };
    await this.activity.record({
      userId: user.id,
      entityType: "INTEGRATION",
      entityId: null,
      action: "HOSTINGER_SYNC",
      description: `Synced from Hostinger: ${summary.created} added, ${summary.updated} updated, ${summary.unchanged} unchanged${summary.failed ? `, ${summary.failed} failed` : ""}`,
      metadata: summary,
    });
    this.cached = null;
    return { summary, results, warnings: plan.warnings };
  }

  private async adopt(item: PlanItem) {
    const where = { id: item.existingId!, externalRef: null };
    if (item.kind === "account") await this.prisma.hostingAccount.updateMany({ where, data: { externalRef: item.ref } });
    else await this.prisma.hostingService.updateMany({ where, data: { externalRef: item.ref } });
  }

  /** Writes one plan item; on update only the changed fields. Returns the row id. */
  private async write(item: PlanItem, ids: Map<string, string>): Promise<string> {
    const changed = item.action === "create" ? item.data : Object.fromEntries(item.changes.map((change) => [change.field, change.to]));
    const value = (field: string) => (field in changed ? changed[field] : undefined);
    const link = (field: string) => {
      const ref = value(field);
      return typeof ref === "string" ? ids.get(ref) : undefined;
    };
    const text = (field: string) => {
      const v = value(field);
      return v === undefined || v === null ? undefined : String(v);
    };
    const date = (field: string) => (value(field) === undefined || value(field) === null ? undefined : asDate(value(field)!));
    const number = (field: string) => (typeof value(field) === "number" ? new Prisma.Decimal(value(field) as number) : undefined);
    const notes = item.action === "create" && typeof item.createOnly.notes === "string" ? item.createOnly.notes : undefined;

    if (item.kind === "account") {
      const data = { provider: text("provider"), accountName: text("accountName"), accountIdentifier: text("accountIdentifier") };
      if (item.existingId) {
        await this.prisma.hostingAccount.update({ where: { id: item.existingId }, data: { ...data, externalRef: item.ref } });
        return item.existingId;
      }
      const row = await this.prisma.hostingAccount.create({ data: { ...data, provider: data.provider ?? "Hostinger", notes, externalRef: item.ref } });
      return row.id;
    }

    if (item.kind === "service") {
      const data = {
        hostingAccountId: link("accountRef"),
        name: text("name"),
        serviceType: text("serviceType"),
        domain: text("domain"),
        serverIp: text("serverIp"),
        operatingSystem: text("operatingSystem"),
        cpu: text("cpu"),
        ram: text("ram"),
        storage: text("storage"),
        status: text("status") as HostingServiceStatus | undefined,
        renewalDate: date("renewalDate"),
        cost: number("cost"),
        currency: text("currency"),
        billingCycle: text("billingCycle"),
      };
      if (item.existingId) {
        await this.prisma.hostingService.update({ where: { id: item.existingId }, data: { ...data, externalRef: item.ref } });
        return item.existingId;
      }
      const row = await this.prisma.hostingService.create({
        data: { ...data, name: data.name ?? item.label.slice(0, 200), serviceType: data.serviceType ?? "OTHER", notes, externalRef: item.ref },
      });
      return row.id;
    }

    const autoRenew = value("autoRenew");
    const data = {
      registrar: text("registrar"),
      hostingAccountId: link("accountRef"),
      hostingServiceId: link("serviceRef"),
      projectId: text("projectId"),
      registeredOn: date("registeredOn"),
      expiryDate: date("expiryDate"),
      autoRenew: typeof autoRenew === "boolean" ? autoRenew : undefined,
      dnsProvider: text("dnsProvider"),
      renewalCost: number("renewalCost"),
      currency: text("currency"),
    };
    if (item.existingId) {
      await this.prisma.domain.update({ where: { id: item.existingId }, data });
      return item.existingId;
    }
    const row = await this.prisma.domain.create({ data: { ...data, name: item.label, notes } });
    return row.id;
  }
}

/** Pulls hosting accounts, VPS servers, web hosting plans and domains from the Hostinger API. Read-only on Hostinger's side. */
@ApiTags("integrations")
@Controller("integrations/hostinger")
export class HostingerController {
  constructor(private readonly sync: HostingerSyncService) {}

  @Get("status")
  status() {
    return this.sync.status();
  }

  @Post("preview")
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  preview() {
    return this.sync.preview();
  }

  @Post("sync")
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  run(@Body(new ZodValidationPipe(syncSchema)) body: SyncInput, @CurrentUser() user: AuthUser) {
    return this.sync.sync(body, user);
  }
}

@Module({
  controllers: [HostingerController],
  providers: [{ provide: HostingerSyncService, useFactory: (prisma: PrismaService, activity: ActivityService) => new HostingerSyncService(prisma, activity), inject: [PrismaService, ActivityService] }],
})
export class IntegrationsModule {}

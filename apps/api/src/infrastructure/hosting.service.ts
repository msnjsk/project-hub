import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { refuseSecrets, toNumber } from "../common/money";
import { PROJECT_REF, projectOrThrow } from "../common/project-access";
import { PrismaService } from "../prisma/prisma.service";
import { daysUntil, expiryState } from "./infrastructure.rules";
import type { CreateAccountInput, CreateServiceInput, ListServicesQuery, UpdateAccountInput, UpdateServiceInput } from "./infrastructure.schemas";

const SERVICE_INCLUDE = {
  account: { select: { id: true, provider: true, accountName: true } },
  projects: { include: { project: PROJECT_REF }, orderBy: { createdAt: "asc" } },
  _count: { select: { domains: true, environments: true } },
} satisfies Prisma.HostingServiceInclude;
type ServiceRow = Prisma.HostingServiceGetPayload<{ include: typeof SERVICE_INCLUDE }>;

const ACCOUNT_INCLUDE = {
  services: { select: { id: true, name: true, status: true, serviceType: true } },
  _count: { select: { domains: true } },
} satisfies Prisma.HostingAccountInclude;
type AccountRow = Prisma.HostingAccountGetPayload<{ include: typeof ACCOUNT_INCLUDE }>;

export type Link = { id: string; purpose: string | null };

@Injectable()
export class HostingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  // ── Accounts ────────────────────────────────────────────────────────────

  async listAccounts(search?: string) {
    const where: Prisma.HostingAccountWhereInput = search
      ? { OR: ["provider", "accountName", "accountEmail", "plan"].map((field) => ({ [field]: { contains: search, mode: "insensitive" } })) }
      : {};
    const rows = await this.prisma.hostingAccount.findMany({ where, include: ACCOUNT_INCLUDE, orderBy: [{ provider: "asc" }, { accountName: "asc" }] });
    return rows.map(presentAccount);
  }

  async getAccount(id: string) {
    const row = await this.prisma.hostingAccount.findUnique({ where: { id }, include: ACCOUNT_INCLUDE });
    if (!row) throw new NotFoundException("Hosting account not found.");
    return presentAccount(row);
  }

  async createAccount(input: CreateAccountInput, user: AuthUser) {
    refuseSecrets({ notes: input.notes, accountReference: input.accountReference, accountIdentifier: input.accountIdentifier });
    const row = await this.prisma.hostingAccount.create({ data: input });
    await this.log(user, "HOSTING_ACCOUNT", row.id, "CREATED", `Added hosting account ${label(row)}`);
    return this.getAccount(row.id);
  }

  async updateAccount(id: string, input: UpdateAccountInput, user: AuthUser) {
    const current = await this.prisma.hostingAccount.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Hosting account not found.");
    refuseSecrets({ notes: input.notes, accountReference: input.accountReference, accountIdentifier: input.accountIdentifier });
    const row = await this.prisma.hostingAccount.update({ where: { id }, data: input });
    await this.log(user, "HOSTING_ACCOUNT", id, "UPDATED", `Updated hosting account ${label(row)}`, { fields: Object.keys(input) });
    return this.getAccount(id);
  }

  async removeAccount(id: string, user: AuthUser) {
    const current = await this.prisma.hostingAccount.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Hosting account not found.");
    // Services and domains stay; their account link is cleared (ON DELETE SET NULL).
    await this.prisma.hostingAccount.delete({ where: { id } });
    await this.log(user, "HOSTING_ACCOUNT", id, "DELETED", `Removed hosting account ${label(current)}`);
  }

  // ── Services ────────────────────────────────────────────────────────────

  async listServices(query: ListServicesQuery) {
    const and: Prisma.HostingServiceWhereInput[] = [];
    if (query.search) {
      and.push({ OR: ["name", "domain", "serverIp", "serviceType", "notes"].map((field) => ({ [field]: { contains: query.search, mode: "insensitive" } })) });
    }
    if (query.status.length) and.push({ status: { in: query.status } });
    if (query.accountId) and.push({ hostingAccountId: query.accountId });
    if (query.projectId) and.push({ projects: { some: { projectId: query.projectId } } });
    if (query.expiry) {
      const now = new Date();
      const limit = query.expiry === "expired" ? now : new Date(now.getTime() + 30 * 86_400_000);
      and.push({ OR: [{ renewalDate: { lt: limit } }, { sslExpiry: { lt: limit } }] });
      if (query.expiry === "due") and.push({ OR: [{ renewalDate: { gte: startOfToday() } }, { sslExpiry: { gte: startOfToday() } }] });
    }
    const rows = await this.prisma.hostingService.findMany({ where: { AND: and }, include: SERVICE_INCLUDE, orderBy: [{ name: "asc" }] });
    return rows.map(presentService);
  }

  async getService(id: string) {
    const row = await this.prisma.hostingService.findUnique({
      where: { id },
      include: { ...SERVICE_INCLUDE, domains: { select: { id: true, name: true, expiryDate: true, sslExpiry: true } } },
    });
    if (!row) throw new NotFoundException("Hosting service not found.");
    const { domains, ...rest } = row;
    return { ...presentService(rest), domains: domains.map((domain) => ({ ...domain, expiryState: expiryState(domain.expiryDate), sslState: expiryState(domain.sslExpiry) })) };
  }

  async createService(input: CreateServiceInput, user: AuthUser) {
    const { projectIds, ...fields } = input;
    refuseSecrets({ notes: fields.notes, backupStrategy: fields.backupStrategy });
    await this.assertAccount(fields.hostingAccountId);
    await this.assertProjects(projectIds);
    const row = await this.prisma.hostingService.create({
      data: { ...fields, projects: { create: projectIds.map((projectId) => ({ projectId })) } },
    });
    await this.log(user, "HOSTING_SERVICE", row.id, "CREATED", `Added hosting service "${row.name}"`, { projects: projectIds.length });
    return this.getService(row.id);
  }

  async updateService(id: string, input: UpdateServiceInput, user: AuthUser) {
    const current = await this.prisma.hostingService.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Hosting service not found.");
    refuseSecrets({ notes: input.notes, backupStrategy: input.backupStrategy });
    if (input.hostingAccountId) await this.assertAccount(input.hostingAccountId);
    const row = await this.prisma.hostingService.update({ where: { id }, data: input });
    if (input.status && input.status !== current.status) {
      await this.log(user, "HOSTING_SERVICE", id, "STATUS_CHANGED", `Hosting service "${row.name}" is now ${input.status.toLowerCase()}`, { from: current.status, to: input.status });
    } else {
      await this.log(user, "HOSTING_SERVICE", id, "UPDATED", `Updated hosting service "${row.name}"`, { fields: Object.keys(input) });
    }
    return this.getService(id);
  }

  async removeService(id: string, user: AuthUser) {
    const current = await this.prisma.hostingService.findUnique({ where: { id }, include: { projects: { select: { projectId: true } } } });
    if (!current) throw new NotFoundException("Hosting service not found.");
    await this.prisma.hostingService.delete({ where: { id } });
    await this.log(user, "HOSTING_SERVICE", id, "DELETED", `Removed hosting service "${current.name}"`, { projects: current.projects.length });
  }

  /** Replaces the projects that use a service. */
  async setServiceProjects(id: string, links: Link[], user: AuthUser) {
    const service = await this.prisma.hostingService.findUnique({ where: { id }, include: { projects: true } });
    if (!service) throw new NotFoundException("Hosting service not found.");
    const unique = dedupe(links);
    await this.assertProjects(unique.map((link) => link.id));
    await this.prisma.$transaction([
      this.prisma.projectHosting.deleteMany({ where: { hostingServiceId: id } }),
      this.prisma.projectHosting.createMany({ data: unique.map((link) => ({ hostingServiceId: id, projectId: link.id, purpose: link.purpose })) }),
    ]);
    await this.log(user, "HOSTING_SERVICE", id, "PROJECTS_LINKED", `Hosting service "${service.name}" is used by ${unique.length} project(s)`, { projects: unique.map((link) => link.id) });
    return this.getService(id);
  }

  // ── Project view ────────────────────────────────────────────────────────

  async projectHosting(projectId: string) {
    await projectOrThrow(this.prisma, projectId, false);
    const links = await this.prisma.projectHosting.findMany({
      where: { projectId },
      include: { service: { include: SERVICE_INCLUDE } },
      orderBy: { createdAt: "asc" },
    });
    return links.map((link) => ({ purpose: link.purpose, linkedAt: link.createdAt, service: presentService(link.service) }));
  }

  /** Replaces the services a project uses (from the project workspace). */
  async setProjectHosting(projectId: string, links: Link[], user: AuthUser) {
    const project = await projectOrThrow(this.prisma, projectId);
    const unique = dedupe(links);
    const found = await this.prisma.hostingService.count({ where: { id: { in: unique.map((link) => link.id) } } });
    if (found !== unique.length) throw new NotFoundException("One or more hosting services were not found.");
    await this.prisma.$transaction([
      this.prisma.projectHosting.deleteMany({ where: { projectId } }),
      this.prisma.projectHosting.createMany({ data: unique.map((link) => ({ projectId, hostingServiceId: link.id, purpose: link.purpose })) }),
    ]);
    await this.activity.record({
      userId: user.id,
      projectId,
      entityType: "PROJECT",
      entityId: projectId,
      action: "HOSTING_LINKED",
      description: `${project.name} now uses ${unique.length} hosting service(s)`,
      metadata: { services: unique.map((link) => link.id) },
    });
    return this.projectHosting(projectId);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private async assertAccount(id: string | null | undefined) {
    if (!id) return;
    if (!(await this.prisma.hostingAccount.count({ where: { id } }))) throw new NotFoundException("Hosting account not found.");
  }

  private async assertProjects(ids: string[]) {
    if (!ids.length) return;
    const projects = await this.prisma.project.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (projects.length !== new Set(ids).size) throw new NotFoundException("One or more projects were not found.");
  }

  private log(user: AuthUser, entityType: string, entityId: string, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, entityType, entityId, action, description, metadata });
  }
}

function startOfToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function dedupe(links: Link[]) {
  const seen = new Map<string, Link>();
  for (const link of links) seen.set(link.id, link);
  return [...seen.values()];
}

const label = (row: { provider: string; accountName: string | null }) => (row.accountName ? `${row.provider} — ${row.accountName}` : row.provider);

function presentAccount(row: AccountRow) {
  return {
    ...row,
    cost: toNumber(row.cost),
    renewalState: expiryState(row.renewalDate),
    daysToRenewal: daysUntil(row.renewalDate),
    activeServices: row.services.filter((service) => service.status === "ACTIVE").length,
  };
}

export function presentService(row: ServiceRow) {
  const renewalState = expiryState(row.renewalDate);
  const sslState = expiryState(row.sslExpiry);
  return {
    ...row,
    cost: toNumber(row.cost),
    renewalState,
    sslState,
    daysToRenewal: daysUntil(row.renewalDate),
    daysToSslExpiry: daysUntil(row.sslExpiry),
    /** Active but past its renewal or SSL date: shown as "expired" in the inventory. */
    expired: row.status === "ACTIVE" && (renewalState === "expired" || sslState === "expired"),
  };
}

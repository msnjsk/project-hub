import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { fieldError, refuseSecrets, toNumber } from "../common/money";
import { PROJECT_REF, projectOrThrow } from "../common/project-access";
import { PrismaService } from "../prisma/prisma.service";
import { linkDomainsToProjects } from "./domain-links";
import { daysUntil, expiryState } from "./infrastructure.rules";
import type { CreateDomainInput, UpdateDomainInput } from "./infrastructure.schemas";

const INCLUDE = {
  account: { select: { id: true, provider: true, accountName: true } },
  service: { select: { id: true, name: true, status: true } },
  project: PROJECT_REF,
} satisfies Prisma.DomainInclude;
type DomainRow = Prisma.DomainGetPayload<{ include: typeof INCLUDE }>;

export type ListDomainsQuery = { search?: string; projectId?: string; expiry?: "expired" | "due" };

@Injectable()
export class DomainsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async list(query: ListDomainsQuery) {
    const and: Prisma.DomainWhereInput[] = [];
    if (query.search) and.push({ OR: [{ name: { contains: query.search, mode: "insensitive" } }, { registrar: { contains: query.search, mode: "insensitive" } }] });
    if (query.projectId) and.push({ projectId: query.projectId });
    const rows = await this.prisma.domain.findMany({ where: { AND: and }, include: INCLUDE, orderBy: { name: "asc" } });
    const presented = rows.map(present);
    if (query.expiry === "expired") return presented.filter((row) => row.expiryState === "expired" || row.sslState === "expired");
    if (query.expiry === "due") return presented.filter((row) => row.expiryState === "due_soon" || row.sslState === "due_soon");
    return presented;
  }

  async get(id: string) {
    const row = await this.prisma.domain.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new NotFoundException("Domain not found.");
    return present(row);
  }

  async projectDomains(projectId: string) {
    await projectOrThrow(this.prisma, projectId, false);
    return this.list({ projectId });
  }

  async create(input: CreateDomainInput, user: AuthUser) {
    refuseSecrets({ notes: input.notes });
    await this.assertLinks(input);
    this.assertDates(input.registeredOn, input.expiryDate);
    const row = await this.save(() => this.prisma.domain.create({ data: input }));
    await this.log(user, row, "CREATED", `Added domain ${row.name}`);
    // No project chosen: link it to the project whose production URL is on this domain, if any.
    if (!row.projectId) await linkDomainsToProjects(this.prisma, this.activity, user, { domainIds: [row.id] });
    return this.get(row.id);
  }

  /** Links every domain without a project to the project whose URL is on it. */
  async linkToProjects(user: AuthUser) {
    const linked = await linkDomainsToProjects(this.prisma, this.activity, user);
    const unlinked = await this.prisma.domain.count({ where: { projectId: null } });
    return { linked, unlinked };
  }

  async update(id: string, input: UpdateDomainInput, user: AuthUser) {
    const current = await this.prisma.domain.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Domain not found.");
    refuseSecrets({ notes: input.notes });
    await this.assertLinks(input);
    this.assertDates(input.registeredOn === undefined ? current.registeredOn : input.registeredOn, input.expiryDate === undefined ? current.expiryDate : input.expiryDate);
    const row = await this.save(() => this.prisma.domain.update({ where: { id }, data: input }));
    await this.log(user, row, "UPDATED", `Updated domain ${row.name}`, { fields: Object.keys(input) });
    return this.get(id);
  }

  async remove(id: string, user: AuthUser) {
    const current = await this.prisma.domain.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Domain not found.");
    await this.prisma.domain.delete({ where: { id } });
    await this.log(user, current, "DELETED", `Removed domain ${current.name}`);
  }

  private async save<T>(write: () => Promise<T>) {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("That domain is already in the inventory.");
      throw error;
    }
  }

  private assertDates(registeredOn: Date | null | undefined, expiryDate: Date | null | undefined) {
    if (registeredOn && expiryDate && expiryDate < registeredOn) fieldError("expiryDate", "must be on or after the registration date");
  }

  private async assertLinks(input: { hostingAccountId?: string | null; hostingServiceId?: string | null; projectId?: string | null }) {
    if (input.hostingAccountId && !(await this.prisma.hostingAccount.count({ where: { id: input.hostingAccountId } }))) throw new NotFoundException("Hosting account not found.");
    if (input.hostingServiceId && !(await this.prisma.hostingService.count({ where: { id: input.hostingServiceId } }))) throw new NotFoundException("Hosting service not found.");
    if (input.projectId) await projectOrThrow(this.prisma, input.projectId, false);
  }

  private log(user: AuthUser, domain: { id: string; projectId: string | null }, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, projectId: domain.projectId, entityType: "DOMAIN", entityId: domain.id, action, description, metadata });
  }
}

export function present(row: DomainRow) {
  return {
    ...row,
    renewalCost: toNumber(row.renewalCost),
    expiryState: expiryState(row.expiryDate),
    sslState: expiryState(row.sslExpiry),
    daysToExpiry: daysUntil(row.expiryDate),
    daysToSslExpiry: daysUntil(row.sslExpiry),
  };
}

import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { refuseSecrets } from "../common/money";
import { PROJECT_REF, projectOrThrow } from "../common/project-access";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { daysUntil, vaultAccessUrl } from "./infrastructure.rules";
import type { CreateCredentialInput, ListCredentialsQuery, UpdateCredentialInput } from "./infrastructure.schemas";
import type { Link } from "./hosting.service";

const INCLUDE = {
  projects: { include: { project: PROJECT_REF }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.CredentialInclude;
type CredentialRow = Prisma.CredentialGetPayload<{ include: typeof INCLUDE }>;

/** Credentials not verified for this many days are flagged for review. */
export const VERIFY_AFTER_DAYS = 180;

/**
 * The credential inventory (PRD §3.10). It records where each secret lives —
 * vault, item reference, login URL — never the secret. Activity entries carry
 * names and field lists only.
 */
@Injectable()
export class CredentialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async list(query: ListCredentialsQuery) {
    const and: Prisma.CredentialWhereInput[] = [];
    if (query.search) {
      and.push({ OR: ["name", "provider", "accountEmail", "vaultProvider"].map((field) => ({ [field]: { contains: query.search, mode: "insensitive" } })) });
    }
    if (query.category.length) and.push({ category: { in: query.category } });
    if (query.projectId) and.push({ projects: { some: { projectId: query.projectId } } });
    if (query.staleDays) {
      const limit = new Date(Date.now() - query.staleDays * 86_400_000);
      and.push({ OR: [{ lastVerifiedAt: null }, { lastVerifiedAt: { lt: limit } }] });
    }
    const rows = await this.prisma.credential.findMany({ where: { AND: and }, include: INCLUDE, orderBy: [{ category: "asc" }, { name: "asc" }] });
    return rows.map(present);
  }

  async get(id: string) {
    const row = await this.prisma.credential.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new NotFoundException("Credential reference not found.");
    return present(row);
  }

  async projectCredentials(projectId: string) {
    await projectOrThrow(this.prisma, projectId, false);
    const links = await this.prisma.projectCredential.findMany({ where: { projectId }, include: { credential: { include: INCLUDE } }, orderBy: { createdAt: "asc" } });
    return links.map((link) => ({ purpose: link.purpose, credential: present(link.credential) }));
  }

  async create(input: CreateCredentialInput, user: AuthUser) {
    const { projects, ...fields } = input;
    this.guard(fields);
    const links = dedupe(projects);
    await this.assertProjects(links.map((link) => link.id));
    const row = await this.prisma.credential.create({
      data: { ...fields, projects: { create: links.map((link) => ({ projectId: link.id, purpose: link.purpose })) } },
    });
    await this.log(user, row.id, "CREATED", `Added credential reference "${row.name}"`, { category: row.category, projects: links.length });
    return this.get(row.id);
  }

  async update(id: string, input: UpdateCredentialInput, user: AuthUser) {
    const current = await this.prisma.credential.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Credential reference not found.");
    this.guard(input);
    const row = await this.prisma.credential.update({ where: { id }, data: input });
    // Field names only: values (even references) stay out of the audit trail.
    await this.log(user, id, "UPDATED", `Updated credential reference "${row.name}"`, { fields: Object.keys(input) });
    return this.get(id);
  }

  async markVerified(id: string, user: AuthUser) {
    const current = await this.prisma.credential.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Credential reference not found.");
    const now = new Date();
    await this.prisma.credential.update({ where: { id }, data: { lastVerifiedAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) } });
    await this.log(user, id, "VERIFIED", `Confirmed credential "${current.name}" still works`);
    return this.get(id);
  }

  async setProjects(id: string, links: Link[], user: AuthUser) {
    const current = await this.prisma.credential.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Credential reference not found.");
    const unique = dedupe(links);
    await this.assertProjects(unique.map((link) => link.id));
    await this.prisma.$transaction([
      this.prisma.projectCredential.deleteMany({ where: { credentialId: id } }),
      this.prisma.projectCredential.createMany({ data: unique.map((link) => ({ credentialId: id, projectId: link.id, purpose: link.purpose })) }),
    ]);
    await this.log(user, id, "PROJECTS_LINKED", `Credential "${current.name}" is used by ${unique.length} project(s)`, { projects: unique.map((link) => link.id) });
    return this.get(id);
  }

  async remove(id: string, user: AuthUser) {
    const current = await this.prisma.credential.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Credential reference not found.");
    await this.prisma.credential.delete({ where: { id } });
    await this.log(user, id, "DELETED", `Removed credential reference "${current.name}"`);
  }

  private guard(fields: { notes?: string | null; vaultItemReference?: string | null; name?: string; loginUrl?: string | null }) {
    refuseSecrets({ name: fields.name, notes: fields.notes, vaultItemReference: fields.vaultItemReference, loginUrl: fields.loginUrl });
  }

  private async assertProjects(ids: string[]) {
    if (!ids.length) return;
    const found = await this.prisma.project.count({ where: { id: { in: ids } } });
    if (found !== ids.length) throw new NotFoundException("One or more projects were not found.");
  }

  private log(user: AuthUser, entityId: string, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, entityType: "CREDENTIAL", entityId, action, description, metadata });
  }
}

function dedupe(links: Link[]) {
  return [...new Map(links.map((link) => [link.id, link])).values()];
}

export function present(row: CredentialRow) {
  const sinceVerified = row.lastVerifiedAt ? -(daysUntil(row.lastVerifiedAt) ?? 0) : null;
  return {
    ...row,
    accessUrl: vaultAccessUrl(row.vaultItemReference, env.VAULT_ITEM_URL_TEMPLATE),
    daysSinceVerified: sinceVerified,
    needsVerification: sinceVerified === null || sinceVerified > VERIFY_AFTER_DAYS,
  };
}

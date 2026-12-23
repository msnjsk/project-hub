import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type Project } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { linkDomainsToProjects } from "../infrastructure/domain-links";
import { PrismaService } from "../prisma/prisma.service";
import { completedAtFor, healthLabel, labelOf, statusOnRestore } from "./projects.rules";
import type {
  CreateProjectInput,
  ListProjectsQuery,
  UpdateProjectInput,
} from "./projects.schemas";

type TechnologyInput = { category: string; technologyName: string; version: string | null };

const ORDER_BY: Record<ListProjectsQuery["sort"], Prisma.ProjectOrderByWithRelationInput[]> = {
  updated: [{ updatedAt: "desc" }],
  created: [{ createdAt: "desc" }],
  name: [{ name: "asc" }],
  code: [{ projectCode: "asc" }],
  target: [{ targetDate: { sort: "asc", nulls: "last" } }, { name: "asc" }],
};

const TECHNOLOGY_ORDER: Prisma.ProjectTechnologyOrderByWithRelationInput[] = [
  { category: "asc" },
  { technologyName: "asc" },
];

/** Fields whose before/after values are safe and useful in the activity log. */
const LOGGED_VALUE_FIELDS = new Set(["status", "health", "priority", "projectCode", "name"]);

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async list(query: ListProjectsQuery) {
    const where = this.buildWhere(query);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        orderBy: ORDER_BY[query.sort],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          technologies: { orderBy: TECHNOLOGY_ORDER },
          _count: { select: { tasks: true, milestones: true, documents: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.project.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  /** Counts by status and health for the listing header. Archived projects are excluded. */
  async summary() {
    const [byStatus, byHealth, archived] = await this.prisma.$transaction([
      this.prisma.project.groupBy({ by: ["status"], where: { archivedAt: null }, _count: { _all: true }, orderBy: { status: "asc" } }),
      this.prisma.project.groupBy({ by: ["health"], where: { archivedAt: null }, _count: { _all: true }, orderBy: { health: "asc" } }),
      this.prisma.project.count({ where: { archivedAt: { not: null } } }),
    ]);
    const count = (row: { _count?: true | { _all?: number } }) =>
      typeof row._count === "object" ? (row._count._all ?? 0) : 0;
    return {
      total: byStatus.reduce((sum, row) => sum + count(row), 0),
      archived,
      byStatus: Object.fromEntries(byStatus.map((row) => [row.status, count(row)])),
      byHealth: Object.fromEntries(byHealth.map((row) => [row.health, count(row)])),
    };
  }

  async get(id: string) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: {
        technologies: { orderBy: TECHNOLOGY_ORDER },
        createdBy: { select: { id: true, name: true } },
        _count: { select: { tasks: true, milestones: true, documents: { where: { deletedAt: null } }, phases: true } },
      },
    });
    if (!project) throw new NotFoundException("Project not found.");
    return project;
  }

  async create(input: CreateProjectInput, user: AuthUser) {
    const { technologies, ...fields } = input;
    const project = await this.withCodeCheck(() =>
      this.prisma.project.create({
        data: {
          ...fields,
          completedAt: completedAtFor(fields.status, { status: "DRAFT", completedAt: null }),
          createdById: user.id,
          technologies: { create: technologies },
        },
      }),
    );
    await this.activity.record({
      userId: user.id,
      projectId: project.id,
      entityType: "PROJECT",
      entityId: project.id,
      action: "CREATED",
      description: `Created project ${project.projectCode} · ${project.name}`,
    });
    if (project.productionUrl || project.stagingUrl) await linkDomainsToProjects(this.prisma, this.activity, user, { onlyProjectId: project.id });
    return this.get(project.id);
  }

  async update(id: string, input: UpdateProjectInput, user: AuthUser) {
    const current = await this.findOrThrow(id);
    if (current.archivedAt) throw new ConflictException("Restore the project before editing it.");

    const startDate = input.startDate !== undefined ? input.startDate : current.startDate;
    const targetDate = input.targetDate !== undefined ? input.targetDate : current.targetDate;
    if (startDate && targetDate && targetDate < startDate) {
      throw new BadRequestException(["targetDate: target date cannot be before the start date"]);
    }

    const data: Prisma.ProjectUpdateInput = { ...input };
    if (input.status) data.completedAt = completedAtFor(input.status, current);

    const updated = await this.withCodeCheck(() => this.prisma.project.update({ where: { id }, data }));
    await this.logChanges(current, updated, user);
    // A new production or staging URL may put the project on a domain in the inventory.
    if (updated.productionUrl !== current.productionUrl || updated.stagingUrl !== current.stagingUrl) {
      await linkDomainsToProjects(this.prisma, this.activity, user, { onlyProjectId: id });
    }
    return this.get(id);
  }

  async archive(id: string, user: AuthUser) {
    const current = await this.findOrThrow(id);
    if (current.archivedAt) throw new ConflictException("The project is already archived.");
    // Archiving touches only the project row. Shared hosting, subscriptions and
    // credentials are separate records and stay untouched (PRD §3.2).
    await this.prisma.project.update({
      where: { id },
      data: { archivedAt: new Date(), statusBeforeArchive: current.status, status: "ARCHIVED" },
    });
    await this.activity.record({
      userId: user.id,
      projectId: id,
      entityType: "PROJECT",
      entityId: id,
      action: "ARCHIVED",
      description: `Archived ${current.projectCode} (was ${labelOf(current.status)})`,
    });
    return this.get(id);
  }

  async restore(id: string, user: AuthUser) {
    const current = await this.findOrThrow(id);
    if (!current.archivedAt) throw new ConflictException("The project is not archived.");
    const status = statusOnRestore(current.statusBeforeArchive);
    await this.prisma.project.update({
      where: { id },
      data: { archivedAt: null, statusBeforeArchive: null, status },
    });
    await this.activity.record({
      userId: user.id,
      projectId: id,
      entityType: "PROJECT",
      entityId: id,
      action: "RESTORED",
      description: `Restored ${current.projectCode} to ${labelOf(status)}`,
    });
    return this.get(id);
  }

  /** Replaces the whole technology list in one transaction. */
  async replaceTechnologies(id: string, technologies: TechnologyInput[], user: AuthUser) {
    const current = await this.findOrThrow(id);
    if (current.archivedAt) throw new ConflictException("Restore the project before editing it.");
    await this.prisma.$transaction([
      this.prisma.projectTechnology.deleteMany({ where: { projectId: id } }),
      this.prisma.projectTechnology.createMany({ data: technologies.map((tech) => ({ ...tech, projectId: id })) }),
      this.prisma.project.update({ where: { id }, data: { updatedAt: new Date() } }),
    ]);
    await this.activity.record({
      userId: user.id,
      projectId: id,
      entityType: "PROJECT",
      entityId: id,
      action: "TECHNOLOGIES_UPDATED",
      description: `Technology stack updated (${technologies.length} item${technologies.length === 1 ? "" : "s"})`,
    });
    return this.get(id);
  }

  async activityFor(id: string, limit: number) {
    await this.findOrThrow(id);
    return this.prisma.activityLog.findMany({
      where: { projectId: id },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        entityType: true,
        action: true,
        description: true,
        createdAt: true,
        user: { select: { id: true, name: true } },
      },
    });
  }

  /** Everything the hub holds about one project, for the export download. */
  async export(id: string, user: AuthUser) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: {
        technologies: { orderBy: TECHNOLOGY_ORDER },
        phases: { orderBy: { sequence: "asc" } },
        milestones: { orderBy: { dueDate: "asc" } },
        tasks: { orderBy: { createdAt: "asc" } },
        documents: { where: { deletedAt: null }, orderBy: { title: "asc" } },
      },
    });
    if (!project) throw new NotFoundException("Project not found.");
    await this.activity.record({
      userId: user.id,
      projectId: id,
      entityType: "PROJECT",
      entityId: id,
      action: "EXPORTED",
      description: `Exported ${project.projectCode}`,
    });
    return { exportedAt: new Date().toISOString(), format: "company-project-hub/project@1", project };
  }

  private async findOrThrow(id: string): Promise<Project> {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project) throw new NotFoundException("Project not found.");
    return project;
  }

  private buildWhere(query: ListProjectsQuery): Prisma.ProjectWhereInput {
    const and: Prisma.ProjectWhereInput[] = [];
    if (query.archived === "active") and.push({ archivedAt: null });
    if (query.archived === "archived") and.push({ archivedAt: { not: null } });
    if (query.status.length) and.push({ status: { in: query.status } });
    if (query.health.length) and.push({ health: { in: query.health } });
    if (query.type.length) and.push({ projectType: { in: query.type } });
    if (query.priority.length) and.push({ priority: { in: query.priority } });

    const search = query.search?.trim();
    if (search) {
      const contains = { contains: search, mode: "insensitive" as const };
      and.push({
        OR: [
          { name: contains },
          { projectCode: contains },
          { description: contains },
          { clientName: contains },
          { projectOwner: contains },
          { tags: { has: search.toLowerCase() } },
          { technologies: { some: { technologyName: contains } } },
        ],
      });
    }
    return and.length ? { AND: and } : {};
  }

  /** Turns a duplicate project code into a clear 409 instead of a generic conflict. */
  private async withCodeCheck<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("That project code is already in use.");
      }
      // The case-insensitive code index is a raw SQL index, so Postgres reports it as 23505.
      if (error instanceof Prisma.PrismaClientUnknownRequestError && /projects_project_code_lower_key/.test(error.message)) {
        throw new ConflictException("That project code is already in use.");
      }
      throw error;
    }
  }

  private async logChanges(before: Project, after: Project, user: AuthUser) {
    const changed = (Object.keys(after) as (keyof Project)[]).filter(
      (key) => key !== "updatedAt" && key !== "completedAt" && !sameValue(before[key], after[key]),
    );
    if (!changed.length) return;

    for (const field of ["status", "health"] as const) {
      if (changed.includes(field)) {
        await this.activity.record({
          userId: user.id,
          projectId: after.id,
          entityType: "PROJECT",
          entityId: after.id,
          action: field === "status" ? "STATUS_CHANGED" : "HEALTH_CHANGED",
          description:
            field === "status"
              ? `Status changed from ${labelOf(before.status)} to ${labelOf(after.status)}`
              : `Health changed from ${healthLabel(before.health)} to ${healthLabel(after.health)}`,
          metadata: { from: before[field], to: after[field] },
        });
      }
    }
    const others = changed.filter((field) => field !== "status" && field !== "health");
    if (others.length) {
      await this.activity.record({
        userId: user.id,
        projectId: after.id,
        entityType: "PROJECT",
        entityId: after.id,
        action: "UPDATED",
        description: `Updated ${others.map((field) => labelOf(field.replace(/([A-Z])/g, "_$1"))).join(", ")}`,
        // Values are recorded only for short, non-sensitive fields; notes and URLs are named but not copied.
        metadata: Object.fromEntries(
          others.filter((field) => LOGGED_VALUE_FIELDS.has(field)).map((field) => [field, { from: String(before[field]), to: String(after[field]) }]),
        ),
      });
    }
  }
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) {
    return (a as Date | null)?.getTime?.() === (b as Date | null)?.getTime?.();
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => item === b[i]);
  return a === b;
}

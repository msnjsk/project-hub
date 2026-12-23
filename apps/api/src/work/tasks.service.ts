import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type TaskStatus } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { PROJECT_REF, projectOrThrow, USER_REF } from "../common/project-access";
import { labelOf } from "../projects/projects.rules";
import { PrismaService } from "../prisma/prisma.service";
import { CLOSED_TASK, createsCycle, isTaskOverdue, taskCompletedAt, today } from "./work.rules";
import type { CreateTaskInput, ListTasksQuery, UpdateTaskInput } from "./work.schemas";

const INCLUDE = {
  project: PROJECT_REF,
  phase: { select: { id: true, name: true } },
  milestone: { select: { id: true, title: true, isFinal: true } },
  createdBy: USER_REF,
  dependsOn: { select: { dependsOn: { select: { id: true, title: true, status: true } } } },
  _count: { select: { dependents: true } },
} satisfies Prisma.TaskInclude;

type TaskRow = Prisma.TaskGetPayload<{ include: typeof INCLUDE }>;

const ORDER_BY: Record<ListTasksQuery["sort"], Prisma.TaskOrderByWithRelationInput[]> = {
  due: [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }, { createdAt: "asc" }],
  priority: [{ priority: "asc" }, { dueDate: { sort: "asc", nulls: "last" } }],
  updated: [{ updatedAt: "desc" }],
  created: [{ createdAt: "desc" }],
  title: [{ title: "asc" }],
};

const DAY = 86_400_000;

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async list(query: ListTasksQuery) {
    const where = this.buildWhere(query);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({ where, orderBy: ORDER_BY[query.sort], skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: INCLUDE }),
      this.prisma.task.count({ where }),
    ]);
    return { items: rows.map(present), total, page: query.page, pageSize: query.pageSize };
  }

  /** Counts for headers and dashboards. */
  async summary(projectId?: string) {
    const base: Prisma.TaskWhereInput = projectId ? { projectId } : { project: { archivedAt: null } };
    const day = today();
    const soon = new Date(day.getTime() + 14 * DAY);
    const open: Prisma.TaskWhereInput = { status: { notIn: CLOSED_TASK } };
    const [byStatus, overdue, upcoming] = await this.prisma.$transaction([
      this.prisma.task.groupBy({ by: ["status"], where: base, _count: { _all: true }, orderBy: { status: "asc" } }),
      this.prisma.task.count({ where: { AND: [base, open, { dueDate: { lt: day } }] } }),
      this.prisma.task.count({ where: { AND: [base, open, { dueDate: { gte: day, lte: soon } }] } }),
    ]);
    const count = (row: { _count?: true | { _all?: number } }) => (typeof row._count === "object" ? (row._count._all ?? 0) : 0);
    const statuses = Object.fromEntries(byStatus.map((row) => [row.status, count(row)])) as Partial<Record<TaskStatus, number>>;
    const total = Object.values(statuses).reduce((sum, value) => sum + (value ?? 0), 0);
    return { total, byStatus: statuses, open: total - (statuses.DONE ?? 0) - (statuses.CANCELLED ?? 0), overdue, upcoming };
  }

  async get(id: string) {
    const row = await this.prisma.task.findUnique({
      where: { id },
      include: { ...INCLUDE, dependents: { select: { task: { select: { id: true, title: true, status: true } } } } },
    });
    if (!row) throw new NotFoundException("Task not found.");
    const { dependents, ...rest } = row;
    return { ...present(rest), dependents: dependents.map((item) => item.task) };
  }

  async create(input: CreateTaskInput, user: AuthUser) {
    const project = await projectOrThrow(this.prisma, input.projectId);
    const { dependsOn, ...fields } = input;
    await this.checkLinks(project.id, fields.phaseId, fields.milestoneId);
    const deps = [...new Set(dependsOn)];
    await this.checkDependencyTargets(project.id, null, deps);
    if (fields.status === "DONE") await this.ensureDependenciesClosed(deps);

    const task = await this.prisma.task.create({
      data: {
        ...fields,
        estimatedHours: fields.estimatedHours === null ? null : new Prisma.Decimal(fields.estimatedHours),
        actualHours: fields.actualHours === null ? null : new Prisma.Decimal(fields.actualHours),
        completedAt: taskCompletedAt(fields.status, null),
        createdById: user.id,
        dependsOn: { create: deps.map((dependsOnTaskId) => ({ dependsOnTaskId })) },
      },
    });
    await this.log(user, task, "CREATED", `Created task "${task.title}"`);
    return this.get(task.id);
  }

  async update(id: string, input: UpdateTaskInput, user: AuthUser) {
    const current = await this.findOrThrow(id);
    await projectOrThrow(this.prisma, current.projectId);
    await this.checkLinks(current.projectId, input.phaseId, input.milestoneId);

    const plannedStart = input.plannedStart !== undefined ? input.plannedStart : current.plannedStart;
    const dueDate = input.dueDate !== undefined ? input.dueDate : current.dueDate;
    if (plannedStart && dueDate && dueDate < plannedStart) throw new BadRequestException(["dueDate: due date cannot be before the planned start"]);

    if (input.status === "DONE" && current.status !== "DONE") {
      const deps = await this.prisma.taskDependency.findMany({ where: { taskId: id }, select: { dependsOnTaskId: true } });
      await this.ensureDependenciesClosed(deps.map((dep) => dep.dependsOnTaskId));
    }

    const data: Prisma.TaskUncheckedUpdateInput = { ...input };
    if (input.estimatedHours !== undefined) data.estimatedHours = input.estimatedHours === null ? null : new Prisma.Decimal(input.estimatedHours);
    if (input.actualHours !== undefined) data.actualHours = input.actualHours === null ? null : new Prisma.Decimal(input.actualHours);
    if (input.status) data.completedAt = taskCompletedAt(input.status, current);
    const updated = await this.prisma.task.update({ where: { id }, data });

    if (input.status && input.status !== current.status) {
      await this.log(user, updated, input.status === "DONE" ? "COMPLETED" : "STATUS_CHANGED", `Task "${updated.title}" moved from ${labelOf(current.status)} to ${labelOf(input.status)}`, {
        from: current.status,
        to: input.status,
      });
    }
    const others = Object.keys(input).filter((key) => key !== "status");
    if (others.length) await this.log(user, updated, "UPDATED", `Updated task "${updated.title}" (${others.map((key) => labelOf(key.replace(/([A-Z])/g, "_$1"))).join(", ")})`);
    return this.get(id);
  }

  /** Replaces the task's dependencies, refusing other projects' tasks, itself and cycles. */
  async setDependencies(id: string, dependsOn: string[], user: AuthUser) {
    const current = await this.findOrThrow(id);
    await projectOrThrow(this.prisma, current.projectId);
    const deps = [...new Set(dependsOn)];
    await this.checkDependencyTargets(current.projectId, id, deps);

    const edges = new Map<string, string[]>();
    const all = await this.prisma.taskDependency.findMany({ where: { task: { projectId: current.projectId } }, select: { taskId: true, dependsOnTaskId: true } });
    for (const edge of all) {
      if (edge.taskId === id) continue;
      edges.set(edge.taskId, [...(edges.get(edge.taskId) ?? []), edge.dependsOnTaskId]);
    }
    if (createsCycle(id, deps, edges)) throw new BadRequestException("Those dependencies would create a loop: a task cannot depend, directly or indirectly, on itself.");

    await this.prisma.$transaction([
      this.prisma.taskDependency.deleteMany({ where: { taskId: id } }),
      this.prisma.taskDependency.createMany({ data: deps.map((dependsOnTaskId) => ({ taskId: id, dependsOnTaskId })) }),
      this.prisma.task.update({ where: { id }, data: { updatedAt: new Date() } }),
    ]);
    await this.log(user, current, "DEPENDENCIES_UPDATED", `Task "${current.title}" now depends on ${deps.length} task${deps.length === 1 ? "" : "s"}`);
    return this.get(id);
  }

  async remove(id: string, user: AuthUser) {
    const current = await this.findOrThrow(id);
    await projectOrThrow(this.prisma, current.projectId);
    await this.prisma.task.delete({ where: { id } });
    await this.log(user, current, "DELETED", `Deleted task "${current.title}"`);
  }

  private async findOrThrow(id: string) {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundException("Task not found.");
    return task;
  }

  /** A task's phase and milestone must belong to its project. */
  private async checkLinks(projectId: string, phaseId: string | null | undefined, milestoneId: string | null | undefined) {
    if (phaseId) {
      const phase = await this.prisma.projectPhase.findUnique({ where: { id: phaseId }, select: { projectId: true } });
      if (!phase || phase.projectId !== projectId) throw new BadRequestException(["phaseId: choose a phase of this project"]);
    }
    if (milestoneId) {
      const milestone = await this.prisma.milestone.findUnique({ where: { id: milestoneId }, select: { projectId: true } });
      if (!milestone || milestone.projectId !== projectId) throw new BadRequestException(["milestoneId: choose a milestone of this project"]);
    }
  }

  private async checkDependencyTargets(projectId: string, taskId: string | null, deps: string[]) {
    if (taskId && deps.includes(taskId)) throw new BadRequestException("A task cannot depend on itself.");
    if (!deps.length) return;
    const found = await this.prisma.task.count({ where: { id: { in: deps }, projectId } });
    if (found !== deps.length) throw new BadRequestException("Dependencies must be tasks of the same project.");
  }

  private async ensureDependenciesClosed(deps: string[]) {
    if (!deps.length) return;
    const open = await this.prisma.task.findMany({ where: { id: { in: deps }, status: { notIn: CLOSED_TASK } }, select: { title: true } });
    if (open.length) {
      throw new ConflictException({
        message: `Finish the tasks this one depends on first: ${open.map((task) => `"${task.title}"`).join(", ")}.`,
        details: { openDependencies: open.map((task) => task.title) },
      });
    }
  }

  private buildWhere(query: ListTasksQuery): Prisma.TaskWhereInput {
    const and: Prisma.TaskWhereInput[] = [];
    if (query.projectId) and.push({ projectId: query.projectId });
    else if (!query.includeArchived) and.push({ project: { archivedAt: null } });
    if (query.phaseId) and.push({ phaseId: query.phaseId });
    if (query.milestoneId) and.push({ milestoneId: query.milestoneId });
    if (query.status.length) and.push({ status: { in: query.status } });
    if (query.priority.length) and.push({ priority: { in: query.priority } });
    const day = today();
    if (query.due === "overdue") and.push({ status: { notIn: CLOSED_TASK }, dueDate: { lt: day } });
    if (query.due === "upcoming") and.push({ status: { notIn: CLOSED_TASK }, dueDate: { gte: day, lte: new Date(day.getTime() + 14 * DAY) } });
    if (query.due === "completed") and.push({ status: "DONE" });
    if (query.due === "open") and.push({ status: { notIn: CLOSED_TASK } });
    if (query.from) and.push({ dueDate: { gte: query.from } });
    if (query.to) and.push({ dueDate: { lte: query.to } });
    const search = query.search?.trim();
    if (search) {
      const contains = { contains: search, mode: "insensitive" as const };
      and.push({ OR: [{ title: contains }, { description: contains }, { notes: contains }, { tags: { has: search.toLowerCase() } }, { project: { name: contains } }, { project: { projectCode: contains } }] });
    }
    return and.length ? { AND: and } : {};
  }

  private log(user: AuthUser, task: { id: string; projectId: string }, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, projectId: task.projectId, entityType: "TASK", entityId: task.id, action, description, metadata });
  }
}

function present(row: TaskRow) {
  const { dependsOn, _count, ...rest } = row;
  const dependencies = dependsOn.map((item) => item.dependsOn);
  return {
    ...rest,
    estimatedHours: row.estimatedHours === null ? null : Number(row.estimatedHours),
    actualHours: row.actualHours === null ? null : Number(row.actualHours),
    dependencies,
    blockedBy: dependencies.filter((dep) => !CLOSED_TASK.includes(dep.status)).map((dep) => dep.title),
    dependentCount: _count.dependents,
    overdue: isTaskOverdue(row),
  };
}

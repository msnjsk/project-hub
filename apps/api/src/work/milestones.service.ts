import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { Milestone, Prisma } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { PROJECT_REF, projectOrThrow, USER_REF } from "../common/project-access";
import { labelOf } from "../projects/projects.rules";
import { PrismaService } from "../prisma/prisma.service";
import { finalChecklist, milestoneRisk, outstandingMandatory, parseCriteria, type Criterion } from "./work.rules";
import type { CreateMilestoneInput, ListMilestonesQuery, UpdateMilestoneInput } from "./work.schemas";

const INCLUDE = {
  project: PROJECT_REF,
  overriddenBy: USER_REF,
  tasks: { select: { id: true, status: true } },
} satisfies Prisma.MilestoneInclude;

type CompletionData = { completedAt?: Date | null; overrideReason?: string | null; overriddenAt?: Date | null; overriddenById?: string | null };

type MilestoneRow = Prisma.MilestoneGetPayload<{ include: typeof INCLUDE }>;

/** Roles allowed to complete a milestone with open mandatory criteria (PRD §3.7: "the owner"). */
const OVERRIDE_ROLES = new Set(["OWNER", "ADMINISTRATOR"]);

@Injectable()
export class MilestonesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async list(query: ListMilestonesQuery) {
    const and: Prisma.MilestoneWhereInput[] = [];
    if (query.projectId) and.push({ projectId: query.projectId });
    else if (!query.includeArchived) and.push({ project: { archivedAt: null } });
    if (query.status.length) and.push({ status: { in: query.status } });
    if (query.finalOnly) and.push({ isFinal: true });
    if (query.from) and.push({ dueDate: { gte: query.from } });
    if (query.to) and.push({ dueDate: { lte: query.to } });
    const rows = await this.prisma.milestone.findMany({
      where: { AND: and },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { title: "asc" }],
      include: INCLUDE,
      take: 1000,
    });
    return rows.map((row) => present(row));
  }

  async get(id: string) {
    const row = await this.prisma.milestone.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new NotFoundException("Milestone not found.");
    return present(row);
  }

  async create(projectId: string, input: CreateMilestoneInput, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    const { overrideReason, ...fields } = input;
    if (fields.isFinal) await this.ensureSingleFinal(projectId, null);
    const criteria: Criterion[] = fields.acceptanceCriteria ?? (fields.isFinal ? finalChecklist() : []);
    const completion = this.completion(fields.status, null, criteria, overrideReason, user);
    const milestone = await this.prisma.milestone.create({
      data: { ...fields, acceptanceCriteria: criteria, projectId, ...completion.data },
    });
    await this.log(user, milestone, "CREATED", `Added ${milestone.isFinal ? "final milestone" : "milestone"} "${milestone.title}"`);
    if (completion.overridden) await this.logOverride(user, milestone, completion.outstanding, overrideReason!);
    return this.get(milestone.id);
  }

  async update(id: string, input: UpdateMilestoneInput, user: AuthUser) {
    const current = await this.findOrThrow(id);
    await projectOrThrow(this.prisma, current.projectId);
    const { overrideReason, ...fields } = input;
    if (fields.isFinal && !current.isFinal) await this.ensureSingleFinal(current.projectId, id);

    let criteria = fields.acceptanceCriteria ?? parseCriteria(current.acceptanceCriteria);
    // Marking a milestone final for the first time brings in the standard checklist when it has none.
    if (fields.isFinal && !current.isFinal && !criteria.length) criteria = finalChecklist();
    const status = fields.status ?? current.status;
    const completion = this.completion(status, current, criteria, overrideReason, user);

    const updated = await this.prisma.milestone.update({
      where: { id },
      data: { ...fields, acceptanceCriteria: criteria, ...completion.data },
    });
    if (status !== current.status) {
      await this.log(user, updated, "STATUS_CHANGED", `Milestone "${updated.title}" moved from ${labelOf(current.status)} to ${labelOf(status)}`, { from: current.status, to: status });
    } else {
      await this.log(user, updated, "UPDATED", `Updated milestone "${updated.title}"`);
    }
    if (completion.overridden) await this.logOverride(user, updated, completion.outstanding, overrideReason!);
    return this.get(id);
  }

  async remove(id: string, user: AuthUser) {
    const current = await this.findOrThrow(id);
    await projectOrThrow(this.prisma, current.projectId);
    await this.prisma.milestone.delete({ where: { id } });
    await this.log(user, current, "DELETED", `Removed milestone "${current.title}"`);
  }

  /**
   * Completion rules: a milestone with open mandatory criteria completes only
   * with an explicit, recorded override by the owner (PRD §3.7).
   */
  private completion(
    status: Milestone["status"],
    current: Milestone | null,
    criteria: Criterion[],
    overrideReason: string | null | undefined,
    user: AuthUser,
  ): { data: CompletionData; overridden: boolean; outstanding: string[] } {
    if (status !== "COMPLETED") {
      return { data: { completedAt: null, overrideReason: null, overriddenAt: null, overriddenById: null }, overridden: false, outstanding: [] };
    }
    const outstanding = outstandingMandatory(criteria);
    const alreadyComplete = current?.status === "COMPLETED";
    if (!outstanding.length) {
      return { data: { completedAt: alreadyComplete ? current!.completedAt : new Date() }, overridden: false, outstanding };
    }
    // Already completed under an override; edits that keep it completed keep the override.
    if (alreadyComplete && current!.overrideReason) return { data: {}, overridden: false, outstanding };
    if (!overrideReason) {
      throw new ConflictException({
        message: `${outstanding.length} mandatory acceptance criteri${outstanding.length === 1 ? "on is" : "a are"} still open. Complete them, or give a reason to override.`,
        details: { outstandingCriteria: outstanding },
      });
    }
    if (!OVERRIDE_ROLES.has(user.role)) throw new ForbiddenException("Only the owner can override open acceptance criteria.");
    return {
      data: { completedAt: new Date(), overrideReason, overriddenAt: new Date(), overriddenById: user.id },
      overridden: true,
      outstanding,
    };
  }

  private async ensureSingleFinal(projectId: string, exceptId: string | null) {
    const other = await this.prisma.milestone.findFirst({ where: { projectId, isFinal: true, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { title: true } });
    if (other) throw new ConflictException(`"${other.title}" is already this project's final milestone.`);
  }

  private async findOrThrow(id: string) {
    const milestone = await this.prisma.milestone.findUnique({ where: { id } });
    if (!milestone) throw new NotFoundException("Milestone not found.");
    return milestone;
  }

  private log(user: AuthUser, milestone: { id: string; projectId: string }, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, projectId: milestone.projectId, entityType: "MILESTONE", entityId: milestone.id, action, description, metadata });
  }

  private logOverride(user: AuthUser, milestone: { id: string; projectId: string; title: string }, outstanding: string[], reason: string) {
    return this.log(user, milestone, "COMPLETION_OVERRIDDEN", `Completed "${milestone.title}" with ${outstanding.length} open mandatory criteria`, {
      outstanding,
      reason: reason.slice(0, 500),
    });
  }
}

export function present(row: MilestoneRow) {
  const { tasks, ...rest } = row;
  const criteria = parseCriteria(row.acceptanceCriteria);
  const openTasks = tasks.filter((task) => task.status !== "DONE" && task.status !== "CANCELLED").length;
  return {
    ...rest,
    acceptanceCriteria: criteria,
    outstandingCriteria: outstandingMandatory(criteria),
    taskCounts: { total: tasks.length, open: openTasks, done: tasks.filter((task) => task.status === "DONE").length },
    risk: milestoneRisk(row, openTasks),
  };
}

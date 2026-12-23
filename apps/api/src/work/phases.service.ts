import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma, ProjectPhase } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { projectOrThrow } from "../common/project-access";
import { labelOf } from "../projects/projects.rules";
import { PrismaService } from "../prisma/prisma.service";
import { calculatedProgress, DEFAULT_PHASES, phaseActualDates, phaseRisk } from "./work.rules";
import type { CreatePhaseInput, UpdatePhaseInput } from "./work.schemas";

type PhaseWithTasks = ProjectPhase & { tasks: { status: Prisma.TaskGetPayload<object>["status"] }[] };

@Injectable()
export class PhasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async list(projectId: string) {
    await projectOrThrow(this.prisma, projectId, false);
    const phases = await this.prisma.projectPhase.findMany({
      where: { projectId },
      orderBy: { sequence: "asc" },
      include: { tasks: { select: { status: true } } },
    });
    return phases.map((phase) => this.present(phase));
  }

  async create(projectId: string, input: CreatePhaseInput, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    const last = await this.prisma.projectPhase.aggregate({ where: { projectId }, _max: { sequence: true } });
    const phase = await this.prisma.projectPhase.create({
      data: { ...input, ...phaseActualDates(input.status, { actualStart: input.actualStart, actualEnd: input.actualEnd }), projectId, sequence: (last._max.sequence ?? 0) + 1 },
    });
    await this.log(user, phase, "CREATED", `Added phase "${phase.name}"`);
    return this.get(phase.id);
  }

  /** Adds the seven standard phases (PRD §3.5). Only for a project with no phases yet. */
  async applyTemplate(projectId: string, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    const existing = await this.prisma.projectPhase.count({ where: { projectId } });
    if (existing) throw new BadRequestException("This project already has phases. Add or reorder them individually.");
    await this.prisma.projectPhase.createMany({
      data: DEFAULT_PHASES.map((phase, index) => ({ projectId, name: phase.name, deliverables: phase.deliverables, sequence: index + 1, progressCalculated: true })),
    });
    await this.activity.record({ userId: user.id, projectId, entityType: "PHASE", action: "TEMPLATE_APPLIED", description: "Added the standard development phases" });
    return this.list(projectId);
  }

  async get(id: string) {
    const phase = await this.prisma.projectPhase.findUnique({ where: { id }, include: { tasks: { select: { status: true } } } });
    if (!phase) throw new NotFoundException("Phase not found.");
    return this.present(phase);
  }

  async update(id: string, input: UpdatePhaseInput, user: AuthUser) {
    const current = await this.findOrThrow(id);
    await projectOrThrow(this.prisma, current.projectId);
    const plannedStart = input.plannedStart !== undefined ? input.plannedStart : current.plannedStart;
    const plannedEnd = input.plannedEnd !== undefined ? input.plannedEnd : current.plannedEnd;
    if (plannedStart && plannedEnd && plannedEnd < plannedStart) throw new BadRequestException(["plannedEnd: planned finish cannot be before the planned start"]);
    const actual = input.status
      ? phaseActualDates(input.status, {
          actualStart: input.actualStart !== undefined ? input.actualStart : current.actualStart,
          actualEnd: input.actualEnd !== undefined ? input.actualEnd : current.actualEnd,
        })
      : {};
    const actualStart = actual.actualStart ?? (input.actualStart !== undefined ? input.actualStart : current.actualStart);
    const actualEnd = actual.actualEnd ?? (input.actualEnd !== undefined ? input.actualEnd : current.actualEnd);
    if (actualStart && actualEnd && actualEnd < actualStart) throw new BadRequestException(["actualEnd: actual finish cannot be before the actual start"]);

    const updated = await this.prisma.projectPhase.update({ where: { id }, data: { ...input, ...actual } });
    if (input.status && input.status !== current.status) {
      await this.log(user, updated, "STATUS_CHANGED", `Phase "${updated.name}" moved from ${labelOf(current.status)} to ${labelOf(updated.status)}`, { from: current.status, to: updated.status });
    } else {
      await this.log(user, updated, "UPDATED", `Updated phase "${updated.name}"`);
    }
    return this.get(id);
  }

  /** Sets the order; `ids` must be exactly the project's phases. */
  async reorder(projectId: string, ids: string[], user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    const phases = await this.prisma.projectPhase.findMany({ where: { projectId }, select: { id: true } });
    const known = new Set(phases.map((phase) => phase.id));
    if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
      throw new BadRequestException("Send every phase of this project exactly once.");
    }
    await this.prisma.$transaction(ids.map((id, index) => this.prisma.projectPhase.update({ where: { id }, data: { sequence: index + 1 } })));
    await this.activity.record({ userId: user.id, projectId, entityType: "PHASE", action: "REORDERED", description: "Reordered development phases" });
    return this.list(projectId);
  }

  async remove(id: string, user: AuthUser) {
    const current = await this.findOrThrow(id);
    await projectOrThrow(this.prisma, current.projectId);
    // Tasks keep existing; their phase link is cleared by the foreign key.
    await this.prisma.projectPhase.delete({ where: { id } });
    const rest = await this.prisma.projectPhase.findMany({ where: { projectId: current.projectId }, orderBy: { sequence: "asc" }, select: { id: true } });
    await this.prisma.$transaction(rest.map((phase, index) => this.prisma.projectPhase.update({ where: { id: phase.id }, data: { sequence: index + 1 } })));
    await this.log(user, current, "DELETED", `Removed phase "${current.name}"`);
  }

  /** Effective progress (calculated from tasks when chosen), task counts and risk. */
  present(phase: PhaseWithTasks) {
    const { tasks, ...rest } = phase;
    const calculated = calculatedProgress(tasks);
    const progress = phase.progressCalculated ? (calculated ?? (phase.status === "COMPLETED" ? 100 : 0)) : phase.progress;
    const taskCounts = {
      total: tasks.length,
      done: tasks.filter((task) => task.status === "DONE").length,
      open: tasks.filter((task) => task.status !== "DONE" && task.status !== "CANCELLED").length,
    };
    return { ...rest, manualProgress: phase.progress, progress, taskCounts, risk: phaseRisk({ ...phase, progress }) };
  }

  private async findOrThrow(id: string) {
    const phase = await this.prisma.projectPhase.findUnique({ where: { id } });
    if (!phase) throw new NotFoundException("Phase not found.");
    return phase;
  }

  private log(user: AuthUser, phase: { id: string; projectId: string }, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, projectId: phase.projectId, entityType: "PHASE", entityId: phase.id, action, description, metadata });
  }
}

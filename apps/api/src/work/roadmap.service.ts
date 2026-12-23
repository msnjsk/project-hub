import { Injectable } from "@nestjs/common";

import { PROJECT_REF, USER_REF } from "../common/project-access";
import { PrismaService } from "../prisma/prisma.service";
import { present as presentMilestone } from "./milestones.service";
import { PhasesService } from "./phases.service";
import { today } from "./work.rules";

/**
 * The delivery timeline (PRD §3.6): each project's phases and milestones with
 * planned and actual dates, progress, dependencies and risk.
 */
@Injectable()
export class RoadmapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phases: PhasesService,
  ) {}

  async roadmap(projectId?: string) {
    const projects = await this.prisma.project.findMany({
      where: projectId ? { id: projectId } : { archivedAt: null },
      orderBy: [{ targetDate: { sort: "asc", nulls: "last" } }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        projectCode: true,
        status: true,
        health: true,
        startDate: true,
        targetDate: true,
        archivedAt: true,
        phases: { orderBy: { sequence: "asc" }, include: { tasks: { select: { status: true } } } },
        milestones: {
          orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }],
          include: { project: PROJECT_REF, overriddenBy: USER_REF, tasks: { select: { id: true, status: true } } },
        },
      },
    });

    const day = today();
    return {
      generatedAt: new Date().toISOString(),
      today: day.toISOString().slice(0, 10),
      projects: projects.map(({ phases, milestones, ...project }) => {
        const presentedPhases = phases.map((phase) => this.phases.present(phase));
        const presentedMilestones = milestones.map(presentMilestone);
        const counted = presentedPhases.filter((phase) => phase.status !== "CANCELLED");
        const progress = counted.length ? Math.round(counted.reduce((sum, phase) => sum + phase.progress, 0) / counted.length) : null;
        const finalMilestone = presentedMilestones.find((milestone) => milestone.isFinal) ?? null;
        const dates = [
          project.startDate,
          project.targetDate,
          ...phases.flatMap((phase) => [phase.plannedStart, phase.plannedEnd, phase.actualStart, phase.actualEnd]),
          ...milestones.map((milestone) => milestone.dueDate),
        ].filter((value): value is Date => value instanceof Date);
        const overdue = [...presentedPhases, ...presentedMilestones].filter((item) => item.risk.level === "overdue").length;
        const atRisk = [...presentedPhases, ...presentedMilestones].filter((item) => item.risk.level === "at_risk").length;
        return {
          ...project,
          progress,
          phases: presentedPhases,
          milestones: presentedMilestones,
          summary: {
            overdue,
            atRisk,
            finalMilestone: finalMilestone ? { id: finalMilestone.id, title: finalMilestone.title, dueDate: finalMilestone.dueDate, status: finalMilestone.status } : null,
            deliveryStatus:
              project.status === "LIVE" || project.status === "MAINTENANCE" || finalMilestone?.status === "COMPLETED"
                ? "delivered"
                : project.targetDate && project.targetDate < day
                  ? "late"
                  : overdue
                    ? "slipping"
                    : atRisk
                      ? "at_risk"
                      : "on_track",
            rangeStart: dates.length ? new Date(Math.min(...dates.map((date) => date.getTime()))) : null,
            rangeEnd: dates.length ? new Date(Math.max(...dates.map((date) => date.getTime()))) : null,
          },
        };
      }),
    };
  }
}

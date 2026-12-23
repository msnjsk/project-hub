import { Controller, Get, Injectable, Module } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";

import { FinanceModule } from "../finance/finance.module";
import { SubscriptionsService } from "../finance/subscriptions.service";
import { InfrastructureModule } from "../infrastructure/infrastructure.module";
import { RenewalsService } from "../infrastructure/renewals.service";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { calculatedProgress, isTaskOverdue, today } from "../work/work.rules";

type Alert = { level: "danger" | "warning" | "info"; title: string; detail: string; href: string };

/** Everything the dashboard shows, in one request (PRD §7.4). */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly renewals: RenewalsService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  async get() {
    const day = today();
    const in14 = new Date(day.getTime() + 14 * 86_400_000);
    const in30 = new Date(day.getTime() + 30 * 86_400_000);
    const active = { archivedAt: null };

    const [projects, tasks, milestones, infrastructure, spend, activity, failedDeployments, recentDeployments, lastBackup, lastFailedBackup] = await Promise.all([
      this.prisma.project.findMany({
        where: active,
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          name: true,
          projectCode: true,
          projectType: true,
          status: true,
          health: true,
          priority: true,
          targetDate: true,
          updatedAt: true,
          phases: { select: { name: true, status: true, sequence: true, progress: true, progressCalculated: true, tasks: { select: { status: true } } }, orderBy: { sequence: "asc" } },
          _count: { select: { documents: { where: { deletedAt: null } } } },
        },
      }),
      this.prisma.task.findMany({
        where: { project: active, status: { notIn: ["DONE", "CANCELLED"] } },
        select: { id: true, title: true, status: true, priority: true, dueDate: true, project: { select: { id: true, projectCode: true, name: true } } },
        orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }],
        take: 2000,
      }),
      this.prisma.milestone.findMany({
        where: { project: active, status: { notIn: ["COMPLETED", "CANCELLED"] }, dueDate: { lte: in30 } },
        select: { id: true, title: true, status: true, dueDate: true, isFinal: true, project: { select: { id: true, projectCode: true, name: true } } },
        orderBy: { dueDate: "asc" },
        take: 20,
      }),
      this.renewals.overview(),
      this.subscriptions.dashboard(),
      this.prisma.activityLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 15,
        select: { id: true, entityType: true, action: true, description: true, createdAt: true, user: { select: { name: true } }, project: { select: { id: true, projectCode: true } } },
      }),
      this.prisma.deployment.findMany({ where: { result: "FAILED", deployedAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }, select: { id: true, version: true, environment: true, project: { select: { id: true, projectCode: true } } } }),
      this.prisma.deployment.count({ where: { deployedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } }),
      this.prisma.backup.findFirst({ where: { status: "VERIFIED" }, orderBy: { startedAt: "desc" }, select: { id: true, backupType: true, startedAt: true, sizeBytes: true, offsiteCopiedAt: true } }),
      this.prisma.backup.findFirst({ where: { status: "FAILED" }, orderBy: { startedAt: "desc" }, select: { startedAt: true } }),
    ]);

    const count = <T extends string>(values: T[]) => values.reduce<Record<string, number>>((acc, value) => ({ ...acc, [value]: (acc[value] ?? 0) + 1 }), {});
    const overdueTasks = tasks.filter((task) => isTaskOverdue(task));
    const dueSoon = tasks.filter((task) => task.dueDate && task.dueDate >= day && task.dueDate <= in14);
    const overdueMilestones = milestones.filter((milestone) => milestone.dueDate && milestone.dueDate < day);

    const projectRows = projects.map((project) => {
      const current = project.phases.find((phase) => phase.status === "IN_PROGRESS") ?? project.phases.find((phase) => phase.status !== "COMPLETED" && phase.status !== "CANCELLED") ?? null;
      const progresses = project.phases.filter((phase) => phase.status !== "CANCELLED").map((phase) => (phase.progressCalculated ? (calculatedProgress(phase.tasks) ?? phase.progress) : phase.progress));
      return {
        id: project.id,
        name: project.name,
        projectCode: project.projectCode,
        projectType: project.projectType,
        status: project.status,
        health: project.health,
        priority: project.priority,
        targetDate: project.targetDate,
        updatedAt: project.updatedAt,
        currentPhase: current?.name ?? null,
        progress: progresses.length ? Math.round(progresses.reduce((sum, value) => sum + value, 0) / progresses.length) : null,
        openTasks: tasks.filter((task) => task.project.id === project.id).length,
        documents: project._count.documents,
      };
    });

    const alerts: Alert[] = [];
    for (const project of projects.filter((item) => item.health === "RED")) alerts.push({ level: "danger", title: `${project.projectCode} is off track`, detail: project.name, href: `/projects/${project.id}` });
    if (overdueTasks.length) alerts.push({ level: "danger", title: `${overdueTasks.length} overdue task${overdueTasks.length === 1 ? "" : "s"}`, detail: overdueTasks.slice(0, 3).map((task) => task.title).join(", "), href: "/tasks?due=overdue" });
    if (overdueMilestones.length) alerts.push({ level: "danger", title: `${overdueMilestones.length} overdue milestone${overdueMilestones.length === 1 ? "" : "s"}`, detail: overdueMilestones.slice(0, 3).map((item) => item.title).join(", "), href: "/milestones" });
    for (const deployment of failedDeployments) alerts.push({ level: "danger", title: `Failed deployment ${deployment.version}`, detail: `${deployment.project.projectCode} · ${deployment.environment.toLowerCase()}`, href: `/projects/${deployment.project.id}?tab=deployment` });
    if (infrastructure.renewals.counts.expired) alerts.push({ level: "danger", title: `${infrastructure.renewals.counts.expired} renewal${infrastructure.renewals.counts.expired === 1 ? "" : "s"} overdue`, detail: "Hosting, SSL, domains or subscriptions past their date", href: "/renewals" });
    if (infrastructure.renewals.counts.due) alerts.push({ level: "warning", title: `${infrastructure.renewals.counts.due} renewal${infrastructure.renewals.counts.due === 1 ? "" : "s"} in 30 days`, detail: infrastructure.renewals.next.filter((item) => item.state === "due").slice(0, 3).map((item) => item.name).join(", "), href: "/renewals" });
    if (infrastructure.credentials.needsVerification) alerts.push({ level: "info", title: `${infrastructure.credentials.needsVerification} credential reference${infrastructure.credentials.needsVerification === 1 ? "" : "s"} to verify`, detail: "Not checked in the last 180 days", href: "/credentials" });

    // PRD §7.4: last successful backup indicator.
    const backupAgeHours = lastBackup ? (Date.now() - lastBackup.startedAt.getTime()) / 3_600_000 : null;
    const backupConfigured = !!env.BACKUP_ENCRYPTION_KEY;
    const backupState = !backupConfigured ? "not_configured" : backupAgeHours === null ? "none" : backupAgeHours <= 36 ? "ok" : "stale";
    const failedSinceVerified = !!lastFailedBackup && (!lastBackup || lastFailedBackup.startedAt > lastBackup.startedAt);
    if (backupState === "not_configured") alerts.push({ level: "warning", title: "Backups are not configured", detail: "Set BACKUP_ENCRYPTION_KEY to enable encrypted backups", href: "/backups" });
    else if (backupState === "none") alerts.push({ level: "danger", title: "No verified backup yet", detail: "Run the first backup from the Backups page", href: "/backups" });
    else if (backupState === "stale") alerts.push({ level: "danger", title: "Last backup is more than 36 hours old", detail: "Check the daily schedule on the Backups page", href: "/backups" });
    if (failedSinceVerified) alerts.push({ level: "danger", title: "The latest backup failed", detail: "Open Backups to see the error", href: "/backups" });

    return {
      backup: {
        state: backupState,
        lastVerifiedAt: lastBackup?.startedAt ?? null,
        backupType: lastBackup?.backupType ?? null,
        sizeBytes: lastBackup?.sizeBytes === undefined || lastBackup?.sizeBytes === null ? null : Number(lastBackup.sizeBytes),
        offsite: !!lastBackup?.offsiteCopiedAt,
        failedSinceVerified,
      },
      projects: {
        total: projects.length,
        byStatus: count(projects.map((project) => project.status)),
        byHealth: count(projects.map((project) => project.health)),
        recent: projectRows.slice(0, 8),
        all: projectRows,
      },
      tasks: {
        open: tasks.length,
        overdue: overdueTasks.length,
        dueSoon: dueSoon.length,
        byStatus: count(tasks.map((task) => task.status)),
        upcoming: [...overdueTasks, ...dueSoon].slice(0, 10),
      },
      milestones,
      infrastructure,
      spend: { monthly: spend.monthly, annual: spend.annual, active: spend.counts.active, upcoming: spend.upcoming.slice(0, 5) },
      deploymentsLast30Days: recentDeployments,
      activity,
      alerts,
    };
  }
}

@ApiTags("dashboard")
@Controller("dashboard")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  get() {
    return this.dashboard.get();
  }
}

@Module({
  imports: [InfrastructureModule, FinanceModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}

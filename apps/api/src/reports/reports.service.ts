import { Injectable, NotFoundException } from "@nestjs/common";

import { toNumber } from "../common/money";
import { documentationCompleteness } from "../documents/completeness";
import { ExpensesService } from "../finance/expenses.service";
import { SubscriptionsService } from "../finance/subscriptions.service";
import { RenewalsService } from "../infrastructure/renewals.service";
import { PrismaService } from "../prisma/prisma.service";
import { labelOf } from "../projects/projects.rules";
import { calculatedProgress, isTaskOverdue, milestoneRisk, phaseRisk, today } from "../work/work.rules";
import { formatTotals, type Cell, type Column, type Report } from "./report-format";

type Definition = { key: string; title: string; description: string; build: () => Promise<Omit<Report, "key" | "title" | "description" | "generatedAt">> };

const day = (value: Date | null | undefined) => (value ? value.toISOString().slice(0, 10) : null);
const cols = (...pairs: [string, string][]): Column[] => pairs.map(([key, label]) => ({ key, label }));
const ACTIVE = { archivedAt: null } as const;

/** Portfolio, delivery, infrastructure and finance reports (PRD §3.15), each exportable as CSV, JSON or Markdown. */
@Injectable()
export class ReportsService {
  private readonly definitions: Definition[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly renewals: RenewalsService,
    private readonly subscriptions: SubscriptionsService,
    private readonly expenses: ExpensesService,
  ) {
    this.definitions = [
      { key: "portfolio", title: "Project portfolio", description: "Every active project with its status, health, dates and open work.", build: () => this.portfolio() },
      { key: "health", title: "Project health", description: "Projects by health, with those off track listed first.", build: () => this.health() },
      { key: "status", title: "Status distribution", description: "How many active projects are in each status.", build: () => this.status() },
      { key: "phases", title: "Phase progress", description: "Each project's development phases with progress and risk.", build: () => this.phases() },
      { key: "tasks", title: "Open and overdue tasks", description: "Tasks that are not done or cancelled, overdue first.", build: () => this.tasks() },
      { key: "milestones", title: "Upcoming milestones", description: "Open milestones due in the next 60 days, and any overdue.", build: () => this.milestones() },
      { key: "deliveries", title: "Delivery history", description: "Deployments in the last 90 days.", build: () => this.deliveries() },
      { key: "hosting", title: "Hosting inventory", description: "Hosting services with provider, projects, renewal and SSL dates.", build: () => this.hosting() },
      { key: "renewals", title: "Upcoming renewals", description: "Hosting, SSL, domains and subscriptions renewing in the next 90 days, plus any overdue.", build: () => this.renewalsReport() },
      { key: "subscriptions", title: "Subscription spend", description: "Subscriptions with their monthly and annual cost and project allocation.", build: () => this.subscriptionSpend() },
      { key: "expenses", title: "Monthly expenses", description: "Expense totals per month for the last 12 months, and the recurring run-rate.", build: () => this.expenseReport() },
      { key: "documentation", title: "Documentation completeness", description: "Expected documents per project and README coverage.", build: () => this.documentation() },
    ];
  }

  /** Registers an extra report (the backups module adds "backups"). */
  register(definition: Definition) {
    if (!this.definitions.some((item) => item.key === definition.key)) this.definitions.push(definition);
  }

  catalogue() {
    return this.definitions.map(({ key, title, description }) => ({ key, title, description }));
  }

  async generate(key: string): Promise<Report> {
    const definition = this.definitions.find((item) => item.key === key);
    if (!definition) throw new NotFoundException("Report not found.");
    const body = await definition.build();
    return { key, title: definition.title, description: definition.description, generatedAt: new Date().toISOString(), ...body };
  }

  // ── Reports ─────────────────────────────────────────────────────────────

  private async portfolio() {
    const projects = await this.prisma.project.findMany({
      where: ACTIVE,
      orderBy: { name: "asc" },
      include: { tasks: { select: { status: true, dueDate: true } }, milestones: { where: { isFinal: true }, select: { status: true, dueDate: true } } },
    });
    const now = today();
    const rows = projects.map((project) => ({
      code: project.projectCode,
      name: project.name,
      type: labelOf(project.projectType),
      status: labelOf(project.status),
      health: labelOf(project.health),
      priority: labelOf(project.priority),
      owner: project.projectOwner,
      start: day(project.startDate),
      target: day(project.targetDate),
      late: Boolean(project.targetDate && project.targetDate < now && !project.completedAt && !["LIVE", "MAINTENANCE"].includes(project.status)),
      openTasks: project.tasks.filter((task) => task.status !== "DONE" && task.status !== "CANCELLED").length,
      overdueTasks: project.tasks.filter((task) => isTaskOverdue(task)).length,
      finalMilestone: project.milestones[0] ? labelOf(project.milestones[0].status) : null,
    }));
    return {
      columns: cols(["code", "Code"], ["name", "Project"], ["type", "Type"], ["status", "Status"], ["health", "Health"], ["priority", "Priority"], ["owner", "Owner"], ["start", "Start"], ["target", "Target"], ["late", "Past target"], ["openTasks", "Open tasks"], ["overdueTasks", "Overdue tasks"], ["finalMilestone", "Final milestone"]),
      rows,
      summary: { "Active projects": rows.length, "Past target date": rows.filter((row) => row.late).length, "Open tasks": rows.reduce((sum, row) => sum + row.openTasks, 0) },
    };
  }

  private async health() {
    const projects = await this.prisma.project.findMany({ where: ACTIVE, select: { projectCode: true, name: true, health: true, status: true, targetDate: true, updatedAt: true } });
    const order = { RED: 0, AMBER: 1, GREEN: 2 } as Record<string, number>;
    const rows = projects
      .sort((a, b) => (order[a.health] ?? 3) - (order[b.health] ?? 3) || a.name.localeCompare(b.name))
      .map((project) => ({ code: project.projectCode, name: project.name, health: labelOf(project.health), status: labelOf(project.status), target: day(project.targetDate), updated: day(project.updatedAt) }));
    const count = (health: string) => projects.filter((project) => project.health === health).length;
    return {
      columns: cols(["code", "Code"], ["name", "Project"], ["health", "Health"], ["status", "Status"], ["target", "Target"], ["updated", "Last updated"]),
      rows,
      summary: { "On track": count("GREEN"), "At risk": count("AMBER"), "Off track": count("RED") },
    };
  }

  private async status() {
    const groups = await this.prisma.project.groupBy({ by: ["status"], where: ACTIVE, _count: { _all: true } });
    const total = groups.reduce((sum, group) => sum + group._count._all, 0);
    const rows = groups
      .sort((a, b) => b._count._all - a._count._all)
      .map((group) => ({ status: labelOf(group.status), projects: group._count._all, share: total ? `${Math.round((group._count._all / total) * 100)}%` : "0%" }));
    return { columns: cols(["status", "Status"], ["projects", "Projects"], ["share", "Share"]), rows, summary: { "Active projects": total } };
  }

  private async phases() {
    const phases = await this.prisma.projectPhase.findMany({
      where: { project: ACTIVE },
      include: { project: { select: { projectCode: true, name: true } }, tasks: { select: { status: true } } },
      orderBy: [{ project: { name: "asc" } }, { sequence: "asc" }],
    });
    const rows = phases.map((phase) => {
      const progress = phase.progressCalculated ? (calculatedProgress(phase.tasks) ?? phase.progress) : phase.progress;
      const risk = phaseRisk({ ...phase, progress });
      return {
        project: `${phase.project.projectCode} · ${phase.project.name}`,
        phase: phase.name,
        status: labelOf(phase.status),
        progress,
        plannedStart: day(phase.plannedStart),
        plannedEnd: day(phase.plannedEnd),
        actualEnd: day(phase.actualEnd),
        risk: risk.level ? labelOf(risk.level) : null,
      };
    });
    return {
      columns: cols(["project", "Project"], ["phase", "Phase"], ["status", "Status"], ["progress", "Progress %"], ["plannedStart", "Planned start"], ["plannedEnd", "Planned end"], ["actualEnd", "Actual end"], ["risk", "Risk"]),
      rows,
      summary: { Phases: rows.length, Overdue: rows.filter((row) => row.risk === "Overdue").length, "At risk": rows.filter((row) => row.risk === "At Risk").length },
    };
  }

  private async tasks() {
    const tasks = await this.prisma.task.findMany({
      where: { project: ACTIVE, status: { notIn: ["DONE", "CANCELLED"] } },
      include: { project: { select: { projectCode: true } }, phase: { select: { name: true } } },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }],
      take: 5000,
    });
    const rows = tasks
      .map((task) => ({ project: task.project.projectCode, title: task.title, status: labelOf(task.status), priority: labelOf(task.priority), phase: task.phase?.name ?? null, due: day(task.dueDate), overdue: isTaskOverdue(task) }))
      .sort((a, b) => Number(b.overdue) - Number(a.overdue));
    return {
      columns: cols(["project", "Project"], ["title", "Task"], ["status", "Status"], ["priority", "Priority"], ["phase", "Phase"], ["due", "Due"], ["overdue", "Overdue"]),
      rows,
      summary: { "Open tasks": rows.length, Overdue: rows.filter((row) => row.overdue).length, Blocked: rows.filter((row) => row.status === "Blocked").length },
    };
  }

  private async milestones() {
    const horizon = new Date(today().getTime() + 60 * 86_400_000);
    const milestones = await this.prisma.milestone.findMany({
      where: { project: ACTIVE, status: { notIn: ["COMPLETED", "CANCELLED"] }, dueDate: { lte: horizon } },
      include: { project: { select: { projectCode: true } }, tasks: { select: { status: true } } },
      orderBy: { dueDate: "asc" },
    });
    const rows = milestones.map((milestone) => {
      const open = milestone.tasks.filter((task) => task.status !== "DONE" && task.status !== "CANCELLED").length;
      const risk = milestoneRisk(milestone, open);
      return { project: milestone.project.projectCode, milestone: milestone.title, final: milestone.isFinal, status: labelOf(milestone.status), due: day(milestone.dueDate), openTasks: open, risk: risk.level ? labelOf(risk.level) : null };
    });
    return {
      columns: cols(["project", "Project"], ["milestone", "Milestone"], ["final", "Final"], ["status", "Status"], ["due", "Due"], ["openTasks", "Open tasks"], ["risk", "Risk"]),
      rows,
      summary: { Milestones: rows.length, Overdue: rows.filter((row) => row.risk === "Overdue").length },
    };
  }

  private async deliveries() {
    const since = new Date(Date.now() - 90 * 86_400_000);
    const deployments = await this.prisma.deployment.findMany({
      where: { deployedAt: { gte: since } },
      include: { project: { select: { projectCode: true } }, deployedBy: { select: { name: true } }, rollbackOf: { select: { version: true } } },
      orderBy: { deployedAt: "desc" },
    });
    const rows = deployments.map((item) => ({ deployedAt: item.deployedAt.toISOString().slice(0, 16).replace("T", " "), project: item.project.projectCode, environment: labelOf(item.environment), version: item.version, build: item.buildIdentifier, result: labelOf(item.result), rollbackOf: item.rollbackOf?.version ?? null, by: item.deployedBy?.name ?? null }));
    const count = (result: string) => deployments.filter((item) => item.result === result).length;
    return {
      columns: cols(["deployedAt", "Deployed (UTC)"], ["project", "Project"], ["environment", "Environment"], ["version", "Version"], ["build", "Build"], ["result", "Result"], ["rollbackOf", "Rollback to"], ["by", "By"]),
      rows,
      summary: { Deployments: rows.length, Successful: count("SUCCESS"), Failed: count("FAILED"), Rollbacks: deployments.filter((item) => item.rollbackOfId).length },
    };
  }

  private async hosting() {
    const services = await this.prisma.hostingService.findMany({ include: { account: { select: { provider: true } }, projects: { include: { project: { select: { projectCode: true } } } } }, orderBy: { name: "asc" } });
    const rows = services.map((service) => ({
      service: service.name,
      type: labelOf(service.serviceType),
      provider: service.account?.provider ?? null,
      status: labelOf(service.status),
      domain: service.domain,
      ip: service.serverIp,
      projects: service.projects.map((link) => link.project.projectCode).join(", "),
      renewal: day(service.renewalDate),
      sslExpiry: day(service.sslExpiry),
      cost: toNumber(service.cost),
      currency: service.currency,
      cycle: service.billingCycle ? labelOf(service.billingCycle) : null,
    }));
    return {
      columns: cols(["service", "Service"], ["type", "Type"], ["provider", "Provider"], ["status", "Status"], ["domain", "Domain"], ["ip", "Server IP"], ["projects", "Projects"], ["renewal", "Renewal"], ["sslExpiry", "SSL expiry"], ["cost", "Cost"], ["currency", "Currency"], ["cycle", "Billing"]),
      rows,
      summary: { Services: rows.length, Active: services.filter((service) => service.status === "ACTIVE").length },
    };
  }

  private async renewalsReport() {
    const data = await this.renewals.upcoming(90, true);
    const rows = data.items.map((item) => ({ date: day(item.date), daysLeft: item.daysLeft, kind: labelOf(item.kind), name: item.name, detail: item.detail, cost: item.cost, currency: item.currency, autoRenew: item.autoRenew }));
    return {
      columns: cols(["date", "Date"], ["daysLeft", "Days left"], ["kind", "Type"], ["name", "Item"], ["detail", "Detail"], ["cost", "Cost"], ["currency", "Currency"], ["autoRenew", "Auto-renew"]),
      rows,
      summary: { Overdue: data.counts.expired, "Due in 90 days": data.counts.due },
    };
  }

  private async subscriptionSpend() {
    const [list, dashboard] = await Promise.all([this.subscriptions.list({ category: [], status: [] }), this.subscriptions.dashboard()]);
    const rows = list.map((row) => ({
      provider: row.provider,
      product: row.productName,
      category: labelOf(row.category),
      status: labelOf(row.status),
      cycle: labelOf(row.billingCycle),
      amount: row.amount,
      currency: row.currency,
      monthly: row.monthlyCost,
      annual: row.annualCost,
      renewal: day(row.nextRenewal),
      projects: row.projects.map((link) => link.project.projectCode).join(", "),
    }));
    return {
      columns: cols(["provider", "Provider"], ["product", "Product"], ["category", "Category"], ["status", "Status"], ["cycle", "Billing"], ["amount", "Amount"], ["currency", "Currency"], ["monthly", "Monthly"], ["annual", "Annual"], ["renewal", "Next renewal"], ["projects", "Projects"]),
      rows,
      summary: { "Monthly (active)": formatTotals(dashboard.monthly), "Annual (active)": formatTotals(dashboard.annual), Subscriptions: rows.length },
    };
  }

  private async expenseReport() {
    const summary = await this.expenses.summary(12);
    const currencies = [...new Set(summary.byMonth.flatMap((month) => Object.keys(month.totals)))].sort();
    const rows = summary.byMonth.map((month) => {
      const row: Record<string, Cell> = { month: month.month };
      for (const code of currencies) row[code] = month.totals[code] ?? 0;
      return row;
    });
    return {
      columns: [{ key: "month", label: "Month" }, ...currencies.map((code) => ({ key: code, label: code }))],
      rows,
      summary: { "Year to date": formatTotals(summary.yearToDate), "Recurring per month": formatTotals(summary.recurringMonthly), "Recurring expenses": summary.recurringCount },
    };
  }

  private async documentation() {
    const projects = await this.prisma.project.findMany({
      where: ACTIVE,
      orderBy: { name: "asc" },
      select: { projectCode: true, name: true, projectType: true, documents: { where: { deletedAt: null }, select: { id: true, title: true, category: true, format: true, content: true } } },
    });
    const rows = projects.map((project) => {
      const result = documentationCompleteness(project.projectType, project.documents);
      return {
        code: project.projectCode,
        name: project.name,
        score: result.score,
        complete: `${result.complete} / ${result.total}`,
        missing: result.items.filter((item) => item.status === "missing").map((item) => item.label).join("; "),
        readme: result.readme ? `${result.readme.filled.length} / ${result.readme.total}` : "No README",
      };
    });
    const average = rows.length ? Math.round(rows.reduce((sum, row) => sum + row.score, 0) / rows.length) : 0;
    return {
      columns: cols(["code", "Code"], ["name", "Project"], ["score", "Score %"], ["complete", "Complete"], ["missing", "Missing"], ["readme", "README sections"]),
      rows,
      summary: { "Average completeness": `${average}%`, "Projects without a README": rows.filter((row) => row.readme === "No README").length },
    };
  }
}

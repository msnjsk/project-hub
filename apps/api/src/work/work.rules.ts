import type { MilestoneStatus, PhaseStatus, TaskStatus } from "@prisma/client";

/** The default phase template (PRD §3.5). */
export const DEFAULT_PHASES: { name: string; deliverables: string }[] = [
  { name: "Requirement Analysis", deliverables: "Scope, requirements and acceptance criteria" },
  { name: "UI/UX Design", deliverables: "Wireframes, design system and approved screens" },
  { name: "Architecture and Setup", deliverables: "Architecture, repository and infrastructure" },
  { name: "Development", deliverables: "Frontend, backend and integrations" },
  { name: "Testing and QA", deliverables: "Unit, integration and acceptance testing" },
  { name: "Deployment", deliverables: "Staging, production and release" },
  { name: "Maintenance", deliverables: "Monitoring, fixes and enhancements" },
];

/** The standard final delivery checklist (PRD §3.8). All items are mandatory by default. */
export const FINAL_DELIVERY_CHECKLIST = [
  "Development tasks completed",
  "Code review completed",
  "Unit tests completed",
  "Integration tests completed",
  "QA approval received",
  "UAT completed where applicable",
  "Production deployment completed",
  "Domain and SSL verified",
  "Monitoring configured",
  "Backup verified",
  "Documentation updated",
  "Handover completed",
];

export type Criterion = { label: string; mandatory: boolean; done: boolean };

export const finalChecklist = (): Criterion[] => FINAL_DELIVERY_CHECKLIST.map((label) => ({ label, mandatory: true, done: false }));

/** Tasks that no longer count as outstanding work. */
export const CLOSED_TASK: TaskStatus[] = ["DONE", "CANCELLED"];
const CLOSED_PHASE: PhaseStatus[] = ["COMPLETED", "CANCELLED"];
const CLOSED_MILESTONE: MilestoneStatus[] = ["COMPLETED", "CANCELLED"];

/** Midnight UTC today, to compare with DATE columns. */
export function today(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

const DAY = 86_400_000;

/** Completion timestamp when a task's status changes. */
export function taskCompletedAt(next: TaskStatus, current: { status: TaskStatus; completedAt: Date | null } | null, now = new Date()): Date | null {
  if (next !== "DONE") return null;
  if (current?.status === "DONE" && current.completedAt) return current.completedAt;
  return now;
}

/** Task progress for a phase: done / (all − cancelled), as 0–100. Null when there are no counted tasks. */
export function calculatedProgress(tasks: { status: TaskStatus }[]): number | null {
  const counted = tasks.filter((task) => task.status !== "CANCELLED");
  if (!counted.length) return null;
  return Math.round((counted.filter((task) => task.status === "DONE").length / counted.length) * 100);
}

/** Actual dates filled in when a phase starts or completes, unless already set. */
export function phaseActualDates(
  next: PhaseStatus,
  current: { actualStart: Date | null; actualEnd: Date | null },
  now = new Date(),
): { actualStart?: Date; actualEnd?: Date } {
  const day = today(now);
  const result: { actualStart?: Date; actualEnd?: Date } = {};
  if ((next === "IN_PROGRESS" || next === "COMPLETED") && !current.actualStart) result.actualStart = day;
  if (next === "COMPLETED" && !current.actualEnd) result.actualEnd = day;
  return result;
}

export function isTaskOverdue(task: { status: TaskStatus; dueDate: Date | null }, now = new Date()): boolean {
  return Boolean(task.dueDate && !CLOSED_TASK.includes(task.status) && task.dueDate < today(now));
}

export type Risk = { level: "overdue" | "at_risk" | null; reasons: string[] };

/**
 * A phase is overdue past its planned finish, and at risk when blocked or
 * clearly behind the schedule its dates imply (PRD §3.6 "identify overdue and at-risk work").
 */
export function phaseRisk(
  phase: { status: PhaseStatus; plannedStart: Date | null; plannedEnd: Date | null; progress: number; blockers: string | null },
  now = new Date(),
): Risk {
  if (CLOSED_PHASE.includes(phase.status)) return { level: null, reasons: [] };
  const day = today(now);
  if (phase.plannedEnd && phase.plannedEnd < day) return { level: "overdue", reasons: ["Past its planned finish"] };
  const reasons: string[] = [];
  if (phase.status === "BLOCKED") reasons.push("Blocked");
  else if (phase.blockers?.trim()) reasons.push("Has open blockers");
  if (phase.plannedStart && phase.plannedEnd && phase.plannedEnd > phase.plannedStart && day > phase.plannedStart) {
    const expected = Math.min(100, ((day.getTime() - phase.plannedStart.getTime()) / (phase.plannedEnd.getTime() - phase.plannedStart.getTime())) * 100);
    if (expected - phase.progress >= 25) reasons.push(`Progress ${phase.progress}% against about ${Math.round(expected)}% expected`);
  }
  if (phase.plannedStart && phase.plannedStart < day && phase.status === "PENDING") reasons.push("Should have started");
  return { level: reasons.length ? "at_risk" : null, reasons };
}

/** A milestone is overdue past its due date, and at risk when marked so or due within a week with open tasks. */
export function milestoneRisk(
  milestone: { status: MilestoneStatus; dueDate: Date | null },
  openTasks: number,
  now = new Date(),
): Risk {
  if (CLOSED_MILESTONE.includes(milestone.status)) return { level: null, reasons: [] };
  const day = today(now);
  if (milestone.dueDate && milestone.dueDate < day) return { level: "overdue", reasons: ["Past its due date"] };
  const reasons: string[] = [];
  if (milestone.status === "AT_RISK") reasons.push("Marked at risk");
  if (milestone.dueDate && milestone.dueDate.getTime() - day.getTime() <= 7 * DAY && openTasks > 0) {
    reasons.push(`Due within a week with ${openTasks} open task${openTasks === 1 ? "" : "s"}`);
  }
  return { level: reasons.length ? "at_risk" : null, reasons };
}

/** Mandatory criteria still open, which block completing a milestone without an override. */
export function outstandingMandatory(criteria: Criterion[]): string[] {
  return criteria.filter((criterion) => criterion.mandatory && !criterion.done).map((criterion) => criterion.label);
}

/**
 * True when adding edges task → dependsOn would create a cycle. `edges` maps
 * each task to the tasks it depends on.
 */
export function createsCycle(taskId: string, dependsOn: string[], edges: Map<string, string[]>): boolean {
  const stack = [...dependsOn];
  const seen = new Set<string>();
  while (stack.length) {
    const current = stack.pop()!;
    if (current === taskId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    stack.push(...(edges.get(current) ?? []));
  }
  return false;
}

/** Reads a JSON column into criteria, dropping anything malformed. */
export function parseCriteria(value: unknown): Criterion[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null && typeof (item as { label?: unknown }).label === "string")
    .map((item) => ({ label: String(item.label), mandatory: item.mandatory !== false, done: item.done === true }));
}

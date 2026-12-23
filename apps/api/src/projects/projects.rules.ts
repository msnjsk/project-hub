import type { ProjectStatus } from "@prisma/client";

/** Statuses that mean the project has been delivered. */
const DELIVERED: ReadonlySet<ProjectStatus> = new Set(["LIVE", "MAINTENANCE"]);

/**
 * Keeps the completion timestamp in step with status (PRD §3.2): it is set the
 * first time a project reaches Live or Maintenance, kept while it stays there,
 * and cleared if the project goes back into delivery work.
 */
export function completedAtFor(
  nextStatus: ProjectStatus,
  current: { status: ProjectStatus; completedAt: Date | null },
  now: Date = new Date(),
): Date | null {
  if (DELIVERED.has(nextStatus)) return current.completedAt ?? now;
  if (nextStatus === "ARCHIVED" || nextStatus === "ON_HOLD") return current.completedAt;
  return null;
}

/** The status an archived project returns to when restored. */
export function statusOnRestore(statusBeforeArchive: ProjectStatus | null): ProjectStatus {
  return statusBeforeArchive && statusBeforeArchive !== "ARCHIVED" ? statusBeforeArchive : "PLANNING";
}

/** Health names as the web app shows them (PRD §3.2: green on track, amber at risk, red blocked). */
const HEALTH_LABELS: Record<string, string> = { GREEN: "On track", AMBER: "At risk", RED: "Blocked" };

export function healthLabel(value: string): string {
  return HEALTH_LABELS[value] ?? labelOf(value);
}

/** Human-readable label for activity descriptions, e.g. IN_PROGRESS -> "In Progress". */
export function labelOf(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

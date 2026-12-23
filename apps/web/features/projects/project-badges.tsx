import { format, parseISO } from "date-fns";

import {
  HEALTH_DOTS,
  HEALTH_LABELS,
  HEALTH_TONES,
  PRIORITY_LABELS,
  PRIORITY_TONES,
  STATUS_LABELS,
  STATUS_TONES,
  type Priority,
  type ProjectHealth,
  type ProjectStatus,
} from "./constants";

const pill = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold";

export function StatusBadge({ status }: { status: ProjectStatus }) {
  return <span className={`${pill} ${STATUS_TONES[status]}`}>{STATUS_LABELS[status]}</span>;
}

export function HealthBadge({ health }: { health: ProjectHealth }) {
  return (
    <span className={`${pill} ${HEALTH_TONES[health]}`}>
      <span className={`size-1.5 rounded-full ${HEALTH_DOTS[health]}`} />
      {HEALTH_LABELS[health]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <span className={`${pill} ${PRIORITY_TONES[priority]}`}>{PRIORITY_LABELS[priority]}</span>;
}

/** Formats a DATE column ("2026-03-31T00:00:00.000Z") without shifting it across time zones. */
export function formatDate(value: string | null, pattern = "d MMM yyyy"): string {
  if (!value) return "—";
  return format(parseISO(value.slice(0, 10)), pattern);
}

/** Formats a timestamp in the viewer's time zone. */
export function formatTimestamp(value: string | null, pattern = "d MMM yyyy, HH:mm"): string {
  if (!value) return "—";
  return format(parseISO(value), pattern);
}

/** True when the target date has passed and the project is not delivered or archived. */
export function isOverdue(project: { targetDate: string | null; status: ProjectStatus }): boolean {
  if (!project.targetDate || ["LIVE", "MAINTENANCE", "ARCHIVED"].includes(project.status)) return false;
  return project.targetDate.slice(0, 10) < new Date().toISOString().slice(0, 10);
}

export const TASK_STATUSES = ["BACKLOG", "TODO", "IN_PROGRESS", "REVIEW", "BLOCKED", "DONE", "CANCELLED"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  BACKLOG: "Backlog",
  TODO: "To do",
  IN_PROGRESS: "In progress",
  REVIEW: "Review",
  BLOCKED: "Blocked",
  DONE: "Done",
  CANCELLED: "Cancelled",
};

export const TASK_STATUS_TONES: Record<TaskStatus, string> = {
  BACKLOG: "bg-muted text-muted-foreground",
  TODO: "bg-info/10 text-info",
  IN_PROGRESS: "bg-primary/10 text-primary",
  REVIEW: "bg-chart-4/15 text-foreground",
  BLOCKED: "bg-danger/10 text-danger",
  DONE: "bg-success/10 text-success",
  CANCELLED: "bg-muted text-muted-foreground line-through",
};

export const PHASE_STATUSES = ["PENDING", "IN_PROGRESS", "BLOCKED", "COMPLETED", "CANCELLED"] as const;
export type PhaseStatus = (typeof PHASE_STATUSES)[number];
export const PHASE_STATUS_LABELS: Record<PhaseStatus, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  BLOCKED: "Blocked",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
export const PHASE_STATUS_TONES: Record<PhaseStatus, string> = {
  PENDING: "bg-muted text-muted-foreground",
  IN_PROGRESS: "bg-primary/10 text-primary",
  BLOCKED: "bg-danger/10 text-danger",
  COMPLETED: "bg-success/10 text-success",
  CANCELLED: "bg-muted text-muted-foreground line-through",
};

export const MILESTONE_STATUSES = ["PENDING", "IN_PROGRESS", "AT_RISK", "COMPLETED", "CANCELLED"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];
export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  AT_RISK: "At risk",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
export const MILESTONE_STATUS_TONES: Record<MilestoneStatus, string> = {
  PENDING: "bg-muted text-muted-foreground",
  IN_PROGRESS: "bg-primary/10 text-primary",
  AT_RISK: "bg-warning/15 text-warning",
  COMPLETED: "bg-success/10 text-success",
  CANCELLED: "bg-muted text-muted-foreground line-through",
};

/** Kanban columns. Cancelled tasks are listed, not boarded. */
export const BOARD_COLUMNS: TaskStatus[] = ["BACKLOG", "TODO", "IN_PROGRESS", "REVIEW", "BLOCKED", "DONE"];

export const RISK_TONES = { overdue: "text-danger", at_risk: "text-warning" } as const;

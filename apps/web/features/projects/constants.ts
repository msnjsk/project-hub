// Labels and visual tones for project enums. Values match the API (Prisma enums).

export const PROJECT_STATUSES = [
  "DRAFT",
  "PLANNING",
  "READY",
  "IN_PROGRESS",
  "ON_HOLD",
  "TESTING",
  "DEPLOYMENT",
  "LIVE",
  "MAINTENANCE",
  "ARCHIVED",
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
/** Statuses that can be chosen in forms. Archived is reached through the archive action. */
export const EDITABLE_STATUSES = [
  "DRAFT",
  "PLANNING",
  "READY",
  "IN_PROGRESS",
  "ON_HOLD",
  "TESTING",
  "DEPLOYMENT",
  "LIVE",
  "MAINTENANCE",
] as const satisfies readonly ProjectStatus[];
export type EditableStatus = (typeof EDITABLE_STATUSES)[number];

export const PROJECT_HEALTHS = ["GREEN", "AMBER", "RED"] as const;
export type ProjectHealth = (typeof PROJECT_HEALTHS)[number];

export const PRIORITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PROJECT_TYPES = [
  "WEB_APPLICATION",
  "MOBILE_APPLICATION",
  "SAAS_PRODUCT",
  "WEBSITE",
  "API_SERVICE",
  "IOT_EMBEDDED",
  "INTERNAL_TOOL",
  "OTHER",
] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  DRAFT: "Draft",
  PLANNING: "Planning",
  READY: "Ready",
  IN_PROGRESS: "In Progress",
  ON_HOLD: "On Hold",
  TESTING: "Testing",
  DEPLOYMENT: "Deployment",
  LIVE: "Live",
  MAINTENANCE: "Maintenance",
  ARCHIVED: "Archived",
};

export const HEALTH_LABELS: Record<ProjectHealth, string> = {
  GREEN: "On track",
  AMBER: "At risk",
  RED: "Blocked",
};

export const HEALTH_DESCRIPTIONS: Record<ProjectHealth, string> = {
  GREEN: "On track.",
  AMBER: "At risk, delayed or needs attention.",
  RED: "Blocked or significantly overdue.",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

export const TYPE_LABELS: Record<ProjectType, string> = {
  WEB_APPLICATION: "Web application",
  MOBILE_APPLICATION: "Mobile application",
  SAAS_PRODUCT: "SaaS product",
  WEBSITE: "Website",
  API_SERVICE: "API / backend service",
  IOT_EMBEDDED: "IoT / embedded",
  INTERNAL_TOOL: "Internal tool",
  OTHER: "Other",
};

export const STATUS_TONES: Record<ProjectStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  PLANNING: "bg-info/10 text-info",
  READY: "bg-info/10 text-info",
  IN_PROGRESS: "bg-primary/10 text-primary",
  ON_HOLD: "bg-warning/15 text-warning",
  TESTING: "bg-chart-4/15 text-foreground",
  DEPLOYMENT: "bg-chart-2/15 text-foreground",
  LIVE: "bg-success/10 text-success",
  MAINTENANCE: "bg-success/10 text-success",
  ARCHIVED: "bg-muted text-muted-foreground",
};

export const HEALTH_DOTS: Record<ProjectHealth, string> = {
  GREEN: "bg-success",
  AMBER: "bg-warning",
  RED: "bg-danger",
};

export const HEALTH_TONES: Record<ProjectHealth, string> = {
  GREEN: "bg-success/10 text-success",
  AMBER: "bg-warning/15 text-warning",
  RED: "bg-danger/10 text-danger",
};

export const PRIORITY_TONES: Record<Priority, string> = {
  CRITICAL: "bg-danger/10 text-danger",
  HIGH: "bg-warning/15 text-warning",
  MEDIUM: "bg-info/10 text-info",
  LOW: "bg-muted text-muted-foreground",
};

/** Suggested categories for the technology inventory (PRD §3.4). Free text is allowed too. */
export const TECHNOLOGY_CATEGORIES = [
  "Frontend",
  "Backend",
  "Database",
  "Hosting",
  "Build",
  "Testing",
  "DevOps",
  "Mobile",
  "Other",
] as const;

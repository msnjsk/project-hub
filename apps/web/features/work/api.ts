import type { Priority } from "@/features/projects/constants";
import { apiFetch } from "@/services/api";

import type { MilestoneStatus, PhaseStatus, TaskStatus } from "./constants";

type ProjectRef = { id: string; name: string; projectCode: string; archivedAt: string | null };
type UserRef = { id: string; name: string } | null;
export type Risk = { level: "overdue" | "at_risk" | null; reasons: string[] };

export type Phase = {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  sequence: number;
  status: PhaseStatus;
  /** Effective progress: from tasks when progressCalculated, otherwise the manual value. */
  progress: number;
  manualProgress: number;
  progressCalculated: boolean;
  plannedStart: string | null;
  plannedEnd: string | null;
  actualStart: string | null;
  actualEnd: string | null;
  deliverables: string | null;
  acceptanceCriteria: string | null;
  dependencies: string | null;
  blockers: string | null;
  notes: string | null;
  taskCounts: { total: number; done: number; open: number };
  risk: Risk;
  updatedAt: string;
};
export type PhaseInput = Partial<{
  name: string;
  description: string | null;
  status: PhaseStatus;
  progress: number;
  progressCalculated: boolean;
  plannedStart: string | null;
  plannedEnd: string | null;
  actualStart: string | null;
  actualEnd: string | null;
  deliverables: string | null;
  acceptanceCriteria: string | null;
  dependencies: string | null;
  blockers: string | null;
  notes: string | null;
}>;

export type Criterion = { label: string; mandatory: boolean; done: boolean };

export type Milestone = {
  id: string;
  projectId: string;
  project: ProjectRef;
  title: string;
  description: string | null;
  dueDate: string | null;
  completedAt: string | null;
  status: MilestoneStatus;
  priority: Priority;
  isFinal: boolean;
  acceptanceCriteria: Criterion[];
  outstandingCriteria: string[];
  overrideReason: string | null;
  overriddenAt: string | null;
  overriddenBy: UserRef;
  notes: string | null;
  taskCounts: { total: number; open: number; done: number };
  risk: Risk;
  updatedAt: string;
};
export type MilestoneInput = Partial<{
  title: string;
  description: string | null;
  dueDate: string | null;
  status: MilestoneStatus;
  priority: Priority;
  isFinal: boolean;
  acceptanceCriteria: Criterion[];
  notes: string | null;
  overrideReason: string | null;
}>;

type TaskRef = { id: string; title: string; status: TaskStatus };

export type Task = {
  id: string;
  projectId: string;
  project: ProjectRef;
  phaseId: string | null;
  phase: { id: string; name: string } | null;
  milestoneId: string | null;
  milestone: { id: string; title: string; isFinal: boolean } | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  plannedStart: string | null;
  dueDate: string | null;
  completedAt: string | null;
  estimatedHours: number | null;
  actualHours: number | null;
  tags: string[];
  notes: string | null;
  completionNotes: string | null;
  createdBy: UserRef;
  createdAt: string;
  updatedAt: string;
  dependencies: TaskRef[];
  blockedBy: string[];
  dependentCount: number;
  overdue: boolean;
  dependents?: TaskRef[];
};
export type TaskInput = Partial<{
  projectId: string;
  phaseId: string | null;
  milestoneId: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  plannedStart: string | null;
  dueDate: string | null;
  estimatedHours: number | null;
  actualHours: number | null;
  tags: string[];
  notes: string | null;
  completionNotes: string | null;
  dependsOn: string[];
}>;

export type TaskListParams = {
  search?: string;
  projectId?: string;
  phaseId?: string;
  milestoneId?: string;
  status?: TaskStatus[];
  priority?: Priority[];
  due?: "overdue" | "upcoming" | "completed" | "open";
  from?: string;
  to?: string;
  sort?: "due" | "priority" | "updated" | "created" | "title";
  page?: number;
  pageSize?: number;
};
export type TaskSummary = { total: number; open: number; overdue: number; upcoming: number; byStatus: Partial<Record<TaskStatus, number>> };

export type RoadmapProject = {
  id: string;
  name: string;
  projectCode: string;
  status: string;
  health: "GREEN" | "AMBER" | "RED";
  startDate: string | null;
  targetDate: string | null;
  archivedAt: string | null;
  progress: number | null;
  phases: Phase[];
  milestones: Milestone[];
  summary: {
    overdue: number;
    atRisk: number;
    finalMilestone: { id: string; title: string; dueDate: string | null; status: MilestoneStatus } | null;
    deliveryStatus: "delivered" | "late" | "slipping" | "at_risk" | "on_track";
    rangeStart: string | null;
    rangeEnd: string | null;
  };
};
export type Roadmap = { generatedAt: string; today: string; projects: RoadmapProject[] };

function toQuery(params: Record<string, unknown>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "" || (Array.isArray(value) && !value.length)) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}
const json = (body: unknown) => JSON.stringify(body);

export const phasesApi = {
  list: (projectId: string) => apiFetch<Phase[]>(`/projects/${projectId}/phases`),
  create: (projectId: string, body: PhaseInput) => apiFetch<Phase>(`/projects/${projectId}/phases`, { method: "POST", body: json(body) }),
  applyTemplate: (projectId: string) => apiFetch<Phase[]>(`/projects/${projectId}/phases/template`, { method: "POST" }),
  reorder: (projectId: string, ids: string[]) => apiFetch<Phase[]>(`/projects/${projectId}/phases/order`, { method: "PUT", body: json({ ids }) }),
  update: (id: string, body: PhaseInput) => apiFetch<Phase>(`/phases/${id}`, { method: "PATCH", body: json(body) }),
  remove: (id: string) => apiFetch<void>(`/phases/${id}`, { method: "DELETE" }),
};

export const milestonesApi = {
  list: (params: { projectId?: string; status?: MilestoneStatus[]; finalOnly?: boolean; from?: string; to?: string } = {}) =>
    apiFetch<Milestone[]>(`/milestones${toQuery(params)}`),
  forProject: (projectId: string) => apiFetch<Milestone[]>(`/projects/${projectId}/milestones`),
  create: (projectId: string, body: MilestoneInput) => apiFetch<Milestone>(`/projects/${projectId}/milestones`, { method: "POST", body: json(body) }),
  update: (id: string, body: MilestoneInput) => apiFetch<Milestone>(`/milestones/${id}`, { method: "PATCH", body: json(body) }),
  remove: (id: string) => apiFetch<void>(`/milestones/${id}`, { method: "DELETE" }),
};

export const tasksApi = {
  list: (params: TaskListParams) => apiFetch<{ items: Task[]; total: number; page: number; pageSize: number }>(`/tasks${toQuery(params)}`),
  summary: (projectId?: string) => apiFetch<TaskSummary>(`/tasks/summary${toQuery({ projectId })}`),
  get: (id: string) => apiFetch<Task>(`/tasks/${id}`),
  create: (body: TaskInput) => apiFetch<Task>("/tasks", { method: "POST", body: json(body) }),
  update: (id: string, body: TaskInput) => apiFetch<Task>(`/tasks/${id}`, { method: "PATCH", body: json(body) }),
  setDependencies: (id: string, dependsOn: string[]) => apiFetch<Task>(`/tasks/${id}/dependencies`, { method: "PUT", body: json({ dependsOn }) }),
  remove: (id: string) => apiFetch<void>(`/tasks/${id}`, { method: "DELETE" }),
};

export const roadmapApi = {
  all: () => apiFetch<Roadmap>("/roadmap"),
  forProject: (projectId: string) => apiFetch<Roadmap>(`/projects/${projectId}/roadmap`),
};

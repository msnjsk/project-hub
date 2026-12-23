import { apiFetch } from "@/services/api";

import type { Priority, ProjectHealth, ProjectStatus, ProjectType } from "./constants";

export type Technology = {
  id?: string;
  category: string;
  technologyName: string;
  version: string | null;
};

export type Project = {
  id: string;
  projectCode: string;
  name: string;
  description: string | null;
  businessObjective: string | null;
  projectType: ProjectType;
  clientName: string | null;
  status: ProjectStatus;
  health: ProjectHealth;
  priority: Priority;
  /** ISO timestamps; date-only fields are midnight UTC. */
  startDate: string | null;
  targetDate: string | null;
  completedAt: string | null;
  repositoryUrl: string | null;
  productionUrl: string | null;
  stagingUrl: string | null;
  projectOwner: string | null;
  notes: string | null;
  tags: string[];
  archivedAt: string | null;
  statusBeforeArchive: ProjectStatus | null;
  createdAt: string;
  updatedAt: string;
  technologies: Technology[];
  createdBy?: { id: string; name: string } | null;
  _count: { tasks: number; milestones: number; documents: number; phases?: number };
};

export type ProjectList = { items: Project[]; total: number; page: number; pageSize: number };

export type ProjectSummary = {
  total: number;
  archived: number;
  byStatus: Partial<Record<ProjectStatus, number>>;
  byHealth: Partial<Record<ProjectHealth, number>>;
};

export type ActivityEntry = {
  id: string;
  entityType: string;
  action: string;
  description: string | null;
  createdAt: string;
  user: { id: string; name: string } | null;
};

/** Body for create and edit. Dates are YYYY-MM-DD strings; empty optional fields are null. */
export type ProjectInput = {
  projectCode: string;
  name: string;
  description: string | null;
  businessObjective: string | null;
  projectType: ProjectType;
  clientName: string | null;
  status: Exclude<ProjectStatus, "ARCHIVED">;
  health: ProjectHealth;
  priority: Priority;
  startDate: string | null;
  targetDate: string | null;
  repositoryUrl: string | null;
  productionUrl: string | null;
  stagingUrl: string | null;
  projectOwner: string | null;
  notes: string | null;
  tags: string[];
};

export type ProjectListParams = {
  search?: string;
  status?: ProjectStatus[];
  health?: ProjectHealth[];
  type?: ProjectType[];
  priority?: Priority[];
  archived?: "active" | "archived" | "all";
  sort?: "updated" | "name" | "code" | "target" | "created";
  page?: number;
  pageSize?: number;
};

function toQuery(params: ProjectListParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

export const projectsApi = {
  list: (params: ProjectListParams = {}) => apiFetch<ProjectList>(`/projects${toQuery(params)}`),
  summary: () => apiFetch<ProjectSummary>("/projects/summary"),
  get: (id: string) => apiFetch<Project>(`/projects/${id}`),
  create: (input: ProjectInput & { technologies?: Technology[] }) =>
    apiFetch<Project>("/projects", { method: "POST", body: JSON.stringify(input) }),
  update: (id: string, input: Partial<ProjectInput>) =>
    apiFetch<Project>(`/projects/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
  archive: (id: string) => apiFetch<Project>(`/projects/${id}/archive`, { method: "POST" }),
  restore: (id: string) => apiFetch<Project>(`/projects/${id}/restore`, { method: "POST" }),
  setTechnologies: (id: string, technologies: Technology[]) =>
    apiFetch<Project>(`/projects/${id}/technologies`, {
      method: "PUT",
      body: JSON.stringify({
        technologies: technologies.map(({ category, technologyName, version }) => ({ category, technologyName, version })),
      }),
    }),
  activity: (id: string, limit = 50) => apiFetch<ActivityEntry[]>(`/projects/${id}/activity?limit=${limit}`),
  exportUrl: (id: string) => `/api/projects/${id}/export`,
};

/** "2026-03-31T00:00:00.000Z" -> "2026-03-31" for date inputs. */
export function toDateInput(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

import { apiFetch } from "@/services/api";

import type { EditableStatus, ProjectType } from "../projects/constants";
import type { Technology } from "../projects/api";

export type ImportSource = "local" | "github";

export type ScannedFolder = {
  key: string;
  name: string;
  files: Record<string, string>;
  rootEntries: string[];
  readme: { name: string; content: string } | null;
  remoteUrl: string | null;
};

export type GithubRepo = {
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  htmlUrl: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  private: boolean;
  fork: boolean;
  archived: boolean;
  defaultBranch: string;
  pushedAt: string | null;
  stars: number;
};

export type Candidate = {
  key: string;
  name: string;
  suggestedCode: string;
  projectType: ProjectType;
  description: string | null;
  repositoryUrl: string | null;
  productionUrl: string | null;
  tags: string[];
  technologies: Technology[];
  readme: { name: string; content: string; truncated: boolean } | null;
  warnings: string[];
  duplicate: { projectId: string; projectCode: string; name: string; reason: "repository" | "name"; archived: boolean } | null;
  error?: string;
};

export type ImportItem = {
  key: string;
  projectCode: string;
  name: string;
  description: string | null;
  projectType: ProjectType;
  status: EditableStatus;
  repositoryUrl: string | null;
  productionUrl: string | null;
  tags: string[];
  technologies: Technology[];
  readme: { name: string; content: string } | null;
  origin: string | null;
};

export type ImportResult =
  | { key: string; ok: true; projectId: string; projectCode: string; name: string; readme: "imported" | "skipped" | "none"; warnings: string[] }
  | { key: string; ok: false; error: string; field?: string };

/** The API accepts 2 MB request bodies; batches stay well under it. */
const MAX_BATCH_BYTES = 1_500_000;

/** Splits items into batches by count and by approximate JSON size. */
export function batches<T>(items: T[], maxCount: number): T[][] {
  const result: T[][] = [];
  let current: T[] = [];
  let size = 0;
  for (const item of items) {
    const itemSize = JSON.stringify(item).length;
    if (current.length && (current.length >= maxCount || size + itemSize > MAX_BATCH_BYTES)) {
      result.push(current);
      current = [];
      size = 0;
    }
    current.push(item);
    size += itemSize;
  }
  if (current.length) result.push(current);
  return result;
}

const post = <T,>(path: string, body: unknown) => apiFetch<T>(path, { method: "POST", body: JSON.stringify(body) });

export type DuplicateMatch = Candidate["duplicate"];

export type ProjectFilePreview = {
  projectCode: string;
  name: string;
  projectType: ProjectType;
  status: EditableStatus;
  exportedAt: string | null;
  counts: { technologies: number; phases: number; milestones: number; tasks: number; documents: number };
  warnings: string[];
  codeTaken: boolean;
  suggestedCode: string;
  duplicate: DuplicateMatch;
};

export type ProjectFileResult = { projectId: string; projectCode: string; name: string; warnings: string[] };

export const importsApi = {
  previewFile: (file: unknown) => post<ProjectFilePreview>("/imports/file/preview", { file }),
  importFile: (file: unknown, projectCode: string, name: string) => post<ProjectFileResult>("/imports/file", { file, projectCode, name }),
  status: () => apiFetch<{ github: { tokenConfigured: boolean } }>("/imports/status"),
  githubRepos: (source: string) =>
    apiFetch<{ owner: string; repos: GithubRepo[]; authenticated: boolean }>(`/imports/github/repos?source=${encodeURIComponent(source)}`),
  async analyseGithub(repos: string[]): Promise<Candidate[]> {
    const result: Candidate[] = [];
    for (const batch of batches(repos, 30)) result.push(...(await post<Candidate[]>("/imports/github/analyse", { repos: batch })));
    return result;
  },
  async analyseLocal(folders: ScannedFolder[]): Promise<Candidate[]> {
    const result: Candidate[] = [];
    for (const batch of batches(folders, 50)) result.push(...(await post<Candidate[]>("/imports/local/analyse", { folders: batch })));
    return result;
  },
  async importProjects(source: ImportSource, items: ImportItem[], onProgress?: (done: number) => void): Promise<ImportResult[]> {
    const results: ImportResult[] = [];
    for (const batch of batches(items, 25)) {
      const response = await post<{ results: ImportResult[] }>("/imports/projects", { source, items: batch });
      results.push(...response.results);
      onProgress?.(results.length);
    }
    return results;
  },
};

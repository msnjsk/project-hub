import { apiFetch, ApiError } from "@/services/api";

import type { DocumentCategory, DocumentFormat } from "./constants";

type UserRef = { id: string; name: string } | null;
type ProjectRef = { id: string; name: string; projectCode: string; projectType: string; archivedAt: string | null };

export type DocumentSummary = {
  id: string;
  projectId: string;
  title: string;
  category: DocumentCategory;
  format: DocumentFormat;
  version: number;
  isPublished: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  project: ProjectRef;
  updatedBy: UserRef;
  attachment: { fileName: string; sizeBytes: number } | null;
  snippet: string | null;
};

export type DocumentDetail = Omit<DocumentSummary, "snippet" | "attachment"> & {
  content: string | null;
  createdBy: UserRef;
  attachment: { fileName: string; mimeType: string; sizeBytes: number; sha256: string; createdAt: string } | null;
};

export type DocumentVersionSummary = {
  id: string;
  versionNumber: number;
  title: string;
  category: DocumentCategory;
  changeNote: string | null;
  createdAt: string;
  createdBy: UserRef;
};
export type DocumentVersion = DocumentVersionSummary & { content: string | null };

export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number };

export type CompletenessItem = {
  key: string;
  label: string;
  categories: DocumentCategory[];
  status: "complete" | "started" | "missing";
  documentId: string | null;
};
export type Completeness = {
  score: number;
  complete: number;
  total: number;
  items: CompletenessItem[];
  readme: { documentId: string; total: number; filled: string[]; missing: string[] } | null;
};

export type ReadmeOverviewRow = {
  project: { id: string; name: string; projectCode: string; projectType: string; status: string; archivedAt: string | null };
  readme: {
    id: string;
    format: DocumentFormat;
    version: number;
    updatedAt: string;
    updatedBy: UserRef;
    sectionsFilled: number | null;
    sectionsTotal: number | null;
    missingSections: string[];
  } | null;
};

export type SecretFinding = { kind: string; line: number; blocking: boolean };

/** Secret-scan findings from a 422, if that is what the error is. */
export function secretFindingsOf(error: unknown): { findings: SecretFinding[]; blocking: boolean } | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  const details = error.details as { secretFindings?: SecretFinding[]; blocking?: boolean } | undefined;
  if (!details?.secretFindings?.length) return null;
  return { findings: details.secretFindings, blocking: Boolean(details.blocking) };
}

export type ListDocumentsParams = {
  search?: string;
  projectId?: string;
  category?: DocumentCategory[];
  format?: DocumentFormat[];
  deleted?: "active" | "deleted";
  sort?: "updated" | "title" | "project" | "category";
  page?: number;
  pageSize?: number;
};

function toQuery(params: ListDocumentsParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "" || (Array.isArray(value) && !value.length)) continue;
    query.set(key, Array.isArray(value) ? value.join(",") : String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

const json = (body: unknown) => JSON.stringify(body);

export const documentsApi = {
  list: (params: ListDocumentsParams) => apiFetch<Paged<DocumentSummary>>(`/documents${toQuery(params)}`),
  readmeOverview: () => apiFetch<ReadmeOverviewRow[]>("/documents/readme-overview"),
  get: (id: string) => apiFetch<DocumentDetail>(`/documents/${id}`),
  update: (
    id: string,
    body: { baseVersion: number; title?: string; category?: DocumentCategory; content?: string; isPublished?: boolean; changeNote?: string | null; allowPossibleSecrets?: boolean },
  ) => apiFetch<DocumentDetail>(`/documents/${id}`, { method: "PATCH", body: json(body) }),
  remove: (id: string) => apiFetch<void>(`/documents/${id}`, { method: "DELETE" }),
  restore: (id: string) => apiFetch<DocumentDetail>(`/documents/${id}/restore`, { method: "POST" }),
  versions: (id: string) => apiFetch<DocumentVersionSummary[]>(`/documents/${id}/versions`),
  version: (id: string, n: number) => apiFetch<DocumentVersion>(`/documents/${id}/versions/${n}`),
  restoreVersion: (id: string, n: number) => apiFetch<DocumentDetail>(`/documents/${id}/versions/${n}/restore`, { method: "POST", body: json({}) }),
  downloadUrl: (id: string) => `/api/documents/${id}/download`,
  fileUrl: (id: string, disposition: "inline" | "attachment") => `/api/documents/${id}/file?disposition=${disposition}`,

  forProject: (projectId: string, params: ListDocumentsParams = {}) =>
    apiFetch<Paged<DocumentSummary>>(`/projects/${projectId}/documents${toQuery({ pageSize: 100, sort: "category", ...params })}`),
  create: (projectId: string, body: { title: string; category: DocumentCategory; template: "standard" | "blank" }) =>
    apiFetch<DocumentDetail>(`/projects/${projectId}/documents`, { method: "POST", body: json(body) }),
  upload: (projectId: string, file: File, fields: { title?: string; category: DocumentCategory; allowPossibleSecrets?: boolean }) => {
    const form = new FormData();
    form.append("file", file);
    if (fields.title) form.append("title", fields.title);
    form.append("category", fields.category);
    if (fields.allowPossibleSecrets) form.append("allowPossibleSecrets", "true");
    return apiFetch<DocumentDetail>(`/projects/${projectId}/documents/upload`, { method: "POST", body: form });
  },
  generateReadme: (projectId: string, replace = false) =>
    apiFetch<DocumentDetail>(`/projects/${projectId}/documents/readme`, { method: "POST", body: json({ replace }) }),
  completeness: (projectId: string) => apiFetch<Completeness>(`/projects/${projectId}/documents/completeness`),
  exportUrl: (projectId: string) => `/api/projects/${projectId}/documents/export`,
};

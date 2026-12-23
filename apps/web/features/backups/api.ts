import { apiFetch } from "@/services/api";

export type BackupType = "FULL" | "DATABASE" | "FILES";
export type BackupStatus = "RUNNING" | "VERIFIED" | "FAILED" | "PRUNED";
export type BackupHealth = "OK" | "STALE" | "NONE" | "NOT_CONFIGURED";

export type RestoreCheck = {
  ok: boolean;
  error?: string;
  tables?: number;
  rows?: number;
  missing?: string[];
  differences?: { table: string; expected: number; actual: number }[];
  durationMs: number;
  at: string;
};

export type Backup = {
  id: string;
  backupType: BackupType;
  status: BackupStatus;
  trigger: "MANUAL" | "SCHEDULED" | "PRE_RESTORE";
  fileName: string | null;
  sizeBytes: number | null;
  checksum: string | null;
  keyId: string | null;
  keyMatches: boolean;
  error: string | null;
  startedAt: string;
  completedAt: string | null;
  verifiedAt: string | null;
  restoreCheckedAt: string | null;
  restoreCheck: RestoreCheck | null;
  offsiteCopiedAt: string | null;
  prunedAt: string | null;
  durationMs: number | null;
  contents: {
    appVersion: string | null;
    database: { sizeBytes: number; tables: number; rows: number; migrations: number } | null;
    files: { count: number; totalBytes: number } | null;
  } | null;
};

export type BackupOverview = {
  configured: boolean;
  problems: string[];
  keyId: string | null;
  backupDir: string;
  offsiteDir: string | null;
  schedule: { dailyAt: string; nextRun: string } | null;
  retention: { dailyDays: number; weeklyWeeks: number; monthlyMonths: number };
  operation: string | null;
  running: Backup | null;
  lastVerified: Backup | null;
  lastFailed: Backup | null;
  health: BackupHealth;
  verifiedCount: number;
  verifiedBytes: number;
  total: number;
};

export type ToolCheck = { ok: boolean; version?: string; error?: string };

export type SystemHealth = {
  status: "ok" | "degraded" | "error";
  version: string;
  node: string;
  environment: string;
  uptimeSeconds: number;
  time: string;
  checks: Record<"database" | "storage" | "backupFolder" | "backups" | "backupTools", { ok: boolean; detail: string; freeBytes?: number | null; totalBytes?: number | null; latencyMs?: number | null }>;
  tools: { pgDump: ToolCheck; psql: ToolCheck };
  security: { cookieSecure: boolean; sessionHours: number; backupEncryption: boolean; offsiteCopy: boolean; dailySchedule: string | null; vaultLinks: boolean };
};

const post = { method: "POST" } as const;

export const backupsApi = {
  list: () => apiFetch<{ status: BackupOverview; backups: Backup[] }>("/backups?limit=200"),
  tools: (refresh = false) => apiFetch<{ pgDump: ToolCheck; psql: ToolCheck }>(`/backups/tools${refresh ? "?refresh=1" : ""}`),
  create: (type: BackupType) => apiFetch<Backup>("/backups", { method: "POST", body: JSON.stringify({ type }) }),
  verify: (id: string) => apiFetch<{ result: { ok: boolean; error?: string; entries?: number; files?: number }; backup: Backup }>(`/backups/${id}/verify`, post),
  restoreCheck: (id: string) => apiFetch<{ result: RestoreCheck; backup: Backup }>(`/backups/${id}/restore-check`, post),
  prune: () => apiFetch<{ pruned: number; kept: number }>("/backups/prune", post),
  remove: (id: string) => apiFetch<void>(`/backups/${id}`, { method: "DELETE" }),
  fileUrl: (id: string) => `/api/backups/${id}/file`,
};

export const systemApi = {
  health: () => apiFetch<SystemHealth>("/system/health"),
  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<void>("/auth/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),
};

export function formatBytes(bytes: number | null | undefined) {
  if (bytes === null || bytes === undefined) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export function formatDuration(ms: number | null | undefined) {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${ms} ms`;
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

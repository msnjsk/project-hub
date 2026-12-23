import { createHash } from "node:crypto";

/** PRD §9.3 initial retention policy. */
export const RETENTION = { dailyDays: 14, weeklyWeeks: 8, monthlyMonths: 12 } as const;

export const BACKUP_TYPES = ["FULL", "DATABASE", "FILES"] as const;
export type BackupKind = (typeof BACKUP_TYPES)[number];

export const includesDatabase = (type: BackupKind) => type !== "FILES";
export const includesFiles = (type: BackupKind) => type !== "DATABASE";

/**
 * Splits a command setting such as `docker exec -i "my container" pg_dump`
 * into argv. Double or single quotes group words; there is no shell, so
 * nothing in the value is ever interpreted.
 */
export function splitCommand(command: string): string[] {
  const words: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let started = false;
  for (const char of command.trim()) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started || current) words.push(current);
      current = "";
      started = false;
    } else {
      current += char;
    }
  }
  if (quote) throw new Error("Unbalanced quote in command setting");
  if (started || current) words.push(current);
  if (!words.length) throw new Error("Empty command setting");
  return words;
}

/** Query parameters libpq understands; Prisma-only ones such as `schema` are dropped. */
const LIBPQ_PARAMS = new Set(["sslmode", "sslrootcert", "sslcert", "sslkey", "connect_timeout", "application_name"]);

export type ToolConnection = {
  /** Connection URL with no password, safe to put on a command line. */
  url: (database?: string) => string;
  database: string;
  /** Passed to the tools as PGPASSWORD, never on the command line. */
  password: string;
};

export function toolConnection(databaseUrl: string, host?: string, port?: number): ToolConnection {
  const parsed = new URL(databaseUrl);
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) throw new Error("DATABASE_URL is not a PostgreSQL URL");
  const password = decodeURIComponent(parsed.password);
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, "")) || "postgres";
  const params = new URLSearchParams();
  for (const [key, value] of parsed.searchParams) if (LIBPQ_PARAMS.has(key)) params.set(key, value);
  const query = params.size ? `?${params}` : "";
  const user = parsed.username ? `${parsed.username}@` : "";
  const hostPart = `${host ?? parsed.hostname}:${port ?? (parsed.port || "5432")}`;
  return {
    database,
    password,
    url: (name = database) => `postgresql://${user}${hostPart}/${encodeURIComponent(name)}${query}`,
  };
}

/** Short, non-reversible fingerprint that tells which key encrypted an archive. */
export function keyFingerprint(key: Buffer): string {
  return createHash("sha256").update("cph-backup-key-id").update(key).digest("hex").slice(0, 12);
}

/** e.g. cph-full-20261222T101500Z-1a2b3c.cphbak */
export function archiveName(type: BackupKind, at: Date, id: string): string {
  const stamp = at.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return `cph-${type.toLowerCase()}-${stamp}-${id.slice(0, 6)}.cphbak`;
}

/** Only names this app writes are ever opened or deleted inside the backup folders. */
export const ARCHIVE_NAME = /^cph-(full|database|files)-\d{8}T\d{6}Z-[0-9a-f]{6}\.cphbak$/;

const dayKey = (date: Date) => date.toISOString().slice(0, 10);
const monthKey = (date: Date) => date.toISOString().slice(0, 7);
function weekKey(date: Date) {
  // ISO week: the Thursday of the date's week decides the year.
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/**
 * Which verified backups to keep: the newest of each day for 14 days, of each
 * ISO week for 8 weeks and of each month for 12 months. The newest backup is
 * always kept, whatever its age, so pruning can never leave nothing.
 */
export function backupsToKeep(backups: { id: string; startedAt: Date }[], now: Date): Set<string> {
  const newestFirst = [...backups].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  const keep = new Set<string>();
  if (newestFirst[0]) keep.add(newestFirst[0].id);

  const rules: { within: number; key: (date: Date) => string }[] = [
    { within: RETENTION.dailyDays * 86_400_000, key: dayKey },
    { within: RETENTION.weeklyWeeks * 7 * 86_400_000, key: weekKey },
    { within: RETENTION.monthlyMonths * 31 * 86_400_000, key: monthKey },
  ];
  for (const rule of rules) {
    const seen = new Set<string>();
    for (const backup of newestFirst) {
      if (now.getTime() - backup.startedAt.getTime() > rule.within) continue;
      const key = rule.key(backup.startedAt);
      if (seen.has(key)) continue;
      seen.add(key);
      keep.add(backup.id);
    }
  }
  return keep;
}

export type CountComparison = { missing: string[]; differences: { table: string; expected: number; actual: number }[] };

/** Compares row counts recorded at backup time with those of a restored copy. */
export function compareCounts(expected: Record<string, number>, actual: Record<string, number>, skip: string[] = []): CountComparison {
  const missing: string[] = [];
  const differences: CountComparison["differences"] = [];
  for (const [table, count] of Object.entries(expected)) {
    if (skip.includes(table)) continue;
    if (!(table in actual)) missing.push(table);
    else if (actual[table] !== count) differences.push({ table, expected: count, actual: actual[table]! });
  }
  return { missing, differences };
}

/** Next scheduled run: today at HH:MM local time, or tomorrow if that has passed. */
export function nextDailyRun(at: string, now: Date): Date {
  const [hours, minutes] = at.split(":").map(Number) as [number, number];
  const next = new Date(now);
  next.setHours(hours, minutes, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next;
}

/** Whether the daily run for `now`'s day is due: its time has passed and it has not run since. */
export function dailyRunDue(at: string, now: Date, lastScheduledStart: Date | null): boolean {
  const [hours, minutes] = at.split(":").map(Number) as [number, number];
  const slot = new Date(now);
  slot.setHours(hours, minutes, 0, 0);
  if (now.getTime() < slot.getTime()) return false;
  return !lastScheduledStart || lastScheduledStart.getTime() < slot.getTime();
}

/** Trims tool output for an error message and removes anything shaped like a connection password. */
export function safeToolError(output: string): string {
  return output
    .replace(/(postgres(?:ql)?:\/\/[^:@\s/]+):[^@\s]*@/gi, "$1:***@")
    .replace(/password=\S+/gi, "password=***")
    .trim()
    .slice(-800);
}

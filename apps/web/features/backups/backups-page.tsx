"use client";

import { formatDistanceToNow, parseISO } from "date-fns";
import { Archive, CheckCircle2, Download, FlaskConical, Loader2, RefreshCw, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { PageHeader, StatCard, reportError } from "@/features/infrastructure/shared";
import { useApi } from "@/hooks/use-api";

import { backupsApi, formatBytes, formatDuration, type Backup, type BackupHealth, type BackupStatus, type BackupType } from "./api";

const TYPE_LABELS: Record<BackupType, string> = { FULL: "Full", DATABASE: "Database", FILES: "Files" };
const TYPE_OPTIONS = ["FULL", "DATABASE", "FILES"] as const;
const TYPE_CHOICES: Record<BackupType, string> = { FULL: "Full (database + files)", DATABASE: "Database only", FILES: "Files only" };
const STATUS_TONES: Record<BackupStatus, string> = {
  RUNNING: "bg-primary/10 text-primary",
  VERIFIED: "bg-success/10 text-success",
  FAILED: "bg-danger/10 text-danger",
  PRUNED: "bg-muted text-muted-foreground",
};
const STATUS_LABELS: Record<BackupStatus, string> = { RUNNING: "Running", VERIFIED: "Verified", FAILED: "Failed", PRUNED: "Pruned" };
const TRIGGER_LABELS = { MANUAL: "Manual", SCHEDULED: "Scheduled", PRE_RESTORE: "Before restore" } as const;
const HEALTH: Record<BackupHealth, { label: string; tone: string; hint: string }> = {
  OK: { label: "Healthy", tone: "text-success", hint: "Verified backup in the last 36 hours" },
  STALE: { label: "Stale", tone: "text-danger", hint: "Last verified backup is over 36 hours old" },
  NONE: { label: "No backup", tone: "text-danger", hint: "Run the first backup" },
  NOT_CONFIGURED: { label: "Not set up", tone: "text-warning", hint: "Encryption key missing" },
};

const ago = (value: string | null) => (value ? formatDistanceToNow(parseISO(value), { addSuffix: true }) : "—");
const stamp = (value: string) => parseISO(value).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Backup history and operations (PRD §3.17, §7.4 "Backups"). */
export function BackupsPage() {
  const backups = useApi("backups", backupsApi.list);
  const tools = useApi("backups:tools", () => backupsApi.tools());
  const [type, setType] = useState<BackupType>("FULL");
  const [busy, setBusy] = useState<string | null>(null);
  const status = backups.data?.status;
  const rows = backups.data?.backups ?? [];
  const running = Boolean(status?.operation) || rows.some((row) => row.status === "RUNNING");

  // Poll while something runs, so the row turns Verified or Failed by itself.
  const { reload } = backups;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => void reload(), 2000);
    return () => clearInterval(timer);
  }, [running, reload]);

  const act = async (key: string, run: () => Promise<void>) => {
    setBusy(key);
    try {
      await run();
    } finally {
      setBusy(null);
      void backups.reload();
    }
  };

  const start = () =>
    act("create", async () => {
      try {
        await backupsApi.create(type);
        toast.success(`${TYPE_LABELS[type]} backup started. It is verified and restore-tested before it counts.`);
      } catch (err) {
        reportError(err, "Could not start the backup.");
      }
    });

  const verify = (row: Backup) =>
    act(`verify:${row.id}`, async () => {
      try {
        const { result } = await backupsApi.verify(row.id);
        if (result.ok) toast.success(`Archive verified: ${result.entries} entries, every checksum matches.`);
        else toast.error(`Verification failed: ${result.error}`);
      } catch (err) {
        reportError(err, "Could not verify the backup.");
      }
    });

  const restoreCheck = (row: Backup) =>
    act(`check:${row.id}`, async () => {
      try {
        const { result } = await backupsApi.restoreCheck(row.id);
        if (result.ok) toast.success(`Restore test passed: ${result.tables} tables, ${result.rows} rows restored into a scratch database.`);
        else toast.error(`Restore test failed: ${result.error}`);
      } catch (err) {
        reportError(err, "Could not run the restore test.");
      }
    });

  const remove = (row: Backup) => {
    if (!window.confirm(`Delete the ${TYPE_LABELS[row.backupType].toLowerCase()} backup from ${stamp(row.startedAt)}? Its archive file${status?.offsiteDir ? " and offsite copy" : ""} will be removed.`)) return;
    void act(`delete:${row.id}`, async () => {
      try {
        await backupsApi.remove(row.id);
        toast.success("Backup deleted");
      } catch (err) {
        reportError(err, "Could not delete the backup.");
      }
    });
  };

  const prune = () =>
    act("prune", async () => {
      try {
        const result = await backupsApi.prune();
        toast.success(result.pruned ? `Retention policy removed ${result.pruned} old backup(s).` : "Nothing to prune: every backup is within the retention policy.");
      } catch (err) {
        reportError(err, "Could not apply the retention policy.");
      }
    });

  const health = status ? HEALTH[status.health] : null;

  return (
    <div>
      <PageHeader
        title="Backups"
        description="Encrypted backups of the database and stored files. A backup counts only once it has been read back and restored into a scratch database."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ChoiceSelect<BackupType> id="backup-type" ariaLabel="Backup type" className="h-9 w-48 text-xs" value={type} options={TYPE_OPTIONS} labels={TYPE_CHOICES} disabled={running} onChange={(value) => value && setType(value)} />
            <Button size="sm" className="h-9 gap-1.5" disabled={!status?.configured || running || busy === "create"} onClick={() => void start()}>
              {running ? <Loader2 className="size-3.5 animate-spin" /> : <Archive className="size-3.5" />}
              {running ? "Backup running…" : "Back up now"}
            </Button>
          </div>
        }
      />

      {backups.error && !backups.data ? (
        <div className="rounded-xl border border-border bg-card p-6 text-center">
          <p className="text-sm font-semibold">The backups could not load</p>
          <p className="mt-1 text-xs text-muted-foreground">{backups.error.message}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => void backups.reload()}>Try again</Button>
        </div>
      ) : !status ? (
        <p className="text-xs text-muted-foreground">Loading backups…</p>
      ) : (
        <div className="space-y-5">
          {!status.configured && (
            <div className="rounded-xl border border-warning/40 bg-warning/5 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold"><TriangleAlert className="size-4 text-warning" />Backups are not set up yet</p>
              <ul className="mt-1.5 list-disc pl-5 text-xs text-muted-foreground">
                {status.problems.map((problem) => <li key={problem}>{problem}</li>)}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Generate a key with <code className="rounded bg-muted px-1">npm run backup -w @cph/api -- new-key</code> (or <code className="rounded bg-muted px-1">docker compose exec api node dist/scripts/backup.js new-key</code>), set it as <code className="rounded bg-muted px-1">BACKUP_ENCRYPTION_KEY</code>, store a copy in your password vault and restart the API.
              </p>
            </div>
          )}
          {status.lastFailed && (
            <div className="rounded-xl border border-danger/40 bg-danger/5 p-4 text-xs">
              <p className="font-semibold text-danger">The latest backup failed ({ago(status.lastFailed.startedAt)})</p>
              <p className="mt-1 text-muted-foreground">{status.lastFailed.error ?? "No error message was recorded."}</p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard label="Backup health" value={<span className={health?.tone}>{health?.label}</span>} hint={health?.hint} />
            <StatCard label="Last verified" value={status.lastVerified ? ago(status.lastVerified.startedAt) : "Never"} hint={status.lastVerified ? `${TYPE_LABELS[status.lastVerified.backupType]} · ${formatBytes(status.lastVerified.sizeBytes)}` : undefined} />
            <StatCard label="Verified backups" value={status.verifiedCount} hint={`${formatBytes(status.verifiedBytes)} on disk`} />
            <StatCard label="Daily schedule" value={status.schedule ? status.schedule.dailyAt : "Off"} hint={status.schedule ? `Next ${ago(status.schedule.nextRun)}` : "Set BACKUP_DAILY_AT, or run the CLI from cron"} />
            <StatCard label="Offsite copy" value={status.offsiteDir ? "On" : "Off"} tone={status.offsiteDir ? "text-success" : "text-warning"} hint={status.offsiteDir ? "Each verified archive is copied" : "Set BACKUP_OFFSITE_DIR"} />
          </div>

          <section className="rounded-xl border border-border bg-card" aria-label="Backup history">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold">History</h2>
                <p className="text-[11px] text-muted-foreground">
                  Retention keeps the newest backup of each day for {status.retention.dailyDays} days, of each week for {status.retention.weeklyWeeks} weeks and of each month for {status.retention.monthlyMonths} months.
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" disabled={running || busy === "prune"} onClick={() => void prune()}><Trash2 className="size-3.5" />Apply retention</Button>
                <Button size="sm" variant="ghost" className="h-8 gap-1.5 text-[11px]" onClick={() => void backups.reload()}><RefreshCw className="size-3.5" />Refresh</Button>
              </div>
            </div>
            {!rows.length ? (
              <p className="p-6 text-center text-xs text-muted-foreground">No backups yet.{status.configured ? " Choose a type and select Back up now." : ""}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border text-[11px] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 font-medium">Started</th>
                      <th className="px-3 py-2 font-medium">Type</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Size</th>
                      <th className="px-3 py-2 font-medium">Contents</th>
                      <th className="px-3 py-2 font-medium">Restore test</th>
                      <th className="px-3 py-2 font-medium">Offsite</th>
                      <th className="px-3 py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <BackupRow key={row.id} row={row} busy={busy} locked={running} offsite={Boolean(status.offsiteDir)} onVerify={verify} onCheck={restoreCheck} onDelete={remove} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-xl border border-border bg-card p-4 text-xs">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4 text-primary" />How backups are protected</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                <li>Each archive is encrypted with AES-256-GCM before it is written. Downloads stay encrypted.</li>
                <li>The key is read from the server environment and never stored in the database. Key fingerprint: <code className="rounded bg-muted px-1">{status.keyId ?? "—"}</code></li>
                <li>Every entry carries a SHA-256 checksum; verification decrypts the whole archive and checks each one.</li>
                <li>The database dump is restored into a temporary database and its row counts compared, then that database is dropped.</li>
                <li>Archives live in <code className="rounded bg-muted px-1 break-all">{status.backupDir}</code>{status.offsiteDir ? <> and are copied to <code className="rounded bg-muted px-1 break-all">{status.offsiteDir}</code></> : null}.</li>
              </ul>
              <p className="mt-3 text-muted-foreground">
                Tools: {tools.data ? (
                  <>
                    <ToolState label="pg_dump" ok={tools.data.pgDump.ok} detail={tools.data.pgDump.version ?? tools.data.pgDump.error} /> · <ToolState label="psql" ok={tools.data.psql.ok} detail={tools.data.psql.version ?? tools.data.psql.error} />
                  </>
                ) : tools.error ? "could not be checked" : "checking…"}
              </p>
            </section>
            <section className="rounded-xl border border-border bg-card p-4 text-xs">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><RefreshCw className="size-4 text-primary" />Restoring</h2>
              <p className="mt-2 text-muted-foreground">
                Restoring replaces live data, so it runs from the server&apos;s command line, not from the browser. The command verifies the archive, takes a safety backup of the current state, restores the database in one transaction and keeps the replaced files aside.
              </p>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-3 text-[11px] leading-5">{`docker compose exec api node dist/scripts/backup.js list
docker compose exec api node dist/scripts/backup.js restore <backup-id> --confirm
docker compose restart api`}</pre>
              <p className="mt-2 text-muted-foreground">Add <code className="rounded bg-muted px-1">--database-only</code> or <code className="rounded bg-muted px-1">--files-only</code> to restore one part, or <code className="rounded bg-muted px-1">--file &lt;path&gt;</code> to restore an archive copied back from offsite. See docs/backup-restore.md.</p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function ToolState({ label, ok, detail }: { label: string; ok: boolean; detail?: string | undefined }) {
  return (
    <span className={ok ? "text-success" : "text-danger"} title={detail}>
      {label} {ok ? "available" : "not available"}
    </span>
  );
}

function BackupRow({
  row,
  busy,
  locked,
  offsite,
  onVerify,
  onCheck,
  onDelete,
}: {
  row: Backup;
  busy: string | null;
  locked: boolean;
  offsite: boolean;
  onVerify: (row: Backup) => void;
  onCheck: (row: Backup) => void;
  onDelete: (row: Backup) => void;
}) {
  const hasFile = Boolean(row.fileName) && row.status !== "PRUNED" && row.status !== "RUNNING";
  const check = row.restoreCheck;
  const disabled = locked || Boolean(busy);
  return (
    <tr className="border-b border-border align-top last:border-0">
      <td className="px-4 py-2.5">
        <p className="font-medium">{stamp(row.startedAt)}</p>
        <p className="text-[11px] text-muted-foreground">{TRIGGER_LABELS[row.trigger]} · {formatDuration(row.durationMs)}</p>
      </td>
      <td className="px-3 py-2.5">{TYPE_LABELS[row.backupType]}</td>
      <td className="px-3 py-2.5">
        <Pill tone={STATUS_TONES[row.status]}>{row.status === "RUNNING" && <Loader2 className="size-3 animate-spin" />}{STATUS_LABELS[row.status]}</Pill>
        {row.error && <p className="mt-1 max-w-64 text-[11px] text-danger">{row.error}</p>}
        {!row.keyMatches && row.keyId && row.status !== "PRUNED" && <p className="mt-1 max-w-64 text-[11px] text-warning">Encrypted with a different key ({row.keyId})</p>}
      </td>
      <td className="px-3 py-2.5">{formatBytes(row.sizeBytes)}</td>
      <td className="px-3 py-2.5 text-muted-foreground">
        {row.contents?.database && <p>{row.contents.database.tables} tables · {row.contents.database.rows} rows</p>}
        {row.contents?.files && <p>{row.contents.files.count} files · {formatBytes(row.contents.files.totalBytes)}</p>}
        {!row.contents && "—"}
      </td>
      <td className="px-3 py-2.5">
        {check ? (
          check.ok ? (
            <span className="inline-flex items-center gap-1 text-success" title={`Restored ${check.tables} tables in ${formatDuration(check.durationMs)}${check.differences?.length ? `; ${check.differences.length} row count difference(s)` : ""}`}><CheckCircle2 className="size-3.5" />Passed</span>
          ) : (
            <span className="text-danger" title={check.error}>Failed</span>
          )
        ) : (
          <span className="text-muted-foreground">{row.backupType === "FILES" ? "n/a" : "—"}</span>
        )}
        {row.restoreCheckedAt && <p className="text-[11px] text-muted-foreground">{ago(row.restoreCheckedAt)}</p>}
      </td>
      <td className="px-3 py-2.5">{row.offsiteCopiedAt ? <span className="text-success">Copied</span> : <span className="text-muted-foreground">{offsite && row.status === "VERIFIED" ? "Missing" : "—"}</span>}</td>
      <td className="px-3 py-2.5">
        <div className="flex justify-end gap-1">
          {row.status === "VERIFIED" && (
            <Button asChild size="icon" variant="ghost" className="size-7" title="Download encrypted archive">
              <a href={backupsApi.fileUrl(row.id)} download aria-label={`Download backup from ${stamp(row.startedAt)}`}><Download className="size-3.5" /></a>
            </Button>
          )}
          {hasFile && (
            <Button size="icon" variant="ghost" className="size-7" title="Verify archive again" aria-label="Verify archive again" disabled={disabled} onClick={() => onVerify(row)}>
              {busy === `verify:${row.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}
            </Button>
          )}
          {hasFile && row.backupType !== "FILES" && (
            <Button size="icon" variant="ghost" className="size-7" title="Test restore into a scratch database" aria-label="Test restore" disabled={disabled} onClick={() => onCheck(row)}>
              {busy === `check:${row.id}` ? <Loader2 className="size-3.5 animate-spin" /> : <FlaskConical className="size-3.5" />}
            </Button>
          )}
          {row.status !== "RUNNING" && (
            <Button size="icon" variant="ghost" className="size-7 text-danger" title="Delete backup" aria-label="Delete backup" disabled={disabled} onClick={() => onDelete(row)}>
              <Trash2 className="size-3.5" />
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

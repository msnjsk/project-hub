"use client";

import { formatDistanceToNow, parseISO } from "date-fns";
import { Archive, BookOpen, Bot, CheckCircle2, CircleAlert, KeyRound, LifeBuoy, RefreshCw, Server, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Field } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AccessTokensSection } from "@/features/access-tokens/access-tokens-section";
import { useSession } from "@/features/auth/session-provider";
import { backupsApi, formatBytes, systemApi } from "@/features/backups/api";
import { fieldErrors, PageHeader, reportError } from "@/features/infrastructure/shared";
import { ReminderSettings } from "@/features/infrastructure/renewals-page";
import { useApi } from "@/hooks/use-api";

const MIN_PASSWORD = 12;

function Section({ id, icon, title, description, children }: { id: string; icon: ReactNode; title: string; description: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-border bg-card p-5" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="flex items-center gap-2 text-sm font-semibold">{icon}{title}</h2>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

/** Account, reminders, system health, backups and help (PRD §7.4 "Settings"). */
export function SettingsPage() {
  const { user } = useSession();
  return (
    <div>
      <PageHeader title="Settings" description="Your account, reminder windows, access tokens, system health and backups." />
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <div className="space-y-5">
          <Section id="account" icon={<UserRound className="size-4 text-primary" />} title="Account" description="The owner account used to sign in.">
            <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-xs">
              <dt className="text-muted-foreground">Name</dt>
              <dd className="font-medium">{user.name}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="font-medium">{user.email}</dd>
              <dt className="text-muted-foreground">Role</dt>
              <dd className="font-medium capitalize">{user.role.toLowerCase()}</dd>
            </dl>
          </Section>
          <Section id="password" icon={<KeyRound className="size-4 text-primary" />} title="Change password" description={`At least ${MIN_PASSWORD} characters. Every other signed-in session is signed out.`}>
            <PasswordForm />
          </Section>
          <Section id="reminders" icon={<RefreshCw className="size-4 text-primary" />} title="Renewal reminders" description="Used by Renewals, the dashboard and notifications.">
            <ReminderSettings onSaved={() => undefined} />
          </Section>
        </div>
        <div className="space-y-5">
          <SystemHealthSection />
          <BackupSummary />
          <HelpSection />
        </div>
      </div>
      <div className="mt-5">
        <Section id="access-tokens" icon={<Bot className="size-4 text-primary" />} title="Access tokens & MCP" description="Personal tokens let AI assistants such as Claude Code read and update the hub through its MCP server while you work.">
          <AccessTokensSection />
        </Section>
      </div>
    </div>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problems: Record<string, string> = {};
    if (!current) problems.currentPassword = "Enter your current password";
    if (next.length < MIN_PASSWORD) problems.newPassword = `Use at least ${MIN_PASSWORD} characters`;
    else if (next === current) problems.newPassword = "Choose a password different from the current one";
    if (confirm !== next) problems.confirm = "The passwords do not match";
    setErrors(problems);
    if (Object.keys(problems).length) return;

    setBusy(true);
    try {
      await systemApi.changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password changed. Other sessions were signed out.");
    } catch (err) {
      const fields = fieldErrors(err);
      if (Object.keys(fields).length) {
        setErrors({
          ...(fields.currentPassword ? { currentPassword: fields.currentPassword === "is incorrect" ? "The current password is incorrect" : fields.currentPassword } : {}),
          ...(fields.newPassword ? { newPassword: fields.newPassword } : {}),
        });
      } else {
        reportError(err, "Could not change the password.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="grid max-w-sm gap-3" onSubmit={(event) => void submit(event)} noValidate>
      <Field id="current-password" label="Current password" error={errors.currentPassword}>
        <Input id="current-password" type="password" autoComplete="current-password" className="h-9 text-xs" value={current} onChange={(event) => setCurrent(event.target.value)} />
      </Field>
      <Field id="new-password" label="New password" error={errors.newPassword}>
        <Input id="new-password" type="password" autoComplete="new-password" className="h-9 text-xs" value={next} onChange={(event) => setNext(event.target.value)} />
      </Field>
      <Field id="confirm-password" label="Confirm new password" error={errors.confirm}>
        <Input id="confirm-password" type="password" autoComplete="new-password" className="h-9 text-xs" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
      </Field>
      <div>
        <Button type="submit" size="sm" className="h-9" disabled={busy}>{busy ? "Changing…" : "Change password"}</Button>
      </div>
    </form>
  );
}

function CheckRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-2 py-2">
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" />}
      <span>
        <span className="block text-xs font-medium">{label}</span>
        <span className="block text-[11px] text-muted-foreground">{detail}</span>
      </span>
    </li>
  );
}

function SystemHealthSection() {
  const health = useApi("system:health", systemApi.health);
  const data = health.data;
  const space = (check?: { freeBytes?: number | null; totalBytes?: number | null }) =>
    check?.freeBytes !== null && check?.freeBytes !== undefined ? ` · ${formatBytes(check.freeBytes)} free of ${formatBytes(check.totalBytes ?? null)}` : "";
  return (
    <Section id="health" icon={<Server className="size-4 text-primary" />} title="System health" description="Live checks of the database, storage, backups and security settings.">
      {health.error && !data ? (
        <p className="text-xs text-danger">Health could not be checked: {health.error.message}</p>
      ) : !data ? (
        <p className="text-xs text-muted-foreground">Checking…</p>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              Status: <span className={data.status === "ok" ? "font-semibold text-success" : data.status === "degraded" ? "font-semibold text-warning" : "font-semibold text-danger"}>{data.status === "ok" ? "All checks pass" : data.status === "degraded" ? "Needs attention" : "Error"}</span>
              {" "}· Version {data.version} · Node {data.node} · Up {formatUptime(data.uptimeSeconds)}
            </span>
            <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11px]" onClick={() => void health.reload()}><RefreshCw className="size-3" />Re-check</Button>
          </div>
          <ul className="divide-y divide-border">
            <CheckRow ok={data.checks.database.ok} label="Database" detail={data.checks.database.detail} />
            <CheckRow ok={data.checks.storage.ok} label="File storage" detail={data.checks.storage.detail + space(data.checks.storage)} />
            <CheckRow ok={data.checks.backupFolder.ok} label="Backup folder" detail={data.checks.backupFolder.detail + space(data.checks.backupFolder)} />
            <CheckRow ok={data.checks.backups.ok} label="Backups" detail={data.checks.backups.detail} />
            <CheckRow ok={data.checks.backupTools.ok} label="Backup tools" detail={data.checks.backupTools.detail} />
          </ul>
          <h3 className="mt-4 flex items-center gap-1.5 text-xs font-semibold"><ShieldCheck className="size-3.5 text-primary" />Security settings</h3>
          <ul className="mt-1 divide-y divide-border">
            <CheckRow ok={data.security.cookieSecure} label="Secure cookies" detail={data.security.cookieSecure ? "Session cookies are sent over HTTPS only" : "COOKIE_SECURE is off: fine on localhost, turn it on behind HTTPS"} />
            <CheckRow ok={data.security.sessionHours <= 24} label="Session lifetime" detail={`Idle sessions expire after ${data.security.sessionHours} hours`} />
            <CheckRow ok={data.security.backupEncryption} label="Backup encryption" detail={data.security.backupEncryption ? "Archives are encrypted with AES-256-GCM" : "BACKUP_ENCRYPTION_KEY is not set"} />
            <CheckRow ok={data.security.offsiteCopy} label="Offsite copy" detail={data.security.offsiteCopy ? "Verified archives are copied to a second location" : "BACKUP_OFFSITE_DIR is not set"} />
            <CheckRow ok={Boolean(data.security.dailySchedule)} label="Daily backup" detail={data.security.dailySchedule ? `Runs every day at ${data.security.dailySchedule}` : "BACKUP_DAILY_AT is not set (or schedule the CLI with cron)"} />
          </ul>
        </>
      )}
    </Section>
  );
}

function BackupSummary() {
  const backups = useApi("settings:backups", backupsApi.list);
  const status = backups.data?.status;
  return (
    <Section id="backups" icon={<Archive className="size-4 text-primary" />} title="Backups" description="Encrypted, verified and restore-tested backups.">
      {!status ? (
        <p className="text-xs text-muted-foreground">{backups.error ? backups.error.message : "Loading…"}</p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <p>
            {status.lastVerified ? (
              <>Last verified backup {formatDistanceToNow(parseISO(status.lastVerified.startedAt), { addSuffix: true })} · {status.verifiedCount} kept · {formatBytes(status.verifiedBytes)}</>
            ) : status.configured ? (
              "No verified backup yet."
            ) : (
              "Backups are not set up: BACKUP_ENCRYPTION_KEY is missing."
            )}
          </p>
          <Button asChild size="sm" variant="outline" className="h-8 text-[11px]"><Link href="/backups">Open backups</Link></Button>
        </div>
      )}
    </Section>
  );
}

const DOCS = [
  { file: "README.md", what: "Overview, local development and commands" },
  { file: "docs/deployment.md", what: "Production deployment with Docker, nginx and HTTPS" },
  { file: "docs/backup-restore.md", what: "Backup schedule, offsite copies, restore and restore drills" },
  { file: "docs/security-checklist.md", what: "Go-live and periodic security checks" },
  { file: "docs/monitoring.md", what: "Health endpoints, Uptime Kuma and logs" },
  { file: "docs/mcp.md", what: "MCP server, access tokens and the CLAUDE.md snippet" },
];

function HelpSection() {
  return (
    <Section id="help" icon={<LifeBuoy className="size-4 text-primary" />} title="Help & documentation" description="Operating guides live in the repository alongside the code.">
      <ul className="space-y-2 text-xs">
        {DOCS.map((doc) => (
          <li key={doc.file} className="flex items-start gap-2">
            <BookOpen className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            <span><code className="rounded bg-muted px-1">{doc.file}</code> <span className="text-muted-foreground">— {doc.what}</span></span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-muted-foreground">
        Credentials never belong in this hub: keep passwords, keys and tokens in your password vault and store only the vault item reference here. The API documentation is at <code className="rounded bg-muted px-1">/api/docs</code> in development.
      </p>
    </Section>
  );
}

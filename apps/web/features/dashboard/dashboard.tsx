"use client";

import { format, formatDistanceToNow, parseISO } from "date-fns";
import { AlertTriangle, CalendarDays, ChevronDown, Cloud, FileText, FolderPlus, Info, ListTodo, Milestone, Plus, WalletCards } from "lucide-react";
import Link from "next/link";

import { Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { useSession } from "@/features/auth/session-provider";
import { formatTotals, type Subscription } from "@/features/finance/api";
import type { HostingOverview } from "@/features/infrastructure/api";
import { RENEWAL_KIND_LABELS } from "@/features/infrastructure/constants";
import { formatDay } from "@/features/infrastructure/shared";
import { HEALTH_DOTS, HEALTH_LABELS, STATUS_LABELS, STATUS_TONES, TYPE_LABELS, type ProjectHealth, type ProjectStatus, type ProjectType } from "@/features/projects/constants";
import { MILESTONE_STATUS_LABELS, MILESTONE_STATUS_TONES, TASK_STATUS_LABELS, TASK_STATUS_TONES, type MilestoneStatus, type TaskStatus } from "@/features/work/constants";
import { useApi } from "@/hooks/use-api";
import { apiFetch } from "@/services/api";

type Ref = { id: string; projectCode: string; name: string };
type DashboardData = {
  projects: {
    total: number;
    byStatus: Record<string, number>;
    byHealth: Record<string, number>;
    recent: { id: string; name: string; projectCode: string; projectType: ProjectType; status: ProjectStatus; health: ProjectHealth; targetDate: string | null; updatedAt: string; currentPhase: string | null; progress: number | null; openTasks: number; documents: number }[];
  };
  tasks: { open: number; overdue: number; dueSoon: number; byStatus: Record<string, number>; upcoming: { id: string; title: string; status: TaskStatus; dueDate: string | null; project: Ref }[] };
  milestones: { id: string; title: string; status: MilestoneStatus; dueDate: string | null; isFinal: boolean; project: Ref }[];
  infrastructure: HostingOverview;
  spend: { monthly: Record<string, number>; annual: Record<string, number>; active: number; upcoming: Subscription[] };
  deploymentsLast30Days: number;
  backup: { state: "ok" | "stale" | "none" | "not_configured"; lastVerifiedAt: string | null; backupType: string | null; sizeBytes: number | null; offsite: boolean; failedSinceVerified: boolean };
  activity: { id: string; entityType: string; action: string; description: string | null; createdAt: string; user: { name: string } | null; project: { id: string; projectCode: string } | null }[];
  alerts: { level: "danger" | "warning" | "info"; title: string; detail: string; href: string }[];
};

function greetingFor(date: Date) {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const card = "rounded-xl border border-border/80 bg-card p-5 shadow-xs";

/** Dashboard (PRD §7.4): live figures from every module. */
export function Dashboard() {
  const { user } = useSession();
  const { data, loading, error, reload } = useApi("dashboard", () => apiFetch<DashboardData>("/dashboard"));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1.5 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary"><span className="size-1.5 rounded-full bg-primary" />Workspace overview</p>
          <h1 className="text-[25px] font-semibold tracking-[-0.035em] text-foreground sm:text-[28px]">{greetingFor(new Date())}, {user.name.split(" ")[0]}</h1>
          <p className="mt-1.5 text-[12px] text-muted-foreground">Here&apos;s what&apos;s happening across your projects today.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 hidden items-center gap-2 text-[10px] font-medium text-muted-foreground sm:inline-flex"><CalendarDays className="size-3.5" />{format(new Date(), "EEEE, MMMM d, yyyy")}</span>
          <Button variant="outline" size="sm" className="h-9 gap-1.5 text-[11px]" asChild><Link href="/projects/new"><FolderPlus className="size-3.5" />Add project</Link></Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="sm" className="h-9 gap-1.5 text-[11px]"><Plus className="size-3.5" />Quick actions<ChevronDown className="ml-0.5 size-3" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem asChild><Link href="/projects/new"><FolderPlus className="size-4" />Create project</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/tasks"><ListTodo className="size-4" />Tasks board</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/milestones"><Milestone className="size-4" />Milestones</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/documents"><FileText className="size-4" />Documents</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/subscriptions"><WalletCards className="size-4" />Subscriptions</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/hosting"><Cloud className="size-4" />Hosting</Link></DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {error && !data ? (
        <div className={`${card} text-center`}>
          <p className="text-sm font-semibold">The dashboard could not load</p>
          <p className="mt-1 text-xs text-muted-foreground">{error.message}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => void reload()}>Try again</Button>
        </div>
      ) : !data ? (
        <p className="text-xs text-muted-foreground">{loading ? "Loading the dashboard…" : ""}</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="Active projects" value={data.projects.total} hint={`${data.projects.byHealth.RED ?? 0} off track · ${data.projects.byHealth.AMBER ?? 0} at risk`} href="/projects" />
            <Stat label="Open tasks" value={data.tasks.open} hint={`${data.tasks.overdue} overdue · ${data.tasks.dueSoon} due in 14 days`} tone={data.tasks.overdue ? "text-danger" : ""} href="/tasks" />
            <Stat label="Milestones in 30 days" value={data.milestones.length} hint={`${data.milestones.filter((item) => item.dueDate && item.dueDate.slice(0, 10) < today).length} overdue`} href="/milestones" />
            <Stat label="Monthly subscriptions" value={formatTotals(data.spend.monthly)} hint={`${data.spend.active} active`} href="/subscriptions" />
            <Stat label="Renewals in 30 days" value={data.infrastructure.renewals.counts.due} hint={`${data.infrastructure.renewals.counts.expired} overdue`} tone={data.infrastructure.renewals.counts.expired ? "text-danger" : "text-warning"} href="/renewals" />
          </div>

          <section className={card} aria-label="Projects">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Projects</h2>
              <Link href="/projects" className="text-[11px] font-medium text-primary hover:underline">All projects →</Link>
            </div>
            {!data.projects.recent.length ? (
              <p className="text-xs text-muted-foreground">No active projects yet. <Link href="/projects/new" className="text-primary hover:underline">Create the first one</Link>.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border text-[11px] text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Project</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Health</th>
                      <th className="px-3 py-2 font-medium">Current phase</th>
                      <th className="px-3 py-2 font-medium">Progress</th>
                      <th className="px-3 py-2 font-medium">Open tasks</th>
                      <th className="px-3 py-2 font-medium">Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.projects.recent.map((project) => (
                      <tr key={project.id} className="border-b border-border last:border-0">
                        <td className="py-2.5 pr-3">
                          <Link href={`/projects/${project.id}`} className="font-semibold hover:underline">{project.name}</Link>
                          <p className="text-[11px] text-muted-foreground">{project.projectCode} · {TYPE_LABELS[project.projectType]}</p>
                        </td>
                        <td className="px-3 py-2.5"><Pill tone={STATUS_TONES[project.status]}>{STATUS_LABELS[project.status]}</Pill></td>
                        <td className="px-3 py-2.5"><span className="inline-flex items-center gap-1.5"><span className={`size-2 rounded-full ${HEALTH_DOTS[project.health]}`} />{HEALTH_LABELS[project.health]}</span></td>
                        <td className="px-3 py-2.5 text-muted-foreground">{project.currentPhase ?? "—"}</td>
                        <td className="px-3 py-2.5">{project.progress === null ? <span className="text-muted-foreground">—</span> : <div className="w-24"><p className="text-[11px]">{project.progress}%</p><Progress value={project.progress} className="h-1" /></div>}</td>
                        <td className="px-3 py-2.5">{project.openTasks}</td>
                        <td className="px-3 py-2.5">{formatDay(project.targetDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className={card} aria-label="Tasks needing attention">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Tasks needing attention</h2>
                <Link href="/tasks" className="text-[11px] font-medium text-primary hover:underline">Tasks board →</Link>
              </div>
              {!data.tasks.upcoming.length ? (
                <p className="text-xs text-muted-foreground">Nothing overdue or due in the next 14 days.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.tasks.upcoming.map((task) => {
                    const overdue = task.dueDate !== null && task.dueDate.slice(0, 10) < today;
                    return (
                      <li key={task.id} className="flex items-center gap-2 py-2 text-xs">
                        <Pill tone="bg-primary/8 text-primary">{task.project.projectCode}</Pill>
                        <span className="min-w-0 flex-1 truncate">{task.title}</span>
                        <Pill tone={TASK_STATUS_TONES[task.status]}>{TASK_STATUS_LABELS[task.status]}</Pill>
                        <span className={`w-20 text-right text-[11px] ${overdue ? "font-semibold text-danger" : "text-muted-foreground"}`}>{formatDay(task.dueDate)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            <section className={card} aria-label="Upcoming milestones">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Upcoming milestones</h2>
                <Link href="/roadmap" className="text-[11px] font-medium text-primary hover:underline">Roadmap →</Link>
              </div>
              {!data.milestones.length ? (
                <p className="text-xs text-muted-foreground">No milestones due in the next 30 days.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.milestones.map((item) => (
                    <li key={item.id} className="flex items-center gap-2 py-2 text-xs">
                      <Pill tone="bg-primary/8 text-primary">{item.project.projectCode}</Pill>
                      <span className="min-w-0 flex-1 truncate">{item.title}{item.isFinal ? " · final" : ""}</span>
                      <Pill tone={MILESTONE_STATUS_TONES[item.status]}>{MILESTONE_STATUS_LABELS[item.status]}</Pill>
                      <span className={`w-20 text-right text-[11px] ${item.dueDate && item.dueDate.slice(0, 10) < today ? "font-semibold text-danger" : "text-muted-foreground"}`}>{formatDay(item.dueDate)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className={card} aria-label="Alerts">
              <h2 className="mb-3 text-sm font-semibold">Alerts</h2>
              {!data.alerts.length ? (
                <p className="text-xs text-muted-foreground">All clear — nothing overdue, failing or expiring.</p>
              ) : (
                <ul className="space-y-2">
                  {data.alerts.map((alert, index) => (
                    <li key={index}>
                      <Link href={alert.href} className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs hover:bg-muted/40 ${alert.level === "danger" ? "border-danger/30" : alert.level === "warning" ? "border-warning/40" : "border-border"}`}>
                        {alert.level === "info" ? <Info className="mt-0.5 size-3.5 text-info" /> : <AlertTriangle className={`mt-0.5 size-3.5 ${alert.level === "danger" ? "text-danger" : "text-warning"}`} />}
                        <span><span className="font-semibold">{alert.title}</span>{alert.detail && <span className="block text-[11px] text-muted-foreground">{alert.detail}</span>}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className={card} aria-label="Infrastructure">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Infrastructure</h2>
                <Link href="/hosting" className="text-[11px] font-medium text-primary hover:underline">Hosting →</Link>
              </div>
              <dl className="mb-3 grid grid-cols-4 gap-2 text-center">
                {[
                  ["Active", data.infrastructure.services.active, "text-success"],
                  ["Expired", data.infrastructure.services.expired, data.infrastructure.services.expired ? "text-danger" : ""],
                  ["Inactive", data.infrastructure.services.inactive, ""],
                  ["Domains", data.infrastructure.domains.total, ""],
                ].map(([label, value, tone]) => (
                  <div key={label as string} className="rounded-lg bg-muted/50 p-2">
                    <dd className={`text-lg font-semibold ${tone}`}>{value}</dd>
                    <dt className="text-[10px] text-muted-foreground">{label}</dt>
                  </div>
                ))}
              </dl>
              <p className="mb-1 text-[11px] font-medium text-muted-foreground">Next renewals</p>
              {!data.infrastructure.renewals.next.length ? (
                <p className="text-xs text-muted-foreground">Nothing renews in the next 30 days.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {data.infrastructure.renewals.next.slice(0, 5).map((item) => (
                    <li key={`${item.kind}:${item.id}`} className="flex items-center gap-2 py-1.5 text-xs">
                      <Link href={item.href} className="min-w-0 flex-1 truncate hover:underline">{item.name}</Link>
                      <span className="text-[11px] text-muted-foreground">{RENEWAL_KIND_LABELS[item.kind]}</span>
                      <span className={`w-16 text-right text-[11px] ${item.state === "expired" ? "font-semibold text-danger" : ""}`}>{item.state === "expired" ? `${-item.daysLeft}d ago` : `${item.daysLeft}d`}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11px] text-muted-foreground">{data.deploymentsLast30Days} deployment(s) recorded in the last 30 days · {formatTotals(data.spend.annual)} a year in subscriptions</p>
              <Link href="/backups" className="mt-3 flex items-center justify-between rounded-lg border border-border px-3 py-2 text-[11px] hover:bg-muted/40">
                <span className="inline-flex items-center gap-2">
                  <span className={`size-2 rounded-full ${data.backup.state === "ok" && !data.backup.failedSinceVerified ? "bg-success" : data.backup.state === "not_configured" ? "bg-warning" : "bg-danger"}`} />
                  <span className="font-medium">Last successful backup</span>
                </span>
                <span className="text-muted-foreground">
                  {data.backup.lastVerifiedAt ? `${formatDistanceToNow(parseISO(data.backup.lastVerifiedAt), { addSuffix: true })}${data.backup.offsite ? " · offsite copy" : ""}` : data.backup.state === "not_configured" ? "Not set up" : "None yet"}
                </span>
              </Link>
            </section>
          </div>

          <section className={card} aria-label="Recent activity">
            <h2 className="mb-3 text-sm font-semibold">Recent activity</h2>
            {!data.activity.length ? (
              <p className="text-xs text-muted-foreground">No activity yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {data.activity.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-2 py-2 text-xs">
                    {entry.project ? <Link href={`/projects/${entry.project.id}?tab=activity`}><Pill tone="bg-primary/8 text-primary">{entry.project.projectCode}</Pill></Link> : <Pill tone="bg-muted text-muted-foreground">{entry.entityType.toLowerCase().replace(/_/g, " ")}</Pill>}
                    <span className="min-w-0 flex-1 truncate">{entry.description ?? `${entry.entityType} ${entry.action}`}</span>
                    <span className="text-[11px] text-muted-foreground">{entry.user?.name ?? "System"} · {formatDistanceToNow(parseISO(entry.createdAt), { addSuffix: true })}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border/80 pt-4 text-[10px] text-muted-foreground">
        <span className="font-medium text-foreground/70">Company Project Hub <span className="mx-1.5 text-border">|</span> Version 1.0.0</span>
        <span>Internal Project Management System</span>
      </footer>
    </>
  );
}

function Stat({ label, value, hint, tone = "", href }: { label: string; value: string | number; hint: string; tone?: string; href: string }) {
  return (
    <Link href={href} className="rounded-xl border border-border/80 bg-card p-4 shadow-xs transition-colors hover:border-primary/40">
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className={`mt-1 truncate text-2xl font-semibold tracking-tight ${tone}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>
    </Link>
  );
}

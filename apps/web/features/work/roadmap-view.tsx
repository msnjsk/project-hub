"use client";

import { addDays, differenceInCalendarDays, eachMonthOfInterval, endOfMonth, format, max as maxDate, min as minDate, parseISO, startOfMonth } from "date-fns";
import { AlertTriangle, CalendarRange, Star } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { Pill } from "@/components/form-bits";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, HealthBadge } from "@/features/projects/project-badges";
import { useApi } from "@/hooks/use-api";

import { roadmapApi, type Milestone, type Phase, type RoadmapProject } from "./api";
import { MILESTONE_STATUS_LABELS, PHASE_STATUS_LABELS } from "./constants";
import { MilestonesPanel } from "./milestones-panel";

const DELIVERY: Record<RoadmapProject["summary"]["deliveryStatus"], { label: string; tone: string }> = {
  delivered: { label: "Delivered", tone: "bg-success/10 text-success" },
  on_track: { label: "On track", tone: "bg-success/10 text-success" },
  at_risk: { label: "At risk", tone: "bg-warning/15 text-warning" },
  slipping: { label: "Slipping", tone: "bg-danger/10 text-danger" },
  late: { label: "Past target date", tone: "bg-danger/10 text-danger" },
};

const BAR_TONES: Record<Phase["status"], string> = {
  PENDING: "bg-muted-foreground/25",
  IN_PROGRESS: "bg-primary/70",
  BLOCKED: "bg-danger/70",
  COMPLETED: "bg-success/70",
  CANCELLED: "bg-muted-foreground/15",
};

const day = (value: string) => parseISO(value.slice(0, 10));

/**
 * The delivery roadmap (PRD §3.6): a Gantt-style timeline of phases and
 * milestones, phase progress, a delivery summary and a milestone calendar.
 * With `projectId` it shows one project.
 */
export function RoadmapView({ projectId }: { projectId?: string }) {
  const { data, loading, error } = useApi(`roadmap:${projectId ?? "all"}`, () => (projectId ? roadmapApi.forProject(projectId) : roadmapApi.all()));
  const [view, setView] = useState<"timeline" | "summary" | "calendar">("timeline");

  if (loading && !data) return <Skeleton className="h-72 w-full rounded-xl" />;
  if (error) return <p className="rounded-xl border border-border bg-card p-6 text-xs text-danger">{error.message}</p>;
  const projects = data?.projects ?? [];
  const today = day(data!.today);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
          {(Object.keys(BAR_TONES) as Phase["status"][]).map((status) => (
            <span key={status} className="inline-flex items-center gap-1.5"><span className={`h-2 w-4 rounded-sm ${BAR_TONES[status]}`} />{PHASE_STATUS_LABELS[status]}</span>
          ))}
          <span className="inline-flex items-center gap-1.5"><span className="text-[13px] leading-none">◆</span>Milestone</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3 w-px bg-danger" />Today</span>
        </div>
        <div className="flex gap-0.5 rounded-md bg-muted p-0.5" role="group" aria-label="Roadmap view">
          {(
            [
              ["timeline", "Timeline"],
              ["summary", "Delivery summary"],
              ["calendar", "Milestone calendar"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`rounded px-2.5 py-1.5 text-[11px] font-medium ${view === id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "calendar" ? (
        <MilestonesPanel projectId={projectId} readOnly />
      ) : !projects.length ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <CalendarRange className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-2 text-xs font-medium">No active projects to plan yet</p>
        </div>
      ) : view === "summary" ? (
        <DeliverySummary projects={projects} />
      ) : (
        <Timeline projects={projects} today={today} single={Boolean(projectId)} />
      )}
    </div>
  );
}

function DeliverySummary({ projects }: { projects: RoadmapProject[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border/80 bg-card shadow-xs">
      <table className="w-full text-left text-xs">
        <thead className="text-[10px] uppercase tracking-wide text-muted-foreground">
          <tr className="border-b border-border/70">
            <th className="px-4 py-2 font-semibold">Project</th>
            <th className="px-3 py-2 font-semibold">Health</th>
            <th className="px-3 py-2 font-semibold">Progress</th>
            <th className="px-3 py-2 font-semibold">Current phase</th>
            <th className="px-3 py-2 font-semibold">Final milestone</th>
            <th className="px-3 py-2 font-semibold">Target</th>
            <th className="px-3 py-2 font-semibold">Delivery</th>
            <th className="px-3 py-2 font-semibold">Overdue / at risk</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {projects.map((project) => {
            const current = project.phases.find((phase) => phase.status === "IN_PROGRESS" || phase.status === "BLOCKED") ?? project.phases.find((phase) => phase.status === "PENDING");
            return (
              <tr key={project.id}>
                <td className="px-4 py-2"><Link href={`/projects/${project.id}?tab=roadmap`} className="font-medium hover:text-primary hover:underline">{project.projectCode} · {project.name}</Link></td>
                <td className="px-3 py-2"><HealthBadge health={project.health} /></td>
                <td className="px-3 py-2">{project.progress === null ? "—" : `${project.progress}%`}</td>
                <td className="px-3 py-2 text-muted-foreground">{current ? `${current.name} (${PHASE_STATUS_LABELS[current.status]})` : project.phases.length ? "All phases closed" : "No phases"}</td>
                <td className="px-3 py-2 text-muted-foreground">{project.summary.finalMilestone ? `${project.summary.finalMilestone.title} · ${formatDate(project.summary.finalMilestone.dueDate)} · ${MILESTONE_STATUS_LABELS[project.summary.finalMilestone.status]}` : <span className="text-warning">None</span>}</td>
                <td className="px-3 py-2 text-muted-foreground">{formatDate(project.targetDate)}</td>
                <td className="px-3 py-2"><Pill tone={DELIVERY[project.summary.deliveryStatus].tone}>{DELIVERY[project.summary.deliveryStatus].label}</Pill></td>
                <td className="px-3 py-2">
                  <span className={project.summary.overdue ? "font-semibold text-danger" : "text-muted-foreground"}>{project.summary.overdue}</span>
                  {" / "}
                  <span className={project.summary.atRisk ? "font-semibold text-warning" : "text-muted-foreground"}>{project.summary.atRisk}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Timeline({ projects, today, single }: { projects: RoadmapProject[]; today: Date; single: boolean }) {
  const dates = projects.flatMap((project) => [project.summary.rangeStart, project.summary.rangeEnd]).filter((value): value is string => Boolean(value)).map(day);
  if (!dates.length) {
    return <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-xs text-muted-foreground">Add planned dates to phases and due dates to milestones to see them on the timeline.</p>;
  }
  const start = startOfMonth(minDate([...dates, today]));
  const end = endOfMonth(maxDate([...dates, today]));
  const total = differenceInCalendarDays(end, start) + 1;
  const pct = (date: Date) => (differenceInCalendarDays(date, start) / total) * 100;
  const months = eachMonthOfInterval({ start, end });
  const todayLeft = pct(today);

  return (
    <div className="overflow-x-auto rounded-xl border border-border/80 bg-card shadow-xs">
      <div style={{ minWidth: Math.max(720, months.length * 90) + 220 }}>
        <div className="flex border-b border-border/70 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          <div className="w-[220px] shrink-0 px-4 py-2">{single ? "Phase" : "Project / phase"}</div>
          <div className="relative flex-1">
            {months.map((month) => (
              <div key={month.toISOString()} className="absolute top-0 h-full border-l border-border/60 px-1.5 py-2" style={{ left: `${pct(month)}%` }}>
                {format(month, months.length > 12 ? "MMM yy" : "MMM yyyy")}
              </div>
            ))}
          </div>
        </div>
        {projects.map((project) => (
          <div key={project.id} className="border-b border-border/60 last:border-b-0">
            {!single && (
              <Row label={<Link href={`/projects/${project.id}?tab=roadmap`} className="font-semibold text-foreground hover:text-primary">{project.projectCode} · {project.name}</Link>} todayLeft={todayLeft} months={months.map(pct)} strong>
                {project.startDate && project.targetDate && (
                  <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-foreground/15" style={{ left: `${pct(day(project.startDate))}%`, width: `${Math.max(0.5, pct(addDays(day(project.targetDate), 1)) - pct(day(project.startDate)))}%` }} title={`Project ${formatDate(project.startDate)} – ${formatDate(project.targetDate)}`} />
                )}
                <MilestoneMarks milestones={project.milestones} pct={pct} />
              </Row>
            )}
            {project.phases.map((phase) => (
              <Row
                key={phase.id}
                label={
                  <span className="flex items-center gap-1.5">
                    <span className="truncate">{phase.name}</span>
                    {phase.risk.level && <AlertTriangle className={`size-3 shrink-0 ${phase.risk.level === "overdue" ? "text-danger" : "text-warning"}`} aria-label={phase.risk.reasons.join("; ")} />}
                  </span>
                }
                todayLeft={todayLeft}
                months={months.map(pct)}
              >
                {phase.plannedStart && phase.plannedEnd ? (
                  <div
                    className={`absolute top-1/2 h-4 -translate-y-1/2 overflow-hidden rounded ${BAR_TONES[phase.status]} ${phase.risk.level === "overdue" ? "ring-2 ring-danger/60" : phase.risk.level === "at_risk" ? "ring-2 ring-warning/60" : ""}`}
                    style={{ left: `${pct(day(phase.plannedStart))}%`, width: `${Math.max(0.6, pct(addDays(day(phase.plannedEnd), 1)) - pct(day(phase.plannedStart)))}%` }}
                    title={`${phase.name}: ${formatDate(phase.plannedStart)} – ${formatDate(phase.plannedEnd)} · ${phase.progress}% · ${PHASE_STATUS_LABELS[phase.status]}${phase.risk.reasons.length ? ` · ${phase.risk.reasons.join("; ")}` : ""}`}
                  >
                    <div className="h-full bg-foreground/20" style={{ width: `${phase.progress}%` }} />
                  </div>
                ) : (
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">No planned dates</span>
                )}
                {phase.actualStart && (
                  <div
                    className="absolute bottom-1 h-0.5 rounded bg-foreground/60"
                    style={{ left: `${pct(day(phase.actualStart))}%`, width: `${Math.max(0.3, pct(addDays(phase.actualEnd ? day(phase.actualEnd) : today, 1)) - pct(day(phase.actualStart)))}%` }}
                    title={`Actual: ${formatDate(phase.actualStart)} – ${phase.actualEnd ? formatDate(phase.actualEnd) : "now"}`}
                  />
                )}
              </Row>
            ))}
            {single && project.milestones.length > 0 && (
              <Row label={<span className="font-semibold">Milestones</span>} todayLeft={todayLeft} months={months.map(pct)}>
                <MilestoneMarks milestones={project.milestones} pct={pct} />
              </Row>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-border/70 px-4 py-2 text-[10px] text-muted-foreground">
        {projects.flatMap((project) => project.phases.filter((phase) => phase.risk.level).map((phase) => ({ project, phase }))).slice(0, 12).map(({ project, phase }) => (
          <Pill key={phase.id} tone={phase.risk.level === "overdue" ? "bg-danger/10 text-danger" : "bg-warning/15 text-warning"}>
            {single ? "" : `${project.projectCode} · `}{phase.name}: {phase.risk.reasons[0]}
          </Pill>
        ))}
      </div>
    </div>
  );
}

function Row({ label, children, todayLeft, months, strong }: { label: ReactNode; children: ReactNode; todayLeft: number; months: number[]; strong?: boolean }) {
  return (
    <div className={`flex ${strong ? "bg-muted/30" : ""}`}>
      <div className="w-[220px] shrink-0 truncate px-4 py-2 text-[12px] text-foreground">{label}</div>
      <div className="relative h-9 flex-1">
        {months.map((left) => <div key={left} className="absolute top-0 h-full border-l border-border/40" style={{ left: `${left}%` }} />)}
        <div className="absolute top-0 z-10 h-full w-px bg-danger/70" style={{ left: `${todayLeft}%` }} />
        {children}
      </div>
    </div>
  );
}

function MilestoneMarks({ milestones, pct }: { milestones: Milestone[]; pct: (date: Date) => number }) {
  return (
    <>
      {milestones
        .filter((milestone) => milestone.dueDate)
        .map((milestone) => (
          <span
            key={milestone.id}
            className={`absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 text-[14px] leading-none ${milestone.status === "COMPLETED" ? "text-success" : milestone.risk.level === "overdue" ? "text-danger" : milestone.risk.level === "at_risk" ? "text-warning" : "text-primary"}`}
            style={{ left: `${pct(day(milestone.dueDate!))}%` }}
            title={`${milestone.title} · due ${formatDate(milestone.dueDate)} · ${MILESTONE_STATUS_LABELS[milestone.status]}${milestone.risk.reasons.length ? ` · ${milestone.risk.reasons.join("; ")}` : ""}`}
            aria-label={`Milestone ${milestone.title}`}
          >
            {milestone.isFinal ? <Star className="size-3.5 fill-current" /> : "◆"}
          </span>
        ))}
    </>
  );
}


"use client";

import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarDays,
  Download,
  ExternalLink,
  GitBranch,
  Globe,
  Pencil,
  Save,
  ServerCog,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProjectDocuments } from "@/features/documents/project-documents";
import { DeploymentPanel } from "@/features/delivery/deployment-panel";
import { MobilePanel } from "@/features/delivery/mobile-panel";
import { ProjectCredentials, ProjectHosting } from "@/features/infrastructure/project-infrastructure";
import { MilestonesPanel } from "@/features/work/milestones-panel";
import { PhasesPanel } from "@/features/work/phases-panel";
import { RoadmapView } from "@/features/work/roadmap-view";
import { TasksView } from "@/features/work/tasks-view";
import { useApi } from "@/hooks/use-api";

import { projectsApi, type Project, type Technology } from "./api";
import {
  EDITABLE_STATUSES,
  HEALTH_DESCRIPTIONS,
  HEALTH_DOTS,
  HEALTH_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  PROJECT_HEALTHS,
  STATUS_LABELS,
  TYPE_LABELS,
  type EditableStatus,
  type Priority,
  type ProjectHealth,
} from "./constants";
import { PageState } from "./page-state";
import { formatDate, formatTimestamp, isOverdue, StatusBadge } from "./project-badges";
import { cleanTechnologies, TechnologyEditor } from "./technology-editor";

/** The project workspace tabs from PRD §3.2. */
const TABS: { id: string; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "requirements", label: "Requirements" },
  { id: "architecture", label: "Architecture" },
  { id: "stack", label: "Technology stack" },
  { id: "documentation", label: "Documentation" },
  { id: "phases", label: "Phases" },
  { id: "roadmap", label: "Roadmap" },
  { id: "tasks", label: "Tasks" },
  { id: "milestones", label: "Milestones" },
  { id: "hosting", label: "Hosting" },
  { id: "deployment", label: "Build & deployment" },
  { id: "mobile", label: "Mobile" },
  { id: "credentials", label: "Credentials" },
  { id: "activity", label: "Activity" },
  { id: "settings", label: "Settings" },
];

export function ProjectWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = TABS.some((item) => item.id === searchParams.get("tab")) ? searchParams.get("tab")! : "overview";
  const { data: project, error, loading, setData, reload } = useApi(`project:${id}`, () => projectsApi.get(id));
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<"archive" | "restore" | null>(null);

  if (!project) return <PageState loading={loading} error={error} />;
  const archived = Boolean(project.archivedAt);

  const selectTab = (next: string) => router.replace(next === "overview" ? pathname : `${pathname}?tab=${next}`, { scroll: false });

  const patch = async (change: { status?: EditableStatus; health?: ProjectHealth; priority?: Priority }, message: string) => {
    setSaving(true);
    try {
      setData(await projectsApi.update(id, change));
      toast.success(message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the change.");
    } finally {
      setSaving(false);
    }
  };

  const runArchiveAction = async () => {
    const action = confirm;
    setConfirm(null);
    if (!action) return;
    setSaving(true);
    try {
      const updated = action === "archive" ? await projectsApi.archive(id) : await projectsApi.restore(id);
      setData(updated);
      toast.success(action === "archive" ? `${updated.projectCode} archived` : `${updated.projectCode} restored to ${STATUS_LABELS[updated.status]}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not complete the action.");
      void reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <Link href="/projects" className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />All projects
      </Link>

      {archived && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-foreground">
          <span>Archived on {formatTimestamp(project.archivedAt)}. It is read-only until restored.</span>
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" disabled={saving} onClick={() => setConfirm("restore")}>
            <ArchiveRestore className="size-3.5" />Restore
          </Button>
        </div>
      )}

      <header className="mb-5 rounded-xl border border-border/80 bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[10px] font-bold tracking-wide text-primary">{project.projectCode}</span>
              <span className="text-[11px] text-muted-foreground">{TYPE_LABELS[project.projectType]}{project.clientName ? ` · ${project.clientName}` : ""}</span>
            </div>
            <h1 className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-foreground">{project.name}</h1>
            {project.description && <p className="mt-1 max-w-3xl text-[12px] leading-5 text-muted-foreground">{project.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {!archived && (
              <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 text-[11px]">
                <Link href={`/projects/${id}/edit`}><Pencil className="size-3.5" />Edit</Link>
              </Button>
            )}
            <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 text-[11px]">
              <a href={projectsApi.exportUrl(id)} download><Download className="size-3.5" />Export</a>
            </Button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 border-t border-border/70 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <QuickControl label="Status">
            {archived ? (
              <StatusBadge status="ARCHIVED" />
            ) : (
              <Select value={project.status} disabled={saving} onValueChange={(value) => void patch({ status: value as EditableStatus }, `Status set to ${STATUS_LABELS[value as EditableStatus]}`)}>
                <SelectTrigger aria-label="Status" className="h-9 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>{EDITABLE_STATUSES.map((status) => <SelectItem key={status} value={status}>{STATUS_LABELS[status]}</SelectItem>)}</SelectContent>
              </Select>
            )}
          </QuickControl>
          <QuickControl label="Health">
            <Select value={project.health} disabled={saving || archived} onValueChange={(value) => void patch({ health: value as ProjectHealth }, `Health set to ${HEALTH_LABELS[value as ProjectHealth].toLowerCase()}`)}>
              <SelectTrigger aria-label="Health" className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PROJECT_HEALTHS.map((health) => (
                  <SelectItem key={health} value={health}>
                    <span className="inline-flex items-center gap-2"><span className={`size-2 rounded-full ${HEALTH_DOTS[health]}`} />{HEALTH_LABELS[health]}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </QuickControl>
          <QuickControl label="Priority">
            <Select value={project.priority} disabled={saving || archived} onValueChange={(value) => void patch({ priority: value as Priority }, `Priority set to ${PRIORITY_LABELS[value as Priority]}`)}>
              <SelectTrigger aria-label="Priority" className="h-9 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>{PRIORITIES.map((priority) => <SelectItem key={priority} value={priority}>{PRIORITY_LABELS[priority]}</SelectItem>)}</SelectContent>
            </Select>
          </QuickControl>
          <QuickControl label="Target date">
            <p className={`flex h-9 items-center gap-2 text-xs ${isOverdue(project) ? "font-medium text-danger" : "text-foreground"}`}>
              <CalendarDays className="size-3.5 text-muted-foreground" />
              {formatDate(project.targetDate)}
              {isOverdue(project) && <span className="rounded-full bg-danger/10 px-1.5 py-0.5 text-[9px]">Overdue</span>}
            </p>
          </QuickControl>
        </div>
      </header>

      <div className="mb-5 overflow-x-auto border-b border-border" role="tablist" aria-label="Project sections">
        <div className="flex min-w-max gap-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => selectTab(item.id)}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[12px] font-medium transition-colors ${tab === item.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel">
        {tab === "overview" && <OverviewTab project={project} onShowStack={() => selectTab("stack")} />}
        {tab === "stack" && <StackTab project={project} onSaved={setData} />}
        {tab === "requirements" && (
          <ProjectDocuments
            project={project}
            categories={["FUNCTIONAL_REQUIREMENTS", "BUSINESS_REQUIREMENTS"]}
            title="Requirements"
            description="Business and functional requirement documents for this project."
          />
        )}
        {tab === "architecture" && (
          <ProjectDocuments
            project={project}
            categories={["TECHNICAL_ARCHITECTURE", "DATABASE_DESIGN", "API_DOCUMENTATION"]}
            title="Architecture"
            description="Technical architecture, database design and API documentation."
          />
        )}
        {tab === "phases" && <PhasesPanel projectId={project.id} readOnly={archived} />}
        {tab === "roadmap" && <RoadmapView projectId={project.id} />}
        {tab === "tasks" && <TasksView projectId={project.id} readOnly={archived} />}
        {tab === "milestones" && <MilestonesPanel projectId={project.id} readOnly={archived} />}
        {tab === "hosting" && <ProjectHosting projectId={project.id} readOnly={archived} />}
        {tab === "credentials" && <ProjectCredentials projectId={project.id} />}
        {tab === "deployment" && <DeploymentPanel projectId={project.id} readOnly={archived} />}
        {tab === "mobile" && <MobilePanel projectId={project.id} readOnly={archived} />}
        {tab === "documentation" && (
          <ProjectDocuments
            project={project}
            full
            title="Documentation"
            description="The README and every technical document for this project."
          />
        )}
        {tab === "activity" && <ActivityTab projectId={project.id} version={project.updatedAt} />}
        {tab === "settings" && <SettingsTab project={project} busy={saving} onArchive={() => setConfirm("archive")} onRestore={() => setConfirm("restore")} />}
      </div>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "archive" ? `Archive ${project.name}?` : `Restore ${project.name}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "archive"
                ? "The project leaves the active list and becomes read-only. Nothing is deleted, and shared hosting, subscriptions and credentials used by other projects are not touched. You can restore it at any time."
                : `The project returns to the active list with its previous status (${STATUS_LABELS[project.statusBeforeArchive ?? "PLANNING"]}).`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void runArchiveAction()}>{confirm === "archive" ? "Archive project" : "Restore project"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function QuickControl({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border/80 bg-card p-5 shadow-xs">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[13px] font-semibold text-foreground">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-xs text-foreground">{children}</dd>
    </div>
  );
}

function ExternalUrl({ href, icon }: { href: string | null; icon: ReactNode }) {
  if (!href) return <span className="text-muted-foreground">Not set</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 text-primary hover:underline">
      {icon}
      <span className="truncate">{href.replace(/^https?:\/\//, "")}</span>
      <ExternalLink className="size-3 shrink-0" />
    </a>
  );
}

function OverviewTab({ project, onShowStack }: { project: Project; onShowStack: () => void }) {
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
      <div className="space-y-5">
        <Panel title="Business objective">
          <p className="whitespace-pre-wrap text-xs leading-6 text-foreground">{project.businessObjective || <span className="text-muted-foreground">Not recorded yet.</span>}</p>
        </Panel>
        <Panel title="Details">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Detail label="Project owner">{project.projectOwner || "—"}</Detail>
            <Detail label="Client">{project.clientName || "—"}</Detail>
            <Detail label="Type">{TYPE_LABELS[project.projectType]}</Detail>
            <Detail label="Start date">{formatDate(project.startDate)}</Detail>
            <Detail label="Target date">{formatDate(project.targetDate)}</Detail>
            <Detail label="Completed">{formatTimestamp(project.completedAt, "d MMM yyyy")}</Detail>
            <Detail label="Health">
              <span className="inline-flex items-center gap-1.5"><span className={`size-2 rounded-full ${HEALTH_DOTS[project.health]}`} />{HEALTH_LABELS[project.health]}</span>
              {project.health !== "GREEN" && <span className="mt-0.5 block text-[10px] text-muted-foreground">{HEALTH_DESCRIPTIONS[project.health]}</span>}
            </Detail>
            <Detail label="Created">{formatTimestamp(project.createdAt)}{project.createdBy ? ` by ${project.createdBy.name}` : ""}</Detail>
            <Detail label="Last updated">{formatTimestamp(project.updatedAt)}</Detail>
          </dl>
        </Panel>
        <Panel title="Notes">
          <p className="whitespace-pre-wrap text-xs leading-6 text-foreground">{project.notes || <span className="text-muted-foreground">No notes.</span>}</p>
        </Panel>
      </div>
      <div className="space-y-5">
        <Panel title="Links">
          <dl className="space-y-3">
            <Detail label="Repository"><ExternalUrl href={project.repositoryUrl} icon={<GitBranch className="size-3.5 shrink-0" />} /></Detail>
            <Detail label="Production"><ExternalUrl href={project.productionUrl} icon={<Globe className="size-3.5 shrink-0" />} /></Detail>
            <Detail label="Staging"><ExternalUrl href={project.stagingUrl} icon={<ServerCog className="size-3.5 shrink-0" />} /></Detail>
          </dl>
        </Panel>
        <Panel title="Technology stack" action={<button onClick={onShowStack} className="text-[11px] font-medium text-primary hover:underline">Manage</button>}>
          {project.technologies.length ? (
            <ul className="space-y-1.5">
              {project.technologies.map((tech) => (
                <li key={`${tech.category}-${tech.technologyName}`} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-foreground">{tech.technologyName}{tech.version ? <span className="text-muted-foreground"> {tech.version}</span> : null}</span>
                  <span className="text-[10px] text-muted-foreground">{tech.category}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">No technologies listed yet.</p>
          )}
        </Panel>
        <Panel title="Tags">
          {project.tags.length ? (
            <div className="flex flex-wrap gap-1.5">{project.tags.map((tag) => <Link key={tag} href={`/projects?search=${encodeURIComponent(tag)}`} className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-primary/10 hover:text-primary">#{tag}</Link>)}</div>
          ) : (
            <p className="text-xs text-muted-foreground">No tags.</p>
          )}
        </Panel>
        <Panel title="Work items">
          <dl className="grid grid-cols-3 gap-3 text-center">
            <Detail label="Tasks">{project._count.tasks}</Detail>
            <Detail label="Milestones">{project._count.milestones}</Detail>
            <Detail label="Documents">{project._count.documents}</Detail>
          </dl>
        </Panel>
      </div>
    </div>
  );
}

function StackTab({ project, onSaved }: { project: Project; onSaved: (project: Project) => void }) {
  const [rows, setRows] = useState<Technology[]>(project.technologies);
  const [saving, setSaving] = useState(false);
  useEffect(() => setRows(project.technologies), [project.technologies]);

  const dirty = JSON.stringify(cleanTechnologies(rows)) !== JSON.stringify(cleanTechnologies(project.technologies));
  const archived = Boolean(project.archivedAt);

  const save = async () => {
    setSaving(true);
    try {
      onSaved(await projectsApi.setTechnologies(project.id, cleanTechnologies(rows)));
      toast.success("Technology stack saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the technology stack.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel
      title="Technology stack"
      action={
        !archived && (
          <Button size="sm" className="h-8 gap-1.5 text-[11px]" disabled={!dirty || saving} onClick={() => void save()}>
            <Save className="size-3.5" />{saving ? "Saving…" : "Save stack"}
          </Button>
        )
      }
    >
      <p className="mb-4 text-[11px] text-muted-foreground">List each framework, service and tool with its category and version. Blank rows are ignored.</p>
      <TechnologyEditor value={rows} onChange={setRows} disabled={archived || saving} />
    </Panel>
  );
}

function ActivityTab({ projectId, version }: { projectId: string; version: string }) {
  const { data, error } = useApi(`activity:${projectId}:${version}`, () => projectsApi.activity(projectId, 100));
  return (
    <Panel title="Activity history">
      {error ? (
        <p className="text-xs text-danger">Could not load activity: {error.message}</p>
      ) : !data ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : data.length === 0 ? (
        <p className="text-xs text-muted-foreground">No activity recorded yet.</p>
      ) : (
        <ol className="relative space-y-4 border-l border-border pl-5">
          {data.map((entry) => (
            <li key={entry.id} className="relative">
              <span className="absolute -left-[23px] top-1 size-2.5 rounded-full border-2 border-card bg-primary" />
              <p className="text-xs text-foreground">{entry.description ?? entry.action}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">{formatTimestamp(entry.createdAt)}{entry.user ? ` · ${entry.user.name}` : ""}</p>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function SettingsTab({ project, busy, onArchive, onRestore }: { project: Project; busy: boolean; onArchive: () => void; onRestore: () => void }) {
  const archived = Boolean(project.archivedAt);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Export">
        <p className="mb-4 text-xs leading-5 text-muted-foreground">Download everything the hub holds about this project as a JSON file: profile, technology stack, phases, milestones, tasks and documents.</p>
        <Button asChild variant="outline" size="sm" className="h-8 gap-1.5 text-[11px]">
          <a href={projectsApi.exportUrl(project.id)} download><Download className="size-3.5" />Export project (JSON)</a>
        </Button>
      </Panel>
      <Panel title={archived ? "Restore project" : "Archive project"}>
        <p className="mb-4 text-xs leading-5 text-muted-foreground">
          {archived
            ? `Return this project to the active list. It goes back to ${STATUS_LABELS[project.statusBeforeArchive ?? "PLANNING"]}.`
            : "Move this project out of the active list and make it read-only. Nothing is deleted, and shared hosting, subscriptions and credentials are left untouched."}
        </p>
        {archived ? (
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" disabled={busy} onClick={onRestore}><ArchiveRestore className="size-3.5" />Restore project</Button>
        ) : (
          <Button size="sm" variant="outline" className="h-8 gap-1.5 border-danger/40 text-[11px] text-danger hover:bg-danger/10 hover:text-danger" disabled={busy} onClick={onArchive}><Archive className="size-3.5" />Archive project</Button>
        )}
      </Panel>
    </div>
  );
}

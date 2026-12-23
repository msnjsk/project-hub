"use client";

import { ChevronLeft, ChevronRight, Download, FolderPlus, LayoutGrid, List, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/hooks/use-api";

import { projectsApi, type Project, type ProjectListParams } from "./api";
import {
  HEALTH_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  PROJECT_HEALTHS,
  PROJECT_STATUSES,
  PROJECT_TYPES,
  STATUS_LABELS,
  TYPE_LABELS,
  type Priority,
  type ProjectHealth,
  type ProjectStatus,
  type ProjectType,
} from "./constants";
import { formatDate, formatTimestamp, HealthBadge, isOverdue, PriorityBadge, StatusBadge } from "./project-badges";

const PAGE_SIZE = 20;
const ALL = "all";
const SORTS = { updated: "Recently updated", name: "Name", code: "Code", target: "Target date", created: "Newest" } as const;
type Sort = keyof typeof SORTS;
type Scope = "active" | "archived" | "all";

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

export function ProjectList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // The URL is the source of truth, so filtered views can be bookmarked and shared.
  const params = useMemo(() => {
    const scope = pick<Scope>(searchParams.get("archived"), ["active", "archived", "all"]) ?? "active";
    return {
      search: searchParams.get("search") ?? "",
      status: pick<ProjectStatus>(searchParams.get("status"), PROJECT_STATUSES),
      health: pick<ProjectHealth>(searchParams.get("health"), PROJECT_HEALTHS),
      type: pick<ProjectType>(searchParams.get("type"), PROJECT_TYPES),
      priority: pick<Priority>(searchParams.get("priority"), PRIORITIES),
      archived: scope,
      sort: pick<Sort>(searchParams.get("sort"), Object.keys(SORTS) as Sort[]) ?? "updated",
      page: Math.max(1, Number(searchParams.get("page")) || 1),
      view: searchParams.get("view") === "grid" ? "grid" : "list",
    } as const;
  }, [searchParams]);

  // Builds from the live URL rather than the last render's copy, so a change made
  // right after another (or a debounced search firing late) never undoes it.
  const setParams = (patch: Record<string, string | number | undefined>, resetPage = true) => {
    const current = new URLSearchParams(window.location.search);
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined || value === "" || value === ALL) next.delete(key);
      else next.set(key, String(value));
    }
    if (resetPage) next.delete("page");
    const query = next.toString();
    if (query === current.toString()) return;
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  // Debounce typing into the search box before it reaches the URL and the API.
  const [searchText, setSearchText] = useState(params.search);
  useEffect(() => setSearchText(params.search), [params.search]);
  useEffect(() => {
    if (searchText === params.search) return;
    const timer = setTimeout(() => setParams({ search: searchText.trim() || undefined }), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  const query: ProjectListParams = {
    search: params.search || undefined,
    status: params.status ? [params.status] : undefined,
    health: params.health ? [params.health] : undefined,
    type: params.type ? [params.type] : undefined,
    priority: params.priority ? [params.priority] : undefined,
    archived: params.archived,
    sort: params.sort,
    page: params.page,
    pageSize: PAGE_SIZE,
  };
  const { data, error, loading } = useApi(JSON.stringify(query), () => projectsApi.list(query));
  const { data: summary } = useApi("summary", projectsApi.summary);

  const filtersActive = Boolean(params.search || params.status || params.health || params.type || params.priority || params.archived !== "active");
  const first = data ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(data.page * data.pageSize, data.total) : 0;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-foreground">Projects</h1>
          <p className="mt-1 text-[12px] text-muted-foreground">Every project, its status and its health in one place.</p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" className="h-9 gap-1.5 text-[11px]">
            <Link href="/projects/import"><Download className="size-3.5" />Import projects</Link>
          </Button>
          <Button asChild size="sm" className="h-9 gap-1.5 text-[11px]">
            <Link href="/projects/new"><FolderPlus className="size-3.5" />New project</Link>
          </Button>
        </div>
      </div>

      {summary && (
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <SummaryCard label="Active projects" value={summary.total} active={!params.health && params.archived === "active"} onClick={() => setParams({ health: undefined, archived: undefined })} />
          <SummaryCard label="On track" value={summary.byHealth.GREEN ?? 0} tone="text-success" active={params.health === "GREEN"} onClick={() => setParams({ health: "GREEN", archived: undefined })} />
          <SummaryCard label="At risk" value={summary.byHealth.AMBER ?? 0} tone="text-warning" active={params.health === "AMBER"} onClick={() => setParams({ health: "AMBER", archived: undefined })} />
          <SummaryCard label="Blocked" value={summary.byHealth.RED ?? 0} tone="text-danger" active={params.health === "RED"} onClick={() => setParams({ health: "RED", archived: undefined })} />
          <SummaryCard label="Archived" value={summary.archived} active={params.archived === "archived"} onClick={() => setParams({ archived: "archived", health: undefined })} />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-card p-3 shadow-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search projects" placeholder="Search name, code, client, tag or technology" value={searchText} onChange={(event) => setSearchText(event.target.value)} className="h-9 pl-8 text-xs" />
        </div>
        <FilterSelect label="Status" value={params.status} onChange={(value) => setParams({ status: value })} options={PROJECT_STATUSES.filter((status) => status !== "ARCHIVED").map((status) => [status, STATUS_LABELS[status]])} />
        <FilterSelect label="Health" value={params.health} onChange={(value) => setParams({ health: value })} options={PROJECT_HEALTHS.map((health) => [health, HEALTH_LABELS[health]])} />
        <FilterSelect label="Type" value={params.type} onChange={(value) => setParams({ type: value })} options={PROJECT_TYPES.map((type) => [type, TYPE_LABELS[type]])} />
        <FilterSelect label="Priority" value={params.priority} onChange={(value) => setParams({ priority: value })} options={PRIORITIES.map((priority) => [priority, PRIORITY_LABELS[priority]])} />
        <Select value={params.archived} onValueChange={(value) => setParams({ archived: value === "active" ? undefined : value })}>
          <SelectTrigger aria-label="Archived projects" className="h-9 w-[130px] text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active only</SelectItem>
            <SelectItem value="archived">Archived only</SelectItem>
            <SelectItem value="all">Active + archived</SelectItem>
          </SelectContent>
        </Select>
        <Select value={params.sort} onValueChange={(value) => setParams({ sort: value === "updated" ? undefined : value })}>
          <SelectTrigger aria-label="Sort by" className="h-9 w-[150px] text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(Object.entries(SORTS) as [Sort, string][]).map(([value, label]) => <SelectItem key={value} value={value}>Sort: {label}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="ml-auto flex items-center gap-1">
          {filtersActive && (
            <Button variant="ghost" size="sm" className="h-9 gap-1 text-[11px] text-muted-foreground" onClick={() => { setSearchText(""); router.replace(params.view === "grid" ? `${pathname}?view=grid` : pathname); }}>
              <X className="size-3.5" />Clear
            </Button>
          )}
          <div className="flex rounded-lg border border-border p-0.5" role="group" aria-label="View">
            <Button variant={params.view === "list" ? "secondary" : "ghost"} size="icon" className="size-8" aria-label="List view" aria-pressed={params.view === "list"} onClick={() => setParams({ view: undefined }, false)}><List className="size-3.5" /></Button>
            <Button variant={params.view === "grid" ? "secondary" : "ghost"} size="icon" className="size-8" aria-label="Grid view" aria-pressed={params.view === "grid"} onClick={() => setParams({ view: "grid" }, false)}><LayoutGrid className="size-3.5" /></Button>
          </div>
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-5 text-sm text-danger">Could not load projects: {error.message}</p>
      ) : !data ? (
        <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}</div>
      ) : data.items.length === 0 ? (
        <EmptyState filtered={filtersActive} />
      ) : (
        <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
          {params.view === "grid" ? <ProjectGrid projects={data.items} /> : <ProjectTable projects={data.items} />}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[11px] text-muted-foreground">
            <span>Showing {first}–{last} of {data.total}</span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" className="h-8 gap-1 text-[11px]" disabled={data.page <= 1} onClick={() => setParams({ page: data.page - 1 }, false)}><ChevronLeft className="size-3.5" />Previous</Button>
              <span className="px-2">Page {data.page} of {pages}</span>
              <Button variant="outline" size="sm" className="h-8 gap-1 text-[11px]" disabled={data.page >= pages} onClick={() => setParams({ page: data.page + 1 }, false)}>Next<ChevronRight className="size-3.5" /></Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ label, value, tone = "text-foreground", active, onClick }: { label: string; value: number; tone?: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={active} className={`rounded-xl border bg-card p-4 text-left shadow-xs transition-colors hover:border-primary/40 ${active ? "border-primary/60 ring-1 ring-primary/20" : "border-border/80"}`}>
      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
      <p className={`mt-1.5 text-2xl font-semibold tracking-tight ${tone}`}>{value}</p>
    </button>
  );
}

function FilterSelect({ label, value, options, onChange }: { label: string; value: string | undefined; options: [string, string][]; onChange: (value: string | undefined) => void }) {
  return (
    <Select value={value ?? ALL} onValueChange={(next) => onChange(next === ALL ? undefined : next)}>
      <SelectTrigger aria-label={`Filter by ${label.toLowerCase()}`} className={`h-9 w-[140px] text-xs ${value ? "border-primary/50 text-foreground" : ""}`}><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{label}: all</SelectItem>
        {options.map(([optionValue, optionLabel]) => <SelectItem key={optionValue} value={optionValue}>{optionLabel}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function TechList({ project, max = 3 }: { project: Project; max?: number }) {
  const shown = project.technologies.slice(0, max);
  const rest = project.technologies.length - shown.length;
  if (!shown.length) return <span className="text-muted-foreground/70">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((tech) => <span key={`${tech.category}-${tech.technologyName}`} className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{tech.technologyName}</span>)}
      {rest > 0 && <span className="px-1 text-[10px] text-muted-foreground">+{rest}</span>}
    </span>
  );
}

function TargetDate({ project }: { project: Project }) {
  const overdue = isOverdue(project);
  return <span className={overdue ? "font-medium text-danger" : ""} title={overdue ? "Past the target date" : undefined}>{formatDate(project.targetDate)}{overdue ? " · overdue" : ""}</span>;
}

function ProjectTable({ projects }: { projects: Project[] }) {
  const router = useRouter();
  return (
    <div className="overflow-x-auto rounded-xl border border-border/80 bg-card shadow-xs">
      <table className="w-full min-w-[900px] text-left text-xs">
        <thead className="border-b border-border/80 bg-muted/30 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          <tr>
            <th className="px-4 py-3">Project</th>
            <th className="px-3 py-3">Type</th>
            <th className="px-3 py-3">Status</th>
            <th className="px-3 py-3">Health</th>
            <th className="px-3 py-3">Priority</th>
            <th className="px-3 py-3">Target</th>
            <th className="px-3 py-3">Stack</th>
            <th className="px-4 py-3 text-right">Updated</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {projects.map((project) => (
            <tr key={project.id} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => router.push(`/projects/${project.id}`)}>
              <td className="px-4 py-3">
                <Link href={`/projects/${project.id}`} className="block font-medium text-foreground hover:text-primary" onClick={(event) => event.stopPropagation()}>{project.name}</Link>
                <span className="text-[10px] text-muted-foreground">{project.projectCode}{project.clientName ? ` · ${project.clientName}` : ""}</span>
              </td>
              <td className="px-3 py-3 text-muted-foreground">{TYPE_LABELS[project.projectType]}</td>
              <td className="px-3 py-3"><StatusBadge status={project.status} /></td>
              <td className="px-3 py-3"><HealthBadge health={project.health} /></td>
              <td className="px-3 py-3"><PriorityBadge priority={project.priority} /></td>
              <td className="px-3 py-3 text-muted-foreground"><TargetDate project={project} /></td>
              <td className="px-3 py-3"><TechList project={project} /></td>
              <td className="px-4 py-3 text-right text-muted-foreground">{formatTimestamp(project.updatedAt, "d MMM")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProjectGrid({ projects }: { projects: Project[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {projects.map((project) => (
        <Link key={project.id} href={`/projects/${project.id}`} className="group flex flex-col rounded-xl border border-border/80 bg-card p-4 shadow-xs transition-colors hover:border-primary/40">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-foreground group-hover:text-primary">{project.name}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">{project.projectCode} · {TYPE_LABELS[project.projectType]}</p>
            </div>
            <HealthBadge health={project.health} />
          </div>
          {project.description && <p className="mt-3 line-clamp-2 text-[11px] leading-5 text-muted-foreground">{project.description}</p>}
          <div className="mt-3 flex flex-wrap gap-1.5"><StatusBadge status={project.status} /><PriorityBadge priority={project.priority} /></div>
          <div className="mt-auto pt-4 text-[10px]"><TechList project={project} max={4} /></div>
          <div className="mt-3 flex items-center justify-between border-t border-border/70 pt-3 text-[10px] text-muted-foreground">
            <span>Target <TargetDate project={project} /></span>
            <span>Updated {formatTimestamp(project.updatedAt, "d MMM")}</span>
          </div>
        </Link>
      ))}
    </div>
  );
}

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
      <p className="text-sm font-semibold text-foreground">{filtered ? "No projects match these filters" : "No projects yet"}</p>
      <p className="mt-1 text-xs text-muted-foreground">{filtered ? "Try a different search or clear the filters." : "Create the first project to start tracking its status, health and stack."}</p>
      {!filtered && (
        <Button asChild size="sm" className="mt-4 gap-1.5 text-[11px]"><Link href="/projects/new"><FolderPlus className="size-3.5" />New project</Link></Button>
      )}
    </div>
  );
}

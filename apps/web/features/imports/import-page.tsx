"use client";

import { AlertTriangle, ArrowLeft, CheckCircle2, ExternalLink, FileJson, FileText, FolderOpen, GitBranch, Loader2, Lock, Search, XCircle } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useApi } from "@/hooks/use-api";

import { EDITABLE_STATUSES, PROJECT_TYPES, STATUS_LABELS, TYPE_LABELS, type EditableStatus, type ProjectType } from "../projects/constants";
import { importsApi, type Candidate, type GithubRepo, type ImportItem, type ImportResult, type ImportSource, type ProjectFilePreview, type ProjectFileResult } from "./api";
import { canPickDirectory, dirFromFileList, MAX_DEPTH, MAX_PROJECTS, pickDirectory, scanFolder, type ScanProgress } from "./folder-scan";

type Row = {
  candidate: Candidate;
  selected: boolean;
  name: string;
  code: string;
  projectType: ProjectType;
  status: EditableStatus;
  includeReadme: boolean;
  result?: ImportResult;
};

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,29}$/;

function toRows(candidates: Candidate[]): Row[] {
  return candidates.map((candidate) => ({
    candidate,
    selected: !candidate.error && !candidate.duplicate,
    name: candidate.name,
    code: candidate.suggestedCode,
    projectType: candidate.projectType,
    status: "DRAFT",
    includeReadme: Boolean(candidate.readme),
  }));
}

function rowProblem(row: Row, rows: Row[]): string | null {
  if (!row.name.trim()) return "Enter a name.";
  if (!CODE_PATTERN.test(row.code)) return "Use 2–30 letters, digits or hyphens for the code.";
  if (rows.some((other) => other !== row && other.selected && !other.result?.ok && other.code === row.code)) return "Another selected project uses this code.";
  return null;
}

export function ImportProjectsPage() {
  const [tab, setTab] = useState<ImportSource | "file">("local");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [rowsSource, setRowsSource] = useState<ImportSource>("local");

  const showCandidates = (source: ImportSource, candidates: Candidate[]) => {
    setRowsSource(source);
    setRows(toRows(candidates));
    if (!candidates.length) toast.info("No projects were found to import.");
  };

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <Link href="/projects" className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          All projects
        </Link>
        <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-foreground">Import existing projects</h1>
        <p className="mt-1 text-[12px] text-muted-foreground">
          Bring in projects from a folder on this computer, from GitHub, or from a file made with a project&apos;s Export button. The hub reads each project&apos;s name, technology stack, repository link and README; you review everything before it is saved.
        </p>
      </div>

      {rows ? (
        <ReviewStep source={rowsSource} rows={rows} setRows={setRows} onBack={() => setRows(null)} />
      ) : (
        <Tabs value={tab} onValueChange={(value) => setTab(value as ImportSource | "file")}>
          <TabsList className="mb-4">
            <TabsTrigger value="local" className="gap-1.5 text-xs"><FolderOpen className="size-3.5" />Local folder</TabsTrigger>
            <TabsTrigger value="github" className="gap-1.5 text-xs"><GitBranch className="size-3.5" />GitHub</TabsTrigger>
            <TabsTrigger value="file" className="gap-1.5 text-xs"><FileJson className="size-3.5" />Hub export file</TabsTrigger>
          </TabsList>
          <TabsContent value="local"><LocalSource onCandidates={(candidates) => showCandidates("local", candidates)} /></TabsContent>
          <TabsContent value="github"><GithubSource onCandidates={(candidates) => showCandidates("github", candidates)} /></TabsContent>
          <TabsContent value="file"><ExportFileSource /></TabsContent>
        </Tabs>
      )}
    </div>
  );
}

const panel = "rounded-xl border border-border/80 bg-card p-5";

function LocalSource({ onCandidates }: { onCandidates: (candidates: Candidate[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [busy, setBusy] = useState<"scanning" | "analysing" | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = async (dir: Awaited<ReturnType<typeof pickDirectory>>) => {
    if (!dir) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy("scanning");
    try {
      const scan = await scanFolder(dir, setProgress, controller.signal);
      if (controller.signal.aborted) return;
      if (scan.truncated) toast.warning(`Only the first ${MAX_PROJECTS} projects were read. Pick a smaller folder for the rest.`);
      if (!scan.projects.length) {
        toast.info(`No projects were found in "${dir.name}". The hub looks for package.json, pubspec.yaml, go.mod, a .git folder and similar, up to ${MAX_DEPTH} levels down.`);
        return;
      }
      setBusy("analysing");
      onCandidates(await importsApi.analyseLocal(scan.projects));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The folder could not be read.");
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };

  const choose = async () => {
    if (canPickDirectory()) {
      try {
        await run(await pickDirectory());
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "The folder could not be opened.");
      }
    } else inputRef.current?.click();
  };

  return (
    <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2 text-[12px] text-muted-foreground">
          <p className="text-sm font-medium text-foreground">Choose a project folder, or a folder that holds several projects</p>
          <p>
            Each sub-folder with a <code>package.json</code>, <code>pubspec.yaml</code>, <code>build.gradle</code>, <code>pom.xml</code>, <code>go.mod</code>, <code>Cargo.toml</code>,{" "}
            <code>pyproject.toml</code>, <code>composer.json</code>, <code>.git</code> folder or similar becomes one project (up to {MAX_DEPTH} levels down; <code>node_modules</code>, build output and hidden folders are skipped).
          </p>
          <p className="flex items-start gap-1.5"><Lock className="mt-0.5 size-3.5 shrink-0" />The folder is read in your browser. Only the metadata files above, the README and the git remote address (without any credentials) are sent to the hub. Source code and <code>.env</code> files are never opened.</p>
        </div>
        <div className="flex items-center gap-2">
          {busy === "scanning" && <Button variant="outline" size="sm" className="h-9 text-[11px]" onClick={() => abortRef.current?.abort()}>Stop</Button>}
          <Button size="sm" className="h-9 gap-1.5 text-[11px]" disabled={busy !== null} onClick={choose}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <FolderOpen className="size-3.5" />}
            Choose folder…
          </Button>
        </div>
      </div>
      {busy && (
        <p className="mt-4 text-[12px] text-muted-foreground" role="status">
          {busy === "scanning" && progress
            ? `Scanning… ${progress.foldersVisited} folder${progress.foldersVisited === 1 ? "" : "s"} checked, ${progress.projectsFound} project${progress.projectsFound === 1 ? "" : "s"} found. ${progress.current}`
            : busy === "analysing"
              ? "Working out each project's technology stack…"
              : "Scanning…"}
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        data-testid="folder-input"
        // Non-standard attributes for folder selection in browsers without showDirectoryPicker.
        {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
        multiple
        onChange={(event) => {
          const files = event.target.files;
          if (files?.length) void run(dirFromFileList(files));
          event.target.value = "";
        }}
      />
    </div>
  );
}

function GithubSource({ onCandidates }: { onCandidates: (candidates: Candidate[]) => void }) {
  const { data: status } = useApi("imports:status", importsApi.status);
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const [analysing, setAnalysing] = useState(false);
  const [list, setList] = useState<{ owner: string; repos: GithubRepo[] } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hideForks, setHideForks] = useState(true);
  const [hideArchived, setHideArchived] = useState(false);
  const [filter, setFilter] = useState("");

  const visible = useMemo(
    () =>
      (list?.repos ?? []).filter(
        (repo) =>
          (!hideForks || !repo.fork) &&
          (!hideArchived || !repo.archived) &&
          (!filter || `${repo.name} ${repo.description ?? ""} ${repo.topics.join(" ")}`.toLowerCase().includes(filter.toLowerCase())),
      ),
    [list, hideForks, hideArchived, filter],
  );

  const find = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!source.trim()) return;
    setLoading(true);
    try {
      const result = await importsApi.githubRepos(source.trim());
      setList(result);
      // A single repository is ready to analyse straight away.
      setSelected(new Set(result.repos.length === 1 ? [result.repos[0]!.fullName] : []));
      if (!result.repos.length) toast.info(`${result.owner} has no repositories the hub can see.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "GitHub could not be searched.");
    } finally {
      setLoading(false);
    }
  };

  const analyse = async () => {
    setAnalysing(true);
    try {
      onCandidates(await importsApi.analyseGithub([...selected]));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The repositories could not be read.");
    } finally {
      setAnalysing(false);
    }
  };

  const toggle = (name: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(name);
      else next.delete(name);
      return next;
    });
  const allVisibleSelected = visible.length > 0 && visible.every((repo) => selected.has(repo.fullName));

  return (
    <div className="space-y-4">
      <form onSubmit={find} className={panel}>
        <label htmlFor="github-source" className="text-sm font-medium text-foreground">GitHub user, organisation or repository</label>
        <p className="mt-1 text-[12px] text-muted-foreground">
          For example <code>octocat</code>, <code>my-company</code>, <code>octocat/hello-world</code> or a github.com link.{" "}
          {status?.github.tokenConfigured
            ? "The server has a GitHub token, so private repositories it can access are listed too."
            : "Only public repositories are listed. To include private ones (and raise GitHub's limit of 60 requests an hour), set GITHUB_TOKEN on the server."}
        </p>
        <div className="mt-3 flex gap-2">
          <Input id="github-source" value={source} onChange={(event) => setSource(event.target.value)} placeholder="octocat" className="h-9 max-w-md text-xs" autoComplete="off" />
          <Button type="submit" size="sm" className="h-9 gap-1.5 text-[11px]" disabled={loading || !source.trim()}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <Search className="size-3.5" />}
            Find repositories
          </Button>
        </div>
      </form>

      {list && list.repos.length > 0 && (
        <div className={panel}>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <p className="text-sm font-medium text-foreground">{list.repos.length} repositor{list.repos.length === 1 ? "y" : "ies"} · {list.owner}</p>
            <Input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter…" aria-label="Filter repositories" className="h-8 w-48 text-xs" />
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Checkbox checked={hideForks} onCheckedChange={(on) => setHideForks(on === true)} />Hide forks</label>
            <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Checkbox checked={hideArchived} onCheckedChange={(on) => setHideArchived(on === true)} />Hide archived</label>
            <div className="ml-auto flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground">{selected.size} selected</span>
              <Button size="sm" className="h-8 gap-1.5 text-[11px]" disabled={!selected.size || analysing} onClick={analyse}>
                {analysing && <Loader2 className="size-3.5 animate-spin" />}
                Review selected
              </Button>
            </div>
          </div>
          {analysing && <p className="mb-3 text-[12px] text-muted-foreground" role="status">Reading {selected.size} repositor{selected.size === 1 ? "y" : "ies"} from GitHub…</p>}
          <div className="max-h-[480px] overflow-y-auto rounded-lg border border-border/70">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-muted/60 text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-2">
                    <Checkbox
                      aria-label="Select all shown repositories"
                      checked={allVisibleSelected}
                      onCheckedChange={(on) =>
                        setSelected((current) => {
                          const next = new Set(current);
                          for (const repo of visible) {
                            if (on === true) next.add(repo.fullName);
                            else next.delete(repo.fullName);
                          }
                          return next;
                        })
                      }
                    />
                  </th>
                  <th className="px-3 py-2">Repository</th>
                  <th className="px-3 py-2">Language</th>
                  <th className="px-3 py-2">Last push</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((repo) => (
                  <tr key={repo.fullName} className="border-t border-border/60 align-top">
                    <td className="px-3 py-2"><Checkbox aria-label={`Select ${repo.fullName}`} checked={selected.has(repo.fullName)} onCheckedChange={(on) => toggle(repo.fullName, on === true)} /></td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">{repo.name}</span>
                        {repo.private && <Pill tone="bg-muted text-muted-foreground">Private</Pill>}
                        {repo.fork && <Pill tone="bg-muted text-muted-foreground">Fork</Pill>}
                        {repo.archived && <Pill tone="bg-warning/15 text-warning">Archived</Pill>}
                      </div>
                      {repo.description && <p className="mt-0.5 text-[11px] text-muted-foreground">{repo.description}</p>}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{repo.language ?? "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{repo.pushedAt ? new Date(repo.pushedAt).toLocaleDateString() : "—"}</td>
                  </tr>
                ))}
                {!visible.length && (
                  <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No repositories match the filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewStep({ source, rows, setRows, onBack }: { source: ImportSource; rows: Row[]; setRows: (rows: Row[]) => void; onBack: () => void }) {
  const [importing, setImporting] = useState(false);
  const [done, setDone] = useState(0);
  const pending = rows.filter((row) => row.selected && !row.result?.ok && !row.candidate.error);
  const problems = pending.map((row) => rowProblem(row, rows)).filter(Boolean);
  const imported = rows.filter((row) => row.result?.ok);

  const update = (index: number, patch: Partial<Row>) => setRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const runImport = async () => {
    setImporting(true);
    setDone(0);
    const items: ImportItem[] = pending.map((row) => ({
      key: row.candidate.key,
      projectCode: row.code,
      name: row.name.trim(),
      description: row.candidate.description,
      projectType: row.projectType,
      status: row.status,
      repositoryUrl: row.candidate.repositoryUrl,
      productionUrl: row.candidate.productionUrl,
      tags: row.candidate.tags,
      technologies: row.candidate.technologies,
      readme: row.includeReadme && row.candidate.readme ? { name: row.candidate.readme.name, content: row.candidate.readme.content } : null,
      origin: row.candidate.key,
    }));
    try {
      const results = await importsApi.importProjects(source, items, setDone);
      const byKey = new Map(results.map((result) => [result.key, result]));
      setRows(rows.map((row) => (byKey.has(row.candidate.key) ? { ...row, result: byKey.get(row.candidate.key) } : row)));
      const created = results.filter((result) => result.ok).length;
      const failed = results.length - created;
      if (created) toast.success(`${created} project${created === 1 ? "" : "s"} imported`);
      if (failed) toast.error(`${failed} project${failed === 1 ? "" : "s"} could not be imported. Fix them below and try again.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The import failed.");
    } finally {
      setImporting(false);
    }
  };

  const allSelectable = rows.filter((row) => !row.candidate.error && !row.result?.ok);
  const allSelected = allSelectable.length > 0 && allSelectable.every((row) => row.selected);

  return (
    <div className="space-y-4">
      <div className={`${panel} flex flex-wrap items-center gap-3`}>
        <Button variant="outline" size="sm" className="h-9 gap-1.5 text-[11px]" onClick={onBack} disabled={importing}><ArrowLeft className="size-3.5" />Back</Button>
        <p className="text-[12px] text-muted-foreground">
          {rows.length} project{rows.length === 1 ? "" : "s"} found{imported.length ? ` · ${imported.length} imported` : ""}. Check the names, codes and types, then import. Projects already in the hub are left unticked.
        </p>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Status for all</span>
          <ChoiceSelect
            ariaLabel="Status for all selected projects"
            value={null}
            none="—"
            options={EDITABLE_STATUSES}
            labels={STATUS_LABELS}
            className="h-9 w-36 text-xs"
            onChange={(status) => status && setRows(rows.map((row) => (row.result?.ok ? row : { ...row, status })))}
          />
          <Button size="sm" className="h-9 gap-1.5 text-[11px]" disabled={importing || !pending.length || problems.length > 0} onClick={runImport}>
            {importing && <Loader2 className="size-3.5 animate-spin" />}
            {importing ? `Importing… ${done}/${pending.length}` : `Import ${pending.length} project${pending.length === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border/80 bg-card">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead className="bg-muted/60 text-[10px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="w-10 px-3 py-2">
                <Checkbox aria-label="Select all projects" checked={allSelected} onCheckedChange={(on) => setRows(rows.map((row) => (row.candidate.error || row.result?.ok ? row : { ...row, selected: on === true })))} />
              </th>
              <th className="px-3 py-2">Project</th>
              <th className="w-32 px-3 py-2">Code</th>
              <th className="w-44 px-3 py-2">Type</th>
              <th className="w-36 px-3 py-2">Status</th>
              <th className="px-3 py-2">Detected</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const { candidate, result } = row;
              const locked = importing || result?.ok || Boolean(candidate.error);
              const problem = row.selected && !locked ? rowProblem(row, rows) : null;
              return (
                <tr key={candidate.key} className={`border-t border-border/60 align-top ${result?.ok ? "bg-success/5" : ""}`}>
                  <td className="px-3 py-3">
                    {result?.ok ? (
                      <CheckCircle2 className="size-4 text-success" aria-label="Imported" />
                    ) : (
                      <Checkbox aria-label={`Import ${row.name}`} checked={row.selected} disabled={locked} onCheckedChange={(on) => update(index, { selected: on === true })} />
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <Input aria-label={`Name for ${candidate.key}`} value={row.name} disabled={locked} onChange={(event) => update(index, { name: event.target.value })} className="h-8 text-xs" />
                    <p className="mt-1 truncate text-[10px] text-muted-foreground" title={candidate.key}>{candidate.key}</p>
                    {candidate.description && <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{candidate.description}</p>}
                    {candidate.error && <p className="mt-1 flex items-center gap-1 text-[11px] text-danger"><XCircle className="size-3.5" />{candidate.error}</p>}
                    {candidate.duplicate && !result?.ok && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-warning">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        Already in the hub{candidate.duplicate.archived ? " (archived)" : ""} as{" "}
                        <Link href={`/projects/${candidate.duplicate.projectId}`} className="font-medium underline">{candidate.duplicate.projectCode}</Link>
                        {candidate.duplicate.reason === "repository" ? " (same repository)" : " (same name)"}
                      </p>
                    )}
                    {problem && <p className="mt-1 text-[11px] text-danger">{problem}</p>}
                    {result && !result.ok && <p className="mt-1 text-[11px] text-danger">{result.error}</p>}
                    {result?.ok && (
                      <p className="mt-1 text-[11px] text-success">
                        Imported as <Link href={`/projects/${result.projectId}`} className="font-medium underline">{result.projectCode}</Link>
                      </p>
                    )}
                    {result?.ok && result.warnings.map((warning) => <p key={warning} className="mt-1 text-[11px] text-warning">{warning}</p>)}
                  </td>
                  <td className="px-3 py-3">
                    <Input aria-label={`Code for ${candidate.key}`} value={row.code} disabled={locked} onChange={(event) => update(index, { code: event.target.value.toUpperCase() })} className="h-8 font-mono text-xs" />
                  </td>
                  <td className="px-3 py-3">
                    <ChoiceSelect ariaLabel={`Type for ${candidate.key}`} value={row.projectType} options={PROJECT_TYPES} labels={TYPE_LABELS} disabled={locked} className="h-8 text-xs" onChange={(value) => value && update(index, { projectType: value })} />
                  </td>
                  <td className="px-3 py-3">
                    <ChoiceSelect ariaLabel={`Status for ${candidate.key}`} value={row.status} options={EDITABLE_STATUSES} labels={STATUS_LABELS} disabled={locked} className="h-8 text-xs" onChange={(value) => value && update(index, { status: value })} />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {candidate.technologies.slice(0, 8).map((tech) => (
                        <Pill key={`${tech.category}-${tech.technologyName}`} tone="bg-muted text-foreground/80">
                          {tech.technologyName}{tech.version ? ` ${tech.version}` : ""}
                        </Pill>
                      ))}
                      {candidate.technologies.length > 8 && <Pill tone="bg-muted text-muted-foreground">+{candidate.technologies.length - 8}</Pill>}
                    </div>
                    {candidate.repositoryUrl && (
                      <a href={candidate.repositoryUrl} target="_blank" rel="noreferrer noopener" className="mt-1.5 flex items-center gap-1 truncate text-[11px] text-primary hover:underline">
                        <ExternalLink className="size-3 shrink-0" />{candidate.repositoryUrl.replace(/^https?:\/\//, "")}
                      </a>
                    )}
                    {candidate.readme && (
                      <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Checkbox checked={row.includeReadme} disabled={locked} onCheckedChange={(on) => update(index, { includeReadme: on === true })} />
                        <FileText className="size-3" />Import {candidate.readme.name} as the README document
                      </label>
                    )}
                    {candidate.warnings.map((warning) => <p key={warning} className="mt-1 text-[11px] text-muted-foreground">{warning}</p>)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">READMEs that look like they contain passwords, keys or tokens are not imported; the project is still created and the result says which lines to fix.</p>
    </div>
  );
}

/** Largest file the API accepts in one request (its JSON body limit is 2 MB). */
const MAX_EXPORT_FILE = 1_900_000;

function ExportFileSource() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"reading" | "importing" | null>(null);
  const [loaded, setLoaded] = useState<{ fileName: string; file: unknown; preview: ProjectFilePreview } | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProjectFileResult | null>(null);

  const read = async (picked: File) => {
    setError(null);
    setResult(null);
    setLoaded(null);
    if (picked.size > MAX_EXPORT_FILE) {
      setError(`"${picked.name}" is ${(picked.size / 1_000_000).toFixed(1)} MB; the import accepts files up to 1.9 MB.`);
      return;
    }
    setBusy("reading");
    try {
      let file: unknown;
      try {
        file = JSON.parse(await picked.text());
      } catch {
        throw new Error(`"${picked.name}" is not a JSON file.`);
      }
      const preview = await importsApi.previewFile(file);
      setLoaded({ fileName: picked.name, file, preview });
      setCode(preview.suggestedCode);
      setName(preview.name);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The file could not be read.");
    } finally {
      setBusy(null);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!loaded) return;
    setError(null);
    setBusy("importing");
    try {
      const created = await importsApi.importFile(loaded.file, code, name.trim());
      setResult(created);
      toast.success(`Imported ${created.projectCode} · ${created.name}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The project could not be imported.");
    } finally {
      setBusy(null);
    }
  };

  const codeProblem = code && !CODE_PATTERN.test(code) ? "Use 2–30 letters, digits or hyphens." : null;
  const preview = loaded?.preview;
  const counts = preview
    ? [
        ["technologies", preview.counts.technologies],
        ["phases", preview.counts.phases],
        ["milestones", preview.counts.milestones],
        ["tasks", preview.counts.tasks],
        ["documents", preview.counts.documents],
      ]
    : [];

  return (
    <div className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-2 text-[12px] text-muted-foreground">
          <p className="text-sm font-medium text-foreground">Choose a project export file (.json)</p>
          <p>
            Make one from a project&apos;s <strong>Export</strong> button, on this hub or another. Importing creates a new project with its technology stack, phases, milestones, tasks and Markdown documents. Existing projects are never changed.
          </p>
          <p className="flex items-start gap-1.5"><Lock className="mt-0.5 size-3.5 shrink-0" />Documents that look like they hold secrets are left out. PDF files are not in the export, so upload them again afterwards.</p>
        </div>
        <Button size="sm" className="h-9 gap-1.5 text-[11px]" disabled={busy !== null} onClick={() => inputRef.current?.click()}>
          {busy === "reading" ? <Loader2 className="size-3.5 animate-spin" /> : <FileJson className="size-3.5" />}
          {loaded ? "Choose another file…" : "Choose file…"}
        </Button>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        data-testid="export-file-input"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          if (picked) void read(picked);
          event.target.value = "";
        }}
      />

      {error && (
        <p className="mt-4 flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[12px] text-destructive" role="alert">
          <XCircle className="mt-0.5 size-3.5 shrink-0" />
          {error}
        </p>
      )}

      {preview && loaded && !result && (
        <form onSubmit={submit} className="mt-5 space-y-4 border-t border-border/70 pt-5">
          <div className="text-[12px] text-muted-foreground">
            <p className="text-[13px] font-medium text-foreground">
              {preview.projectCode} · {preview.name}
            </p>
            <p className="mt-0.5">
              {loaded.fileName}
              {preview.exportedAt ? ` · exported ${new Date(preview.exportedAt).toLocaleString()}` : ""} · {TYPE_LABELS[preview.projectType]} · {STATUS_LABELS[preview.status]}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {counts.map(([label, count]) => (
                <Pill key={label as string} tone="bg-muted text-muted-foreground">{count} {label}</Pill>
              ))}
            </div>
          </div>

          {preview.duplicate && (
            <p className="flex items-start gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[12px] text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>
                This looks like{" "}
                <Link href={`/projects/${preview.duplicate.projectId}`} className="font-medium underline">
                  {preview.duplicate.projectCode} · {preview.duplicate.name}
                </Link>
                {preview.duplicate.archived ? " (archived)" : ""}, which is already in the hub. Importing adds a second, separate project.
              </span>
            </p>
          )}
          {preview.warnings.length > 0 && (
            <ul className="space-y-1 text-[12px] text-muted-foreground">
              {preview.warnings.map((warning) => (
                <li key={warning} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />{warning}</li>
              ))}
            </ul>
          )}

          <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
            <label className="space-y-1 text-[11px] font-medium text-muted-foreground">
              Project code
              <Input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} className="h-9 font-mono text-[12px]" aria-invalid={Boolean(codeProblem)} />
              {codeProblem ? <span className="text-destructive">{codeProblem}</span> : preview.codeTaken && <span>{preview.projectCode} is taken; a free code is suggested.</span>}
            </label>
            <label className="space-y-1 text-[11px] font-medium text-muted-foreground">
              Name
              <Input value={name} onChange={(event) => setName(event.target.value)} className="h-9 text-[12px]" />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" className="h-9 text-[11px]" disabled={busy !== null} onClick={() => { setLoaded(null); setError(null); }}>
              Cancel
            </Button>
            <Button type="submit" size="sm" className="h-9 gap-1.5 text-[11px]" disabled={busy !== null || !name.trim() || !CODE_PATTERN.test(code)}>
              {busy === "importing" ? <Loader2 className="size-3.5 animate-spin" /> : <FileJson className="size-3.5" />}
              Import project
            </Button>
          </div>
        </form>
      )}

      {result && (
        <div className="mt-5 space-y-2 border-t border-border/70 pt-5 text-[12px]">
          <p className="flex items-center gap-1.5 font-medium text-foreground">
            <CheckCircle2 className="size-4 text-emerald-600" />
            Imported {result.projectCode} · {result.name}
          </p>
          <div className="flex gap-2">
            <Button asChild size="sm" className="h-9 gap-1.5 text-[11px]">
              <Link href={`/projects/${result.projectId}`}><ExternalLink className="size-3.5" />Open project</Link>
            </Button>
            <Button variant="outline" size="sm" className="h-9 text-[11px]" onClick={() => { setResult(null); setLoaded(null); inputRef.current?.click(); }}>
              Import another file
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

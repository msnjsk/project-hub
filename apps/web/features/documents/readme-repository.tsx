"use client";

import { BookOpen, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/hooks/use-api";
import { formatTimestamp } from "@/features/projects/project-badges";

import { documentsApi, type ReadmeOverviewRow } from "./api";

type Filter = "all" | "missing" | "incomplete";

/** Every project's README with its section coverage (PRD §3.3 README management). */
export function ReadmeRepository() {
  const { data, loading, error, reload } = useApi("readme-overview", () => documentsApi.readmeOverview());
  const [filter, setFilter] = useState<Filter>("all");
  const [busy, setBusy] = useState<string | null>(null);

  const generate = async (row: ReadmeOverviewRow) => {
    setBusy(row.project.id);
    try {
      await documentsApi.generateReadme(row.project.id);
      toast.success(`README generated for ${row.project.projectCode}`);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate the README.");
    } finally {
      setBusy(null);
    }
  };

  const rows = (data ?? []).filter((row) => {
    if (filter === "missing") return !row.readme;
    if (filter === "incomplete") return row.readme && row.readme.sectionsFilled !== null && row.readme.sectionsFilled < (row.readme.sectionsTotal ?? 21);
    return true;
  });
  const withReadme = data?.filter((row) => row.readme).length ?? 0;

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-foreground">README repository</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {data ? `${withReadme} of ${data.length} projects have a README.` : "Each project's README and how many of the 21 standard sections are written."}
          </p>
        </div>
        <div className="flex gap-0.5 rounded-md bg-muted p-0.5" role="group" aria-label="Filter">
          {(
            [
              ["all", "All"],
              ["missing", "No README"],
              ["incomplete", "Incomplete"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={`rounded px-2.5 py-1 text-[11px] font-medium ${filter === id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"}`}>
              {label}
            </button>
          ))}
        </div>
      </header>

      <section className="rounded-xl border border-border/80 bg-card shadow-xs">
        {loading && !data ? (
          <div className="space-y-2 p-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
        ) : error ? (
          <p className="p-6 text-xs text-danger">{error.message}</p>
        ) : !rows.length ? (
          <div className="p-10 text-center">
            <BookOpen className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-xs font-medium text-foreground">{data?.length ? "No projects match this filter" : "No projects yet"}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border/70" aria-label="Projects">
            {rows.map((row) => {
              const filled = row.readme?.sectionsFilled ?? 0;
              const total = row.readme?.sectionsTotal ?? 21;
              const archived = Boolean(row.project.archivedAt);
              return (
                <li key={row.project.id} className="grid items-center gap-3 px-4 py-3 md:grid-cols-[1fr_220px_160px]">
                  <div className="min-w-0">
                    <Link href={`/projects/${row.project.id}?tab=documentation`} className="text-[13px] font-medium text-foreground hover:text-primary hover:underline">
                      {row.project.name}
                    </Link>
                    <p className="text-[11px] text-muted-foreground">
                      {row.project.projectCode}
                      {archived ? " · Archived" : ""}
                      {row.readme ? ` · v${row.readme.version} · ${formatTimestamp(row.readme.updatedAt)}` : ""}
                    </p>
                  </div>
                  <div>
                    {row.readme ? (
                      row.readme.format === "PDF" ? (
                        <span className="text-[11px] text-muted-foreground">PDF README (sections not checked)</span>
                      ) : (
                        <div title={row.readme.missingSections.length ? `Missing: ${row.readme.missingSections.join(", ")}` : "All sections written"}>
                          <div className="flex justify-between text-[11px] text-muted-foreground"><span>Sections</span><span className="font-medium text-foreground">{filled} / {total}</span></div>
                          <Progress value={(filled / total) * 100} className="mt-1 h-1.5" aria-label={`${filled} of ${total} sections written`} />
                        </div>
                      )
                    ) : (
                      <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[10px] font-semibold text-danger">No README</span>
                    )}
                  </div>
                  <div className="flex justify-start md:justify-end">
                    {row.readme ? (
                      <Button asChild size="sm" variant="outline" className="h-8 text-[11px]"><Link href={`/documents/${row.readme.id}`}>Open</Link></Button>
                    ) : !archived ? (
                      <Button size="sm" className="h-8 gap-1.5 text-[11px]" disabled={busy === row.project.id} onClick={() => void generate(row)}>
                        <Sparkles className="size-3.5" />{busy === row.project.id ? "Generating…" : "Generate"}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

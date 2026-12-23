"use client";

import { ArchiveRestore, CheckCircle2, Circle, CircleDashed, Download, FileText, FileUp, Plus, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/hooks/use-api";
import { formatTimestamp } from "@/features/projects/project-badges";

import { documentsApi, type Completeness, type DocumentSummary } from "./api";
import { CATEGORY_LABELS, DOCUMENT_CATEGORIES, type DocumentCategory } from "./constants";
import { NewDocumentDialog, UploadDocumentDialog } from "./document-dialogs";

type ProjectRef = { id: string; archivedAt: string | null };

/**
 * A project's documents, optionally limited to some categories (the
 * Requirements and Architecture tabs). The full Documentation tab also shows
 * README status, completeness and the export.
 */
export function ProjectDocuments({
  project,
  categories,
  title,
  description,
  full = false,
}: {
  project: ProjectRef;
  categories?: readonly DocumentCategory[];
  title: string;
  description: string;
  full?: boolean;
}) {
  const archived = Boolean(project.archivedAt);
  const [refresh, setRefresh] = useState(0);
  const [showDeleted, setShowDeleted] = useState(false);
  const [dialog, setDialog] = useState<"new" | "upload" | null>(null);
  const [busy, setBusy] = useState(false);
  /** Category chosen from a "Create" link in the completeness list. */
  const [createCategory, setCreateCategory] = useState<DocumentCategory | null>(null);
  const key = `${project.id}:${categories?.join() ?? "all"}:${showDeleted}:${refresh}`;
  const docs = useApi(`project-docs:${key}`, () =>
    documentsApi.forProject(project.id, { category: categories ? [...categories] : undefined, deleted: showDeleted ? "deleted" : "active" }),
  );
  const completeness = useApi(full ? `completeness:${project.id}:${refresh}` : null, () => documentsApi.completeness(project.id));
  const reload = () => setRefresh((value) => value + 1);
  const options = categories ?? DOCUMENT_CATEGORIES;
  const defaultCategory = categories?.[0] ?? "OTHER";

  const generateReadme = async (replace: boolean) => {
    if (replace && !window.confirm("Regenerate the README from the project record? The current text is kept in the version history.")) return;
    setBusy(true);
    try {
      const doc = await documentsApi.generateReadme(project.id, replace);
      toast.success(replace ? `README regenerated (version ${doc.version})` : "README generated");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate the README.");
    } finally {
      setBusy(false);
    }
  };

  const restore = async (doc: DocumentSummary) => {
    try {
      await documentsApi.restore(doc.id);
      toast.success(`"${doc.title}" restored`);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not restore the document.");
    }
  };

  const items = docs.data?.items ?? [];

  return (
    <div className={full ? "grid gap-5 xl:grid-cols-[1fr_320px]" : ""}>
      <section className="rounded-xl border border-border/80 bg-card p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[13px] font-semibold text-foreground">{title}</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {full && (
              <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]">
                <a href={documentsApi.exportUrl(project.id)} download><Download className="size-3.5" />Export zip</a>
              </Button>
            )}
            {!archived && (
              <>
                <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" onClick={() => setDialog("upload")}><FileUp className="size-3.5" />Upload</Button>
                <Button size="sm" className="h-8 gap-1.5 text-[11px]" onClick={() => { setCreateCategory(null); setDialog("new"); }}><Plus className="size-3.5" />New document</Button>
              </>
            )}
          </div>
        </div>

        {docs.loading && !docs.data ? (
          <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
        ) : docs.error ? (
          <p className="text-xs text-danger">{docs.error.message}</p>
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center">
            <FileText className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-xs font-medium text-foreground">{showDeleted ? "No deleted documents" : "No documents yet"}</p>
            {!showDeleted && !archived && <p className="mt-1 text-[11px] text-muted-foreground">Start from a template, or upload an existing Markdown or PDF file.</p>}
          </div>
        ) : (
          <ul className="divide-y divide-border/70" aria-label="Documents">
            {items.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <Link href={`/documents/${doc.id}`} className="text-[13px] font-medium text-foreground hover:text-primary hover:underline">{doc.title}</Link>
                  <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
                    <span>{CATEGORY_LABELS[doc.category]}</span>
                    <span>· {doc.format === "PDF" ? "PDF" : `v${doc.version}`}</span>
                    <span>· {formatTimestamp(doc.updatedAt)}{doc.updatedBy ? ` by ${doc.updatedBy.name}` : ""}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {doc.isPublished && <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-semibold text-success">Published</span>}
                  {showDeleted && !archived && (
                    <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => void restore(doc)}><ArchiveRestore className="size-3.5" />Restore</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="mt-3 text-[11px] font-medium text-muted-foreground hover:text-foreground" onClick={() => setShowDeleted((value) => !value)}>
          {showDeleted ? "Back to current documents" : "Show deleted documents"}
        </button>
      </section>

      {full && (
        <CompletenessPanel
          data={completeness.data}
          loading={completeness.loading}
          archived={archived}
          busy={busy}
          onGenerate={(replace) => void generateReadme(replace)}
          onCreate={(category) => {
            setCreateCategory(category);
            setDialog("new");
          }}
        />
      )}

      <NewDocumentDialog
        projectId={project.id}
        open={dialog === "new"}
        onOpenChange={(open) => !open && setDialog(null)}
        defaultCategory={createCategory ?? defaultCategory}
        categories={options}
      />
      <UploadDocumentDialog projectId={project.id} open={dialog === "upload"} onOpenChange={(open) => !open && setDialog(null)} onUploaded={reload} defaultCategory={defaultCategory} categories={options} />
    </div>
  );

}

function CompletenessPanel({
  data,
  loading,
  archived,
  busy,
  onGenerate,
  onCreate,
}: {
  data: Completeness | undefined;
  loading: boolean;
  archived: boolean;
  busy: boolean;
  onGenerate: (replace: boolean) => void;
  onCreate: (category: DocumentCategory) => void;
}) {
  if (!data) {
    return <section className="rounded-xl border border-border/80 bg-card p-5 shadow-xs">{loading ? <Skeleton className="h-40 w-full" /> : null}</section>;
  }
  const tone = data.score >= 80 ? "text-success" : data.score >= 40 ? "text-warning" : "text-danger";
  return (
    <aside className="space-y-4">
      <section className="rounded-xl border border-border/80 bg-card p-5 shadow-xs" aria-label="Documentation completeness">
        <div className="flex items-end justify-between">
          <h2 className="text-[13px] font-semibold text-foreground">Completeness</h2>
          <span className={`text-2xl font-semibold tracking-tight ${tone}`}>{data.score}%</span>
        </div>
        <Progress value={data.score} className="mt-2 h-1.5" aria-label={`${data.complete} of ${data.total} expected documents complete`} />
        <p className="mt-1.5 text-[11px] text-muted-foreground">{data.complete} of {data.total} expected documents have real content.</p>
        <ul className="mt-3 space-y-1.5">
          {data.items.map((item) => (
            <li key={item.key} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2">
                {item.status === "complete" ? (
                  <CheckCircle2 className="size-3.5 text-success" aria-label="Complete" />
                ) : item.status === "started" ? (
                  <CircleDashed className="size-3.5 text-warning" aria-label="Started" />
                ) : (
                  <Circle className="size-3.5 text-muted-foreground/60" aria-label="Missing" />
                )}
                {item.documentId ? (
                  <Link href={`/documents/${item.documentId}`} className="hover:text-primary hover:underline">{item.label}</Link>
                ) : (
                  <span className="text-muted-foreground">{item.label}</span>
                )}
              </span>
              {item.status === "missing" && !archived && item.key !== "README" && (
                <button type="button" className="text-[11px] font-medium text-primary hover:underline" onClick={() => onCreate(item.categories[0]!)}>Create</button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border border-border/80 bg-card p-5 shadow-xs" aria-label="README">
        <h2 className="text-[13px] font-semibold text-foreground">README</h2>
        {data.readme ? (
          <>
            <p className="mt-1 text-[11px] text-muted-foreground">{data.readme.filled.length} of {data.readme.total} standard sections filled in.</p>
            <Progress value={(data.readme.filled.length / data.readme.total) * 100} className="mt-2 h-1.5" />
            {data.readme.missing.length > 0 && (
              <details className="mt-2 text-[11px]">
                <summary className="cursor-pointer text-muted-foreground">Sections still to write ({data.readme.missing.length})</summary>
                <ul className="mt-1 list-disc pl-4 text-muted-foreground">{data.readme.missing.map((section) => <li key={section}>{section}</li>)}</ul>
              </details>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline" className="h-8 text-[11px]"><Link href={`/documents/${data.readme.documentId}`}>Open README</Link></Button>
              {!archived && (
                <Button size="sm" variant="ghost" className="h-8 gap-1.5 text-[11px]" disabled={busy} onClick={() => onGenerate(true)}><RefreshCw className="size-3.5" />Regenerate</Button>
              )}
            </div>
          </>
        ) : (
          <>
            <p className="mt-1 text-[11px] text-muted-foreground">No README yet. Generate one with the 21 standard sections, filled from the project record where possible.</p>
            {!archived && (
              <Button size="sm" className="mt-3 h-8 gap-1.5 text-[11px]" disabled={busy} onClick={() => onGenerate(false)}><Sparkles className="size-3.5" />Generate README</Button>
            )}
          </>
        )}
      </section>
    </aside>
  );
}

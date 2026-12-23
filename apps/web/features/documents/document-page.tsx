"use client";

import { ArchiveRestore, ArrowLeft, Download, FileText, History, Pencil, Save, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useApi } from "@/hooks/use-api";
import { formatTimestamp } from "@/features/projects/project-badges";
import { ApiError } from "@/services/api";

import { documentsApi, secretFindingsOf, type DocumentDetail, type SecretFinding } from "./api";
import { CATEGORY_LABELS, DOCUMENT_CATEGORIES, type DocumentCategory } from "./constants";
import { MarkdownEditor, type EditorView } from "./markdown-editor";
import { MarkdownView } from "./markdown-view";
import { SecretWarningDialog } from "./secret-dialog";
import { VersionHistory } from "./version-history";

type Draft = { baseVersion: number; title: string; category: DocumentCategory; content: string; savedAt: string };
const draftKey = (id: string) => `cph:document-draft:${id}`;

function readDraft(id: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(id));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}

export function DocumentPage({ id }: { id: string }) {
  const router = useRouter();
  const { data: doc, error, loading, setData, reload } = useApi(`document:${id}`, () => documentsApi.get(id));
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DocumentCategory>("OTHER");
  const [content, setContent] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [view, setView] = useState<EditorView>("split");
  const [saving, setSaving] = useState(false);
  const [secrets, setSecrets] = useState<{ findings: SecretFinding[]; blocking: boolean } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [staleDraft, setStaleDraft] = useState<Draft | null>(null);

  const dirty = Boolean(doc && editing && (title !== doc.title || category !== doc.category || content !== (doc.content ?? "")));

  // Keep a local copy while typing, so a closed tab or crash does not lose work.
  useEffect(() => {
    if (!doc || !dirty) return;
    const timer = setTimeout(() => {
      const draft: Draft = { baseVersion: doc.version, title, category, content, savedAt: new Date().toISOString() };
      try {
        localStorage.setItem(draftKey(doc.id), JSON.stringify(draft));
      } catch {
        // Storage full or disabled: the warning on leaving still protects the work.
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [doc, dirty, title, category, content]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const startEditing = useCallback(
    (source: DocumentDetail, draft?: Draft | null) => {
      setTitle(draft?.title ?? source.title);
      setCategory(draft?.category ?? source.category);
      setContent(draft?.content ?? source.content ?? "");
      setChangeNote("");
      setStaleDraft(null);
      setEditing(true);
    },
    [],
  );

  const clearDraft = () => {
    try {
      localStorage.removeItem(draftKey(id));
    } catch {
      /* ignore */
    }
  };

  const stopEditing = () => {
    if (dirty && !window.confirm("Discard your unsaved changes?")) return;
    clearDraft();
    setEditing(false);
  };

  const save = async (allowPossibleSecrets = false) => {
    if (!doc || saving) return;
    if (!title.trim()) {
      toast.error("The title cannot be empty.");
      return;
    }
    setSaving(true);
    try {
      const updated = await documentsApi.update(doc.id, {
        baseVersion: doc.version,
        title: title.trim(),
        category,
        content,
        changeNote: changeNote.trim() || null,
        allowPossibleSecrets,
      });
      clearDraft();
      setData(updated);
      setEditing(false);
      toast.success(updated.version === doc.version ? "No changes to save" : `Saved as version ${updated.version}`);
    } catch (err) {
      const found = secretFindingsOf(err);
      if (found) setSecrets(found);
      else if (err instanceof ApiError && err.status === 409) {
        toast.error(err.message, { duration: 10000 });
      } else toast.error(err instanceof Error ? err.message : "Could not save the document.");
    } finally {
      setSaving(false);
    }
  };

  const togglePublished = async (isPublished: boolean) => {
    if (!doc) return;
    try {
      setData(await documentsApi.update(doc.id, { baseVersion: doc.version, isPublished }));
      toast.success(isPublished ? "Marked as published" : "Marked as draft");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change the status.");
      void reload();
    }
  };

  const remove = async () => {
    if (!doc) return;
    setConfirmDelete(false);
    try {
      await documentsApi.remove(doc.id);
      toast.success(`"${doc.title}" deleted. You can restore it from the project's deleted documents.`);
      router.push(`/projects/${doc.projectId}?tab=documentation`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the document.");
    }
  };

  const restoreDeleted = async () => {
    if (!doc) return;
    try {
      setData(await documentsApi.restore(doc.id));
      toast.success("Document restored");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not restore the document.");
    }
  };

  const restoreVersion = async (versionNumber: number) => {
    if (!doc) return;
    try {
      const updated = await documentsApi.restoreVersion(doc.id, versionNumber);
      setData(updated);
      toast.success(`Version ${versionNumber} restored as version ${updated.version}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not restore that version.");
    }
  };

  if (!doc) {
    if (loading || !error) {
      return (
        <div className="space-y-4" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-[60vh] w-full rounded-xl" />
        </div>
      );
    }
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return (
      <div className="rounded-xl border border-border/80 bg-card p-8 text-center">
        <p className="text-sm font-semibold">{notFound ? "Document not found" : "Could not load the document"}</p>
        <p className="mt-1 text-xs text-muted-foreground">{notFound ? "The link may be wrong." : error.message}</p>
        <Link href="/documents" className="mt-4 inline-block text-xs font-medium text-primary hover:underline">All documents</Link>
      </div>
    );
  }

  const archived = Boolean(doc.project.archivedAt);
  const deleted = Boolean(doc.deletedAt);
  const readOnly = archived || deleted;
  const isMarkdown = doc.format === "MARKDOWN";

  return (
    <div>
      <Link href={`/projects/${doc.projectId}?tab=documentation`} className="mb-3 inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" />{doc.project.projectCode} · {doc.project.name}
      </Link>

      {deleted && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-xs">
          <span>This document was deleted. It is read-only until restored.</span>
          {!archived && <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" onClick={() => void restoreDeleted()}><ArchiveRestore className="size-3.5" />Restore document</Button>}
        </div>
      )}
      {archived && (
        <div className="mb-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs">The project is archived, so its documents are read-only.</div>
      )}
      {staleDraft && !editing && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-info/40 bg-info/10 px-4 py-3 text-xs">
          <span>
            You have unsaved changes from {formatTimestamp(staleDraft.savedAt)}
            {staleDraft.baseVersion !== doc.version ? `, based on version ${staleDraft.baseVersion} (the document is now version ${doc.version})` : ""}.
          </span>
          <span className="flex gap-2">
            <Button size="sm" className="h-8 text-[11px]" onClick={() => startEditing(doc, staleDraft)}>Continue editing</Button>
            <Button size="sm" variant="ghost" className="h-8 text-[11px]" onClick={() => { clearDraft(); setStaleDraft(null); }}>Discard</Button>
          </span>
        </div>
      )}

      <header className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="flex flex-wrap gap-2">
              <Input aria-label="Title" value={title} maxLength={250} onChange={(event) => setTitle(event.target.value)} className="h-10 min-w-[240px] flex-1 text-base font-semibold" />
              <Select value={category} onValueChange={(value) => setCategory(value as DocumentCategory)}>
                <SelectTrigger aria-label="Category" className="h-10 w-56 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>{DOCUMENT_CATEGORIES.map((item) => <SelectItem key={item} value={item}>{CATEGORY_LABELS[item]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          ) : (
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-foreground">{doc.title}</h1>
          )}
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span className="rounded-md bg-primary/10 px-1.5 py-0.5 font-semibold text-primary">{CATEGORY_LABELS[doc.category]}</span>
            <span>{isMarkdown ? "Markdown" : "PDF"}</span>
            <span>· Version {doc.version}</span>
            <span>· Updated {formatTimestamp(doc.updatedAt)}{doc.updatedBy ? ` by ${doc.updatedBy.name}` : ""}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <Input aria-label="Change note" placeholder="What changed? (optional)" value={changeNote} maxLength={500} onChange={(event) => setChangeNote(event.target.value)} className="h-9 w-56 text-xs" />
              <Button size="sm" variant="ghost" className="h-9 gap-1.5 text-[11px]" onClick={stopEditing}><X className="size-3.5" />Cancel</Button>
              <Button size="sm" className="h-9 gap-1.5 text-[11px]" disabled={saving} onClick={() => void save()}><Save className="size-3.5" />{saving ? "Saving…" : "Save"}</Button>
            </>
          ) : (
            <>
              {!readOnly && (
                <label className="mr-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                  <Switch checked={doc.isPublished} onCheckedChange={(checked) => void togglePublished(checked)} aria-label="Published" />
                  {doc.isPublished ? "Published" : "Draft"}
                </label>
              )}
              <Button size="sm" variant="outline" className="h-9 gap-1.5 text-[11px]" onClick={() => setHistoryOpen(true)}><History className="size-3.5" />History</Button>
              <Button asChild size="sm" variant="outline" className="h-9 gap-1.5 text-[11px]">
                <a href={isMarkdown ? documentsApi.downloadUrl(doc.id) : documentsApi.fileUrl(doc.id, "attachment")} download><Download className="size-3.5" />Download</a>
              </Button>
              {!readOnly && (
                <Button size="sm" variant="outline" className="h-9 gap-1.5 text-[11px] text-danger hover:text-danger" onClick={() => setConfirmDelete(true)}><Trash2 className="size-3.5" />Delete</Button>
              )}
              {!readOnly && isMarkdown && (
                <Button
                  size="sm"
                  className="h-9 gap-1.5 text-[11px]"
                  onClick={() => {
                    const draft = readDraft(doc.id);
                    if (draft) setStaleDraft(draft);
                    else startEditing(doc);
                  }}
                >
                  <Pencil className="size-3.5" />Edit
                </Button>
              )}
            </>
          )}
        </div>
      </header>

      {editing ? (
        <>
          <MarkdownEditor value={content} onChange={setContent} view={view} onViewChange={setView} onSave={() => void save()} disabled={saving} />
          <p className="mt-2 text-[11px] text-muted-foreground">
            Ctrl+S saves. Unsaved changes are kept in this browser until you save or discard them. Never paste passwords or keys: refer to the vault item instead.
          </p>
        </>
      ) : isMarkdown ? (
        <article className="rounded-xl border border-border/80 bg-card p-6 shadow-xs">
          {doc.content?.trim() ? <MarkdownView source={doc.content} /> : <p className="text-xs text-muted-foreground">This document is empty.</p>}
        </article>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs">
          <div className="flex items-center gap-2 border-b border-border/70 px-4 py-2 text-[11px] text-muted-foreground">
            <FileText className="size-3.5" />
            {doc.attachment?.fileName} · {formatSize(doc.attachment?.sizeBytes ?? 0)}
          </div>
          <iframe title={doc.title} src={documentsApi.fileUrl(doc.id, "inline")} className="h-[75vh] w-full" />
        </div>
      )}

      <SecretWarningDialog
        state={secrets}
        onCancel={() => setSecrets(null)}
        onConfirm={() => {
          setSecrets(null);
          void save(true);
        }}
      />
      <VersionHistory doc={doc} open={historyOpen} onOpenChange={setHistoryOpen} canRestore={!readOnly && !editing} onRestore={restoreVersion} />
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{doc.title}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>The document and its history are kept and can be restored from the project&apos;s deleted documents.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-danger text-white hover:bg-danger/90" onClick={() => void remove()}>Delete document</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

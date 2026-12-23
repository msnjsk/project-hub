"use client";

import { History, RotateCcw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useApi } from "@/hooks/use-api";
import { formatTimestamp } from "@/features/projects/project-badges";

import { documentsApi, type DocumentDetail } from "./api";
import { CATEGORY_LABELS } from "./constants";
import { lineDiff } from "./line-diff";
import { MarkdownView } from "./markdown-view";

/** Version list with a preview, a line diff against the current text, and restore. */
export function VersionHistory({
  doc,
  open,
  onOpenChange,
  canRestore,
  onRestore,
}: {
  doc: DocumentDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canRestore: boolean;
  onRestore: (versionNumber: number) => Promise<void>;
}) {
  const versions = useApi(open ? `versions:${doc.id}:${doc.version}` : null, () => documentsApi.versions(doc.id));
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<"diff" | "preview">("diff");
  const [restoring, setRestoring] = useState(false);
  const chosen = useApi(selected !== null ? `version:${doc.id}:${selected}` : null, () => documentsApi.version(doc.id, selected!));
  const version = selected !== null && chosen.data?.versionNumber === selected ? chosen.data : undefined;
  const isMarkdown = doc.format === "MARKDOWN";

  return (
    <Sheet open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setSelected(null); }}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-3xl">
        <SheetHeader className="border-b border-border/70">
          <SheetTitle className="flex items-center gap-2"><History className="size-4" />Version history</SheetTitle>
          <SheetDescription>Every saved change is kept. Restoring copies an old version forward as a new version.</SheetDescription>
        </SheetHeader>
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[220px_1fr]">
          <ol className="max-h-[30vh] overflow-y-auto border-b border-border/70 p-2 md:max-h-none md:border-b-0 md:border-r" aria-label="Versions">
            {versions.loading && !versions.data && <li className="p-2 text-xs text-muted-foreground">Loading…</li>}
            {versions.data?.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setSelected(item.versionNumber)}
                  aria-current={selected === item.versionNumber}
                  className={`w-full rounded-lg px-2.5 py-2 text-left text-xs ${selected === item.versionNumber ? "bg-primary/10" : "hover:bg-muted"}`}
                >
                  <span className="flex items-center justify-between gap-2 font-semibold text-foreground">
                    Version {item.versionNumber}
                    {item.versionNumber === doc.version && <span className="rounded-full bg-success/15 px-1.5 text-[9px] font-semibold text-success">Current</span>}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">{formatTimestamp(item.createdAt)} · {item.createdBy?.name ?? "Unknown"}</span>
                  {item.changeNote && <span className="mt-0.5 block truncate text-[11px] text-foreground/80">{item.changeNote}</span>}
                </button>
              </li>
            ))}
          </ol>
          <div className="min-h-0 overflow-y-auto p-4">
            {selected === null && <p className="text-xs text-muted-foreground">Choose a version to see what changed.</p>}
            {selected !== null && !version && <p className="text-xs text-muted-foreground">Loading version {selected}…</p>}
            {version && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{version.title}</p>
                    <p className="text-[11px] text-muted-foreground">{CATEGORY_LABELS[version.category]} · version {version.versionNumber}</p>
                  </div>
                  <div className="flex gap-2">
                    {isMarkdown && (
                      <div className="flex gap-0.5 rounded-md bg-muted p-0.5" role="group" aria-label="Compare mode">
                        {(["diff", "preview"] as const).map((id) => (
                          <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className={`rounded px-2 py-1 text-[11px] font-medium ${mode === id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"}`}>
                            {id === "diff" ? "Changes vs current" : "Preview"}
                          </button>
                        ))}
                      </div>
                    )}
                    {canRestore && isMarkdown && version.versionNumber !== doc.version && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-[11px]"
                        disabled={restoring}
                        onClick={async () => {
                          setRestoring(true);
                          try {
                            await onRestore(version.versionNumber);
                            setSelected(null);
                          } finally {
                            setRestoring(false);
                          }
                        }}
                      >
                        <RotateCcw className="size-3.5" />Restore this version
                      </Button>
                    )}
                  </div>
                </div>
                {!isMarkdown && <p className="text-xs text-muted-foreground">PDF documents keep their title and category history only.</p>}
                {isMarkdown && mode === "preview" && <MarkdownView source={version.content ?? ""} />}
                {isMarkdown && mode === "diff" && <DiffView before={version.content ?? ""} after={doc.content ?? ""} />}
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function DiffView({ before, after }: { before: string; after: string }) {
  if (before === after) return <p className="text-xs text-muted-foreground">The text is the same as the current version.</p>;
  const lines = lineDiff(before, after);
  const added = lines.filter((line) => line.type === "added").length;
  const removed = lines.filter((line) => line.type === "removed").length;
  return (
    <div>
      <p className="mb-2 text-[11px] text-muted-foreground">
        Going from this version to the current one: <span className="font-semibold text-success">+{added}</span> / <span className="font-semibold text-danger">−{removed}</span> lines
      </p>
      <pre className="overflow-x-auto rounded-lg border border-border bg-muted/30 py-2 font-mono text-[11.5px] leading-5">
        {lines.map((line, index) => (
          <div
            key={index}
            className={`whitespace-pre-wrap px-3 ${line.type === "added" ? "bg-success/15 text-foreground" : line.type === "removed" ? "bg-danger/10 text-foreground line-through decoration-danger/40" : "text-muted-foreground"}`}
          >
            <span aria-hidden className="mr-2 select-none">{line.type === "added" ? "+" : line.type === "removed" ? "−" : " "}</span>
            {line.text || " "}
          </div>
        ))}
      </pre>
    </div>
  );
}

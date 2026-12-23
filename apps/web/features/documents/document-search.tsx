"use client";

import { FileText, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/hooks/use-api";
import { formatTimestamp } from "@/features/projects/project-badges";

import { documentsApi, type ListDocumentsParams } from "./api";
import { CATEGORY_LABELS, DOCUMENT_CATEGORIES, type DocumentCategory, type DocumentFormat } from "./constants";

const PAGE_SIZE = 25;

/** Search every project's documents by title, content or project (PRD §3.3 "Search documentation"). */
export function DocumentSearch() {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<DocumentCategory | "ALL">("ALL");
  const [format, setFormat] = useState<DocumentFormat | "ALL">("ALL");
  const [sort, setSort] = useState<NonNullable<ListDocumentsParams["sort"]>>("updated");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(input.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [input]);

  const params: ListDocumentsParams = {
    search: search || undefined,
    category: category === "ALL" ? undefined : [category],
    format: format === "ALL" ? undefined : [format],
    sort,
    page,
    pageSize: PAGE_SIZE,
  };
  const { data, loading, error } = useApi(`documents:${JSON.stringify(params)}`, () => documentsApi.list(params));
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <header className="mb-5">
        <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-foreground">Technical documents</h1>
        <p className="mt-1 text-xs text-muted-foreground">Requirements, architecture, guides and READMEs across every project. Search looks in titles and Markdown text; PDF contents are not searched.</p>
      </header>

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search documents" placeholder="Search documents…" value={input} onChange={(event) => setInput(event.target.value)} className="h-9 pl-8 text-xs" />
        </div>
        <Select value={category} onValueChange={(value) => { setCategory(value as DocumentCategory | "ALL"); setPage(1); }}>
          <SelectTrigger aria-label="Category" className="h-9 w-52 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All categories</SelectItem>
            {DOCUMENT_CATEGORIES.map((item) => <SelectItem key={item} value={item}>{CATEGORY_LABELS[item]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={format} onValueChange={(value) => { setFormat(value as DocumentFormat | "ALL"); setPage(1); }}>
          <SelectTrigger aria-label="Format" className="h-9 w-36 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All formats</SelectItem>
            <SelectItem value="MARKDOWN">Markdown</SelectItem>
            <SelectItem value="PDF">PDF</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(value) => setSort(value as typeof sort)}>
          <SelectTrigger aria-label="Sort" className="h-9 w-44 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="updated">Recently updated</SelectItem>
            <SelectItem value="title">Title</SelectItem>
            <SelectItem value="project">Project</SelectItem>
            <SelectItem value="category">Category</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <section className="rounded-xl border border-border/80 bg-card shadow-xs">
        {loading && !data ? (
          <div className="space-y-2 p-4"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
        ) : error ? (
          <p className="p-6 text-xs text-danger">{error.message}</p>
        ) : !data?.items.length ? (
          <div className="p-10 text-center">
            <FileText className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-xs font-medium text-foreground">{search ? `Nothing matches "${search}"` : "No documents yet"}</p>
            <p className="mt-1 text-[11px] text-muted-foreground">{search ? "Try other words or clear the filters." : "Open a project's Documentation tab to add its first document."}</p>
          </div>
        ) : (
          <ul className="divide-y divide-border/70" aria-label="Search results" aria-busy={loading}>
            {data.items.map((doc) => (
              <li key={doc.id} className="px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link href={`/documents/${doc.id}`} className="text-[13px] font-medium text-foreground hover:text-primary hover:underline">{doc.title}</Link>
                  <span className="text-[10px] text-muted-foreground">{formatTimestamp(doc.updatedAt)}</span>
                </div>
                <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
                  <Link href={`/projects/${doc.project.id}?tab=documentation`} className="font-medium hover:text-foreground">{doc.project.projectCode} · {doc.project.name}</Link>
                  <span>· {CATEGORY_LABELS[doc.category]}</span>
                  <span>· {doc.format === "PDF" ? "PDF" : `v${doc.version}`}</span>
                  {doc.project.archivedAt && <span>· Archived project</span>}
                </p>
                {doc.snippet && <p className="mt-1.5 text-[12px] leading-5 text-foreground/80"><Highlight text={doc.snippet} term={search} /></p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {data && data.total > PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{data.total} documents · page {page} of {pages}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="h-8 text-[11px]" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button size="sm" variant="outline" className="h-8 text-[11px]" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Marks the search term in a snippet without injecting HTML. */
function Highlight({ text, term }: { text: string; term: string }) {
  if (!term) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = term.toLowerCase();
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (let index = lower.indexOf(needle); index >= 0; index = lower.indexOf(needle, from)) {
    if (index > from) parts.push({ text: text.slice(from, index), match: false });
    parts.push({ text: text.slice(index, index + needle.length), match: true });
    from = index + needle.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false });
  return <>{parts.map((part, i) => (part.match ? <mark key={i} className="rounded bg-warning/30 px-0.5 text-foreground">{part.text}</mark> : <span key={i}>{part.text}</span>))}</>;
}

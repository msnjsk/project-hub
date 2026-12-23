import type { DocumentCategory, DocumentFormat } from "@prisma/client";

import { CATEGORY_INFO, MAX_MARKDOWN_LENGTH } from "./documents.constants";

export class UploadRejected extends Error {}

export type InspectedUpload = { format: "MARKDOWN"; text: string } | { format: "PDF" };

/**
 * Accepts Markdown (.md, .markdown) as strict UTF-8 text, and PDF by its magic
 * bytes. The client's MIME type is not trusted.
 */
export function inspectUpload(originalName: string, bytes: Buffer): InspectedUpload {
  const extension = /\.([a-z0-9]+)$/i.exec(originalName)?.[1]?.toLowerCase();
  if (!bytes.length) throw new UploadRejected("The file is empty.");

  if (extension === "md" || extension === "markdown") {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new UploadRejected("Markdown files must be UTF-8 text.");
    }
    if (text.includes("\u0000")) throw new UploadRejected("Markdown files must be text, not binary data.");
    text = text.replace(/^\uFEFF/, "");
    if (text.length > MAX_MARKDOWN_LENGTH) throw new UploadRejected("The Markdown file is too long (1,000,000 characters at most).");
    return { format: "MARKDOWN", text };
  }
  if (extension === "pdf") {
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new UploadRejected("The file is not a valid PDF.");
    return { format: "PDF" };
  }
  throw new UploadRejected("Upload a Markdown (.md) or PDF (.pdf) file.");
}

/** A document title from an uploaded file name: "deployment-guide.md" → "Deployment guide". */
export function titleFromFileName(originalName: string): string {
  const base = originalName.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  const words = base.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!words) return "Untitled document";
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 250);
}

/** A file name safe for Content-Disposition and zip entries: letters, digits, dot, dash, underscore. */
export function safeFileName(name: string, extension: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 100);
  return `${base || "document"}.${extension}`;
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "document";

type ExportDoc = { id: string; title: string; category: DocumentCategory; format: DocumentFormat };

/**
 * Paths inside the export zip, following PRD §3.3's repository layout:
 * README.md at the top, guides in docs/, deployment and rollback in deployment/.
 * The first document of a category gets the standard file name; others use their title.
 */
export function exportLayout(docs: ExportDoc[]): Map<string, string> {
  const used = new Set<string>();
  const taken = new Set<DocumentCategory>();
  const paths = new Map<string, string>();
  for (const doc of docs) {
    const info = CATEGORY_INFO[doc.category];
    const extension = doc.format === "PDF" ? "pdf" : "md";
    const base = taken.has(doc.category) || doc.category === "OTHER" ? slug(doc.title) : info.defaultFile;
    taken.add(doc.category);
    const prefix = info.folder ? `${info.folder}/` : "";
    let candidate = `${prefix}${base}.${extension}`;
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${prefix}${base}-${n}.${extension}`;
    used.add(candidate.toLowerCase());
    paths.set(doc.id, candidate);
  }
  return paths;
}

/** A short excerpt around the first match, for search results. */
export function snippetAround(text: string, term: string, radius = 80): string | null {
  const index = text.toLowerCase().indexOf(term.toLowerCase());
  if (index < 0) return null;
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + term.length + radius);
  const excerpt = text.slice(start, end).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${excerpt}${end < text.length ? "…" : ""}`;
}

/**
 * Multer reports multipart file names as Latin-1. Browsers send UTF-8, so a
 * name such as "résumé.pdf" arrives garbled; re-decode it when it round-trips.
 */
export function decodeUploadName(name: string): string {
  if (/[^\u0000-\u00ff]/.test(name)) return name;
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return decoded.includes("\uFFFD") ? name : decoded;
}

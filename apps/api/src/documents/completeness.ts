import type { DocumentCategory, DocumentFormat, ProjectType } from "@prisma/client";

import { expectedDocumentation, NOTE_MARKER, README_SECTIONS, TODO_MARKER } from "./documents.constants";

/** Minimum characters of real (non-heading, non-TODO) text for a document to count. */
const MIN_DOCUMENT_TEXT = 40;
const MIN_SECTION_TEXT = 15;

/** Text that is not a heading, a TODO or Note placeholder, a code fence marker or the template's code line. */
function meaningfulText(markdown: string): string {
  return markdown
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      return trimmed && !trimmed.startsWith("#") && !trimmed.startsWith(TODO_MARKER) && !trimmed.startsWith(NOTE_MARKER) && !/^`[^`]+`$/.test(trimmed) && trimmed !== "```" && !trimmed.startsWith("```");
    })
    .join(" ")
    .trim();
}

export function hasMeaningfulContent(doc: { format: DocumentFormat; content: string | null }): boolean {
  if (doc.format === "PDF") return true;
  return meaningfulText(doc.content ?? "").length >= MIN_DOCUMENT_TEXT;
}

const normalise = (heading: string) => heading.toLowerCase().replace(/[^a-z]+/g, " ").trim();

/** Which of the 21 standard README sections have real content. */
export function readmeCoverage(markdown: string) {
  const sections = new Map<string, string[]>();
  let current: string | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      current = normalise(heading[1]!);
      sections.set(current, []);
    } else if (current) {
      sections.get(current)!.push(line);
    }
  }
  const filled: string[] = [];
  const missing: string[] = [];
  for (const title of README_SECTIONS) {
    const body = sections.get(normalise(title));
    if (body && meaningfulText(body.join("\n")).length >= MIN_SECTION_TEXT) filled.push(title);
    else missing.push(title);
  }
  return { total: README_SECTIONS.length, filled, missing };
}

type DocForCompleteness = { id: string; title: string; category: DocumentCategory; format: DocumentFormat; content: string | null };

/** Documentation completeness for one project (PRD §3.3 "Show documentation completeness"). */
export function documentationCompleteness(projectType: ProjectType, documents: DocForCompleteness[]) {
  const expected = expectedDocumentation(projectType);
  const items = expected.map((item) => {
    const matching = documents.filter((doc) => item.categories.includes(doc.category));
    const complete = matching.find(hasMeaningfulContent);
    return {
      key: item.key,
      label: item.label,
      categories: item.categories,
      status: complete ? ("complete" as const) : matching.length ? ("started" as const) : ("missing" as const),
      documentId: (complete ?? matching[0])?.id ?? null,
    };
  });
  const complete = items.filter((item) => item.status === "complete").length;
  const readme = documents.find((doc) => doc.category === "README" && doc.format === "MARKDOWN");
  return {
    score: Math.round((complete / items.length) * 100),
    complete,
    total: items.length,
    items,
    readme: readme ? { documentId: readme.id, ...readmeCoverage(readme.content ?? "") } : null,
  };
}

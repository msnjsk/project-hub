"use client";

import { Bold, Code, Columns2, Eye, Heading2, Italic, Link2, List, ListChecks, ListOrdered, PencilLine, Quote, Table } from "lucide-react";
import { useRef, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

import { MarkdownView } from "./markdown-view";

export type EditorView = "write" | "split" | "preview";

type Edit = (selected: string) => { text: string; select?: [number, number] };

const wrap = (before: string, after = before, placeholder = "text"): Edit => (selected) => {
  const inner = selected || placeholder;
  return { text: `${before}${inner}${after}`, select: [before.length, before.length + inner.length] };
};
const prefixLines = (prefix: (index: number) => string): Edit => (selected) => {
  const lines = (selected || "item").split("\n");
  const text = lines.map((line, index) => `${prefix(index)}${line}`).join("\n");
  return { text, select: [0, text.length] };
};

const TOOLS: { label: string; icon: ReactNode; edit: Edit }[] = [
  { label: "Heading", icon: <Heading2 className="size-3.5" />, edit: prefixLines(() => "## ") },
  { label: "Bold", icon: <Bold className="size-3.5" />, edit: wrap("**") },
  { label: "Italic", icon: <Italic className="size-3.5" />, edit: wrap("_") },
  { label: "Inline code", icon: <Code className="size-3.5" />, edit: wrap("`", "`", "code") },
  { label: "Link", icon: <Link2 className="size-3.5" />, edit: (s) => ({ text: `[${s || "link text"}](https://)`, select: [s.length + 3, s.length + 11] }) },
  { label: "Quote", icon: <Quote className="size-3.5" />, edit: prefixLines(() => "> ") },
  { label: "Bulleted list", icon: <List className="size-3.5" />, edit: prefixLines(() => "- ") },
  { label: "Numbered list", icon: <ListOrdered className="size-3.5" />, edit: prefixLines((i) => `${i + 1}. `) },
  { label: "Checklist", icon: <ListChecks className="size-3.5" />, edit: prefixLines(() => "- [ ] ") },
  {
    label: "Table",
    icon: <Table className="size-3.5" />,
    edit: () => ({ text: "| Column | Column |\n| --- | --- |\n| Value | Value |\n" }),
  },
];

/** A Markdown textarea with a formatting toolbar and a live preview. */
export function MarkdownEditor({
  value,
  onChange,
  view,
  onViewChange,
  onSave,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  view: EditorView;
  onViewChange: (view: EditorView) => void;
  onSave: () => void;
  disabled?: boolean;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);

  const apply = (edit: Edit) => {
    const el = textarea.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const result = edit(value.slice(start, end));
    onChange(value.slice(0, start) + result.text + value.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      const [from, to] = result.select ?? [result.text.length, result.text.length];
      el.setSelectionRange(start + from, start + to);
    });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-2 py-1.5">
        <div className="flex flex-wrap gap-0.5" role="toolbar" aria-label="Formatting">
          {TOOLS.map((tool) => (
            <Button
              key={tool.label}
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              title={tool.label}
              aria-label={tool.label}
              disabled={disabled || view === "preview"}
              onClick={() => apply(tool.edit)}
            >
              {tool.icon}
            </Button>
          ))}
        </div>
        <div className="flex gap-0.5 rounded-md bg-background p-0.5" role="group" aria-label="Editor view">
          {(
            [
              ["write", "Write", <PencilLine key="w" className="size-3.5" />],
              ["split", "Split", <Columns2 key="s" className="size-3.5" />],
              ["preview", "Preview", <Eye key="p" className="size-3.5" />],
            ] as const
          ).map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => onViewChange(id)}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium ${view === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={`grid ${view === "split" ? "lg:grid-cols-2" : ""}`}>
        {view !== "preview" && (
          <textarea
            ref={textarea}
            aria-label="Markdown source"
            value={value}
            disabled={disabled}
            spellCheck
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                event.preventDefault();
                onSave();
              }
              if (event.key === "Tab" && !event.shiftKey) {
                event.preventDefault();
                apply(() => ({ text: "  " }));
              }
            }}
            className="min-h-[60vh] w-full resize-y bg-transparent p-4 font-mono text-[12.5px] leading-6 text-foreground outline-none"
          />
        )}
        {view !== "write" && (
          <div className={`min-h-[60vh] overflow-auto p-5 ${view === "split" ? "border-t border-border/70 lg:border-l lg:border-t-0" : ""}`}>
            {value.trim() ? <MarkdownView source={value} /> : <p className="text-xs text-muted-foreground">Nothing to preview yet.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

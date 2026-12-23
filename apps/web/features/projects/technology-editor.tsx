"use client";

import { Plus, Trash2 } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import type { Technology } from "./api";
import { TECHNOLOGY_CATEGORIES } from "./constants";

type Props = {
  value: Technology[];
  onChange: (value: Technology[]) => void;
  disabled?: boolean;
};

/** Editable list of category / technology / version rows (PRD §3.4 technology inventory). */
export function TechnologyEditor({ value, onChange, disabled }: Props) {
  const listId = useId();

  const update = (index: number, patch: Partial<Technology>) =>
    onChange(value.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const remove = (index: number) => onChange(value.filter((_, i) => i !== index));
  const add = () => onChange([...value, { category: value.at(-1)?.category ?? "Frontend", technologyName: "", version: null }]);

  return (
    <div className="space-y-2">
      <datalist id={listId}>
        {TECHNOLOGY_CATEGORIES.map((category) => (
          <option key={category} value={category} />
        ))}
      </datalist>
      {value.length > 0 && (
        <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,.7fr)_32px] gap-2 px-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground sm:grid">
          <span>Category</span>
          <span>Technology</span>
          <span>Version</span>
          <span />
        </div>
      )}
      {value.map((row, index) => (
        <div key={index} className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,.7fr)_32px]">
          <Input
            aria-label={`Category for row ${index + 1}`}
            list={listId}
            value={row.category}
            maxLength={50}
            disabled={disabled}
            onChange={(event) => update(index, { category: event.target.value })}
            className="h-9 text-xs"
          />
          <Input
            aria-label={`Technology for row ${index + 1}`}
            placeholder="e.g. Next.js"
            value={row.technologyName}
            maxLength={100}
            disabled={disabled}
            onChange={(event) => update(index, { technologyName: event.target.value })}
            className="h-9 text-xs"
          />
          <Input
            aria-label={`Version for row ${index + 1}`}
            placeholder="Version"
            value={row.version ?? ""}
            maxLength={50}
            disabled={disabled}
            onChange={(event) => update(index, { version: event.target.value || null })}
            className="h-9 text-xs"
          />
          <Button type="button" variant="ghost" size="icon" className="size-9 text-muted-foreground hover:text-danger" aria-label={`Remove row ${index + 1}`} disabled={disabled} onClick={() => remove(index)}>
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      ))}
      {value.length === 0 && <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">No technologies listed yet.</p>}
      <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-[11px]" disabled={disabled || value.length >= 50} onClick={add}>
        <Plus className="size-3.5" />
        Add technology
      </Button>
    </div>
  );
}

/** Drops blank rows and trims text before sending to the API. */
export function cleanTechnologies(rows: Technology[]): Technology[] {
  return rows
    .map((row) => ({ category: row.category.trim(), technologyName: row.technologyName.trim(), version: row.version?.trim() || null }))
    .filter((row) => row.category && row.technologyName);
}

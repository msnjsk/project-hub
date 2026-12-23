"use client";

import { format, parseISO } from "date-fns";
import { Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { projectsApi } from "@/features/projects/api";
import { useApi } from "@/hooks/use-api";
import { ApiError } from "@/services/api";

import type { ExpiryState, ProjectLink } from "./api";
import { EXPIRY_TONES } from "./constants";

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-foreground">{title}</h1>
        <p className="mt-1 max-w-2xl text-xs text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function StatCard({ label, value, hint, tone = "" }: { label: string; value: ReactNode; hint?: string; tone?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tracking-tight ${tone}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export const formatDay = (value: string | null) => (value ? format(parseISO(value), "d MMM yyyy") : "—");

export function formatMoney(amount: number | null, currency: string | null) {
  if (amount === null) return "—";
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency ?? "INR", maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency ?? ""} ${amount.toFixed(2)}`;
  }
}

/** "Expires in 12 days", "Expired 3 days ago" with a coloured pill. */
export function ExpiryBadge({ state, days, label = "" }: { state: ExpiryState; days: number | null; label?: string }) {
  if (state === "none" || days === null) return <span className="text-[11px] text-muted-foreground">—</span>;
  const text = days < 0 ? `${label}expired ${-days}d ago` : days === 0 ? `${label}today` : `${label}${days}d left`;
  return <Pill tone={EXPIRY_TONES[state]}>{text}</Pill>;
}

/** Splits "field: message, field: message" (schema errors) into a map. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.status !== 400) return {};
  const result: Record<string, string> = {};
  for (const part of err.message.split(", ")) {
    const [field, ...rest] = part.split(": ");
    if (field && rest.length) result[field] = rest.join(": ");
  }
  return result;
}

/** Shows the save error; secret refusals list the offending fields (never their values). */
export function reportError(err: unknown, fallback: string) {
  if (err instanceof ApiError && err.status === 422) {
    const fields = (err.details as { secretFields?: string[] } | undefined)?.secretFields ?? [];
    toast.error(err.message, { description: fields.join("; "), duration: 8000 });
    return;
  }
  toast.error(err instanceof Error ? err.message : fallback);
}

/** Picks the projects that use something, each with an optional purpose. */
export function ProjectLinksEditor({ value, onChange, withPurpose = true }: { value: ProjectLink[]; onChange: (links: ProjectLink[]) => void; withPurpose?: boolean }) {
  const projects = useApi("infra:projects", () => projectsApi.list({ archived: "all", sort: "name", pageSize: 100 }));
  const items = projects.data?.items ?? [];
  const available = items.filter((project) => !value.some((link) => link.id === project.id));
  const nameOf = (id: string) => {
    const project = items.find((item) => item.id === id);
    return project ? `${project.projectCode} · ${project.name}` : "Project";
  };
  return (
    <div className="space-y-2">
      {value.map((link, index) => (
        <div key={link.id} className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">{nameOf(link.id)}</span>
          {withPurpose && (
            <Input
              aria-label={`Purpose for ${nameOf(link.id)}`}
              className="h-8 flex-1 text-xs"
              placeholder="Purpose, e.g. Production API"
              value={link.purpose ?? ""}
              onChange={(event) => onChange(value.map((item, i) => (i === index ? { ...item, purpose: event.target.value || null } : item)))}
            />
          )}
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label={`Unlink ${nameOf(link.id)}`} onClick={() => onChange(value.filter((_, i) => i !== index))}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      {available.length > 0 && (
        <div className="flex items-center gap-2">
          <select
            aria-label="Add a project"
            className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-xs"
            value=""
            onChange={(event) => event.target.value && onChange([...value, { id: event.target.value, purpose: null }])}
          >
            <option value="">Link a project…</option>
            {available.map((project) => (
              <option key={project.id} value={project.id}>
                {project.projectCode} · {project.name}
                {project.archivedAt ? " (archived)" : ""}
              </option>
            ))}
          </select>
          <Plus className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
      )}
      {!items.length && !projects.loading && <p className="text-[11px] text-muted-foreground">No projects yet.</p>}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card/50 p-8 text-center">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {children && <div className="mt-1 text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

export const SECRET_HINT = "Store the password, key or token in your password vault. Save only the vault item reference here.";

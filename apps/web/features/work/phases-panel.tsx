"use client";

import { AlertTriangle, ArrowDown, ArrowUp, Layers, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toDateInput } from "@/features/projects/api";
import { formatDate } from "@/features/projects/project-badges";
import { useApi } from "@/hooks/use-api";

import { phasesApi, type Phase, type PhaseInput } from "./api";
import { PHASE_STATUS_LABELS, PHASE_STATUS_TONES, PHASE_STATUSES, RISK_TONES, type PhaseStatus } from "./constants";

/** A project's development phases (PRD §3.5): configurable, reorderable, with progress and risk. */
export function PhasesPanel({ projectId, readOnly }: { projectId: string; readOnly: boolean }) {
  const { data, loading, error, setData, reload } = useApi(`phases:${projectId}`, () => phasesApi.list(projectId));
  const [editing, setEditing] = useState<Phase | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const phases = data ?? [];

  const run = async (action: () => Promise<Phase[] | void>, message: string) => {
    setBusy(true);
    try {
      const result = await action();
      if (result) setData(result);
      else await reload();
      toast.success(message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the change.");
      void reload();
    } finally {
      setBusy(false);
    }
  };

  const moveBy = (index: number, offset: number) => {
    const ids = phases.map((phase) => phase.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + offset, 0, moved!);
    void run(() => phasesApi.reorder(projectId, ids), "Phase order saved");
  };

  if (loading && !data) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (error) return <p className="rounded-xl border border-border bg-card p-6 text-xs text-danger">{error.message}</p>;

  const overall = phases.filter((phase) => phase.status !== "CANCELLED");
  const average = overall.length ? Math.round(overall.reduce((sum, phase) => sum + phase.progress, 0) / overall.length) : 0;

  return (
    <section className="rounded-xl border border-border/80 bg-card p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[13px] font-semibold text-foreground">Development phases</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{phases.length ? `${phases.length} phases · ${average}% overall` : "Plan the project in phases, then link tasks to them."}</p>
        </div>
        {!readOnly && (
          <div className="flex gap-2">
            {!phases.length && (
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" disabled={busy} onClick={() => void run(() => phasesApi.applyTemplate(projectId), "Standard phases added")}>
                <Sparkles className="size-3.5" />Use standard phases
              </Button>
            )}
            <Button size="sm" className="h-8 gap-1.5 text-[11px]" onClick={() => setEditing("new")}><Plus className="size-3.5" />Add phase</Button>
          </div>
        )}
      </div>

      {!phases.length ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <Layers className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-2 text-xs font-medium">No phases yet</p>
          <p className="mt-1 text-[11px] text-muted-foreground">The standard template has seven phases, from requirement analysis to maintenance.</p>
        </div>
      ) : (
        <ol className="space-y-2" aria-label="Phases">
          {phases.map((phase, index) => (
            <li key={phase.id} className="rounded-lg border border-border/70 p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid size-5 place-items-center rounded-full bg-muted text-[10px] font-bold text-muted-foreground">{phase.sequence}</span>
                    <h3 className="text-[13px] font-semibold text-foreground">{phase.name}</h3>
                    <Pill tone={PHASE_STATUS_TONES[phase.status]}>{PHASE_STATUS_LABELS[phase.status]}</Pill>
                    {phase.risk.level && (
                      <span className={`inline-flex items-center gap-1 text-[10px] font-semibold ${RISK_TONES[phase.risk.level]}`} title={phase.risk.reasons.join("; ")}>
                        <AlertTriangle className="size-3" />{phase.risk.level === "overdue" ? "Overdue" : "At risk"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Planned {formatDate(phase.plannedStart, "d MMM")} – {formatDate(phase.plannedEnd, "d MMM yyyy")}
                    {phase.actualStart && ` · Actual ${formatDate(phase.actualStart, "d MMM")}${phase.actualEnd ? ` – ${formatDate(phase.actualEnd, "d MMM yyyy")}` : " – now"}`}
                    {` · ${phase.taskCounts.done}/${phase.taskCounts.total} tasks done`}
                  </p>
                  {phase.deliverables && <p className="mt-1 text-[11px] text-foreground/80">{phase.deliverables}</p>}
                  {phase.blockers && <p className="mt-1 text-[11px] text-danger">Blockers: {phase.blockers}</p>}
                </div>
                <div className="w-48">
                  <div className="flex justify-between text-[10px] text-muted-foreground">
                    <span>{phase.progressCalculated ? "From tasks" : "Manual"}</span>
                    <span className="font-semibold text-foreground">{phase.progress}%</span>
                  </div>
                  <Progress value={phase.progress} className="mt-1 h-1.5" aria-label={`${phase.name} progress ${phase.progress}%`} />
                </div>
                {!readOnly && (
                  <div className="flex gap-0.5">
                    <Button size="icon" variant="ghost" className="size-7" aria-label={`Move ${phase.name} up`} disabled={busy || index === 0} onClick={() => moveBy(index, -1)}><ArrowUp className="size-3.5" /></Button>
                    <Button size="icon" variant="ghost" className="size-7" aria-label={`Move ${phase.name} down`} disabled={busy || index === phases.length - 1} onClick={() => moveBy(index, 1)}><ArrowDown className="size-3.5" /></Button>
                    <Button size="icon" variant="ghost" className="size-7" aria-label={`Edit ${phase.name}`} onClick={() => setEditing(phase)}><Pencil className="size-3.5" /></Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 text-danger hover:text-danger"
                      aria-label={`Remove ${phase.name}`}
                      disabled={busy}
                      onClick={() => window.confirm(`Remove the phase "${phase.name}"? Its tasks stay, without a phase.`) && void run(() => phasesApi.remove(phase.id), "Phase removed")}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}

      <PhaseDialog
        open={editing !== null}
        phase={editing === "new" ? null : editing}
        onOpenChange={(open) => !open && setEditing(null)}
        onSave={async (input) => {
          if (editing === "new") await phasesApi.create(projectId, input);
          else if (editing) await phasesApi.update(editing.id, input);
          await reload();
        }}
      />
    </section>
  );
}

type PhaseForm = Record<"name" | "description" | "plannedStart" | "plannedEnd" | "actualStart" | "actualEnd" | "deliverables" | "acceptanceCriteria" | "dependencies" | "blockers" | "notes", string> & {
  status: PhaseStatus;
  progress: number;
  progressCalculated: boolean;
};

function toForm(phase: Phase | null): PhaseForm {
  return {
    name: phase?.name ?? "",
    description: phase?.description ?? "",
    status: phase?.status ?? "PENDING",
    progress: phase?.manualProgress ?? 0,
    progressCalculated: phase?.progressCalculated ?? true,
    plannedStart: toDateInput(phase?.plannedStart ?? null),
    plannedEnd: toDateInput(phase?.plannedEnd ?? null),
    actualStart: toDateInput(phase?.actualStart ?? null),
    actualEnd: toDateInput(phase?.actualEnd ?? null),
    deliverables: phase?.deliverables ?? "",
    acceptanceCriteria: phase?.acceptanceCriteria ?? "",
    dependencies: phase?.dependencies ?? "",
    blockers: phase?.blockers ?? "",
    notes: phase?.notes ?? "",
  };
}

function PhaseDialog({ open, phase, onOpenChange, onSave }: { open: boolean; phase: Phase | null; onOpenChange: (open: boolean) => void; onSave: (input: PhaseInput) => Promise<void> }) {
  const [form, setForm] = useState<PhaseForm>(() => toForm(phase));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setForm(toForm(phase));
      setError(null);
    }
  }, [open, phase]);
  const set = <K extends keyof PhaseForm>(key: K, value: PhaseForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    if (!form.name.trim()) return setError("Give the phase a name.");
    if (form.plannedStart && form.plannedEnd && form.plannedEnd < form.plannedStart) return setError("The planned finish cannot be before the planned start.");
    if (form.actualStart && form.actualEnd && form.actualEnd < form.actualStart) return setError("The actual finish cannot be before the actual start.");
    setBusy(true);
    try {
      await onSave({
        name: form.name.trim(),
        description: orNull(form.description),
        status: form.status,
        progress: form.progress,
        progressCalculated: form.progressCalculated,
        plannedStart: orNull(form.plannedStart),
        plannedEnd: orNull(form.plannedEnd),
        actualStart: orNull(form.actualStart),
        actualEnd: orNull(form.actualEnd),
        deliverables: orNull(form.deliverables),
        acceptanceCriteria: orNull(form.acceptanceCriteria),
        dependencies: orNull(form.dependencies),
        blockers: orNull(form.blockers),
        notes: orNull(form.notes),
      });
      toast.success(phase ? "Phase saved" : "Phase added");
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the phase.");
    } finally {
      setBusy(false);
    }
  };

  const text = (key: keyof PhaseForm, label: string, rows = 2) => (
    <Field id={`phase-${key}`} label={label} className="sm:col-span-2">
      <Textarea id={`phase-${key}`} rows={rows} value={form[key] as string} onChange={(event) => set(key, event.target.value as never)} className="text-xs" />
    </Field>
  );
  const date = (key: "plannedStart" | "plannedEnd" | "actualStart" | "actualEnd", label: string) => (
    <Field id={`phase-${key}`} label={label}>
      <Input id={`phase-${key}`} type="date" value={form[key]} onChange={(event) => set(key, event.target.value)} className="h-9 text-xs" />
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{phase ? `Edit ${phase.name}` : "Add phase"}</DialogTitle>
          <DialogDescription>Starting or completing a phase fills in its actual dates if they are empty.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <Field id="phase-name" label="Name" className="sm:col-span-2">
            <Input id="phase-name" value={form.name} maxLength={150} onChange={(event) => set("name", event.target.value)} className="h-9 text-sm" />
          </Field>
          <Field id="phase-status" label="Status">
            <ChoiceSelect id="phase-status" value={form.status} options={PHASE_STATUSES} labels={PHASE_STATUS_LABELS} onChange={(value) => set("status", value ?? "PENDING")} />
          </Field>
          <Field id="phase-progress" label="Progress">
            <div className="flex h-9 items-center gap-3">
              <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <Switch checked={form.progressCalculated} onCheckedChange={(checked) => set("progressCalculated", checked)} aria-label="Calculate progress from tasks" />
                From tasks
              </label>
              {!form.progressCalculated && (
                <Input aria-label="Manual progress percentage" type="number" min={0} max={100} value={form.progress} onChange={(event) => set("progress", Math.max(0, Math.min(100, Number(event.target.value) || 0)))} className="h-9 w-20 text-xs" />
              )}
            </div>
          </Field>
          {date("plannedStart", "Planned start")}
          {date("plannedEnd", "Planned finish")}
          {date("actualStart", "Actual start")}
          {date("actualEnd", "Actual finish")}
          {text("description", "Description")}
          {text("deliverables", "Deliverables")}
          {text("acceptanceCriteria", "Acceptance criteria")}
          {text("dependencies", "Dependencies", 1)}
          {text("blockers", "Blockers", 1)}
          {text("notes", "Notes")}
          {error && <p className="text-xs text-danger sm:col-span-2">{error}</p>}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save phase"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

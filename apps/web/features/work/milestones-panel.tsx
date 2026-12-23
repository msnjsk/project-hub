"use client";

import { startOfMonth } from "date-fns";
import { AlertTriangle, CalendarDays, CheckCircle2, Flag, List, Pencil, Plus, ShieldAlert, Star, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toDateInput } from "@/features/projects/api";
import { PRIORITIES, PRIORITY_LABELS, PRIORITY_TONES, type Priority } from "@/features/projects/constants";
import { formatDate, formatTimestamp } from "@/features/projects/project-badges";
import { useApi } from "@/hooks/use-api";
import { ApiError } from "@/services/api";

import { milestonesApi, type Criterion, type Milestone, type MilestoneInput } from "./api";
import { MILESTONE_STATUS_LABELS, MILESTONE_STATUS_TONES, MILESTONE_STATUSES, RISK_TONES, type MilestoneStatus } from "./constants";
import { MonthCalendar } from "./month-calendar";

/** Open mandatory criteria from a 409, if that is what the error is. */
function outstandingOf(error: unknown): string[] | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  const details = error.details as { outstandingCriteria?: string[] } | undefined;
  return details?.outstandingCriteria?.length ? details.outstandingCriteria : null;
}

/**
 * Milestones with their acceptance criteria (PRD §3.8). With `projectId` it
 * manages one project's milestones; without, it lists every active project's.
 */
export function MilestonesPanel({ projectId, readOnly = false }: { projectId?: string; readOnly?: boolean }) {
  const [refresh, setRefresh] = useState(0);
  const [view, setView] = useState<"list" | "calendar">("list");
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [editing, setEditing] = useState<Milestone | "new" | null>(null);
  const [override, setOverride] = useState<{ milestone: Milestone; change: MilestoneInput; outstanding: string[] } | null>(null);
  const { data, loading, error } = useApi(`milestones:${projectId ?? "all"}:${refresh}`, () => (projectId ? milestonesApi.forProject(projectId) : milestonesApi.list()));
  const reload = () => setRefresh((value) => value + 1);
  const milestones = data ?? [];
  const hasFinal = milestones.some((milestone) => milestone.isFinal);

  /** Saves a change; a refusal over open criteria opens the override prompt. */
  const save = async (milestone: Milestone, change: MilestoneInput, message: string) => {
    try {
      await milestonesApi.update(milestone.id, change);
      toast.success(message);
      reload();
      return true;
    } catch (err) {
      const outstanding = outstandingOf(err);
      if (outstanding) setOverride({ milestone, change, outstanding });
      else toast.error(err instanceof Error ? err.message : "Could not save the milestone.");
      return false;
    }
  };

  const toggleCriterion = (milestone: Milestone, index: number) => {
    const criteria = milestone.acceptanceCriteria.map((criterion, i) => (i === index ? { ...criterion, done: !criterion.done } : criterion));
    void save(milestone, { acceptanceCriteria: criteria }, criteria[index]!.done ? "Criterion checked" : "Criterion unchecked");
  };

  if (loading && !data) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (error) return <p className="rounded-xl border border-border bg-card p-6 text-xs text-danger">{error.message}</p>;

  return (
    <div className="space-y-4">
      {projectId && !hasFinal && !readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs">
          <span>This project has no final delivery milestone. Add one to track the standard delivery checklist.</span>
          <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" onClick={() => setEditing("new")}><Star className="size-3.5" />Add final milestone</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">{milestones.length} milestone{milestones.length === 1 ? "" : "s"}</p>
        <div className="flex gap-2">
          <div className="flex gap-0.5 rounded-md bg-muted p-0.5" role="group" aria-label="Milestone view">
            {(
              [
                ["list", "List", List],
                ["calendar", "Calendar", CalendarDays],
              ] as const
            ).map(([id, label, Icon]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`inline-flex items-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium ${view === id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"}`}>
                <Icon className="size-3.5" />{label}
              </button>
            ))}
          </div>
          {projectId && !readOnly && <Button size="sm" className="h-8 gap-1.5 text-[11px]" onClick={() => setEditing("new")}><Plus className="size-3.5" />Add milestone</Button>}
        </div>
      </div>

      {view === "calendar" ? (
        <MonthCalendar
          month={month}
          onMonthChange={setMonth}
          label="Milestone calendar"
          items={milestones
            .filter((milestone) => milestone.dueDate)
            .map((milestone) => ({
              id: milestone.id,
              date: milestone.dueDate!,
              content: (
                <span className={`block truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${milestone.risk.level === "overdue" ? "bg-danger/10 text-danger" : MILESTONE_STATUS_TONES[milestone.status]}`} title={`${milestone.project.projectCode} · ${milestone.title}`}>
                  {milestone.isFinal ? "★ " : "◆ "}{milestone.title}
                </span>
              ),
            }))}
        />
      ) : !milestones.length ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <Flag className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-2 text-xs font-medium">No milestones yet</p>
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Milestones">
          {milestones.map((milestone) => {
            const criteria = milestone.acceptanceCriteria;
            const done = criteria.filter((criterion) => criterion.done).length;
            const editable = !readOnly && !milestone.project.archivedAt;
            return (
              <li key={milestone.id} className="rounded-xl border border-border/80 bg-card p-4 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {milestone.isFinal ? <Star className="size-4 fill-warning text-warning" aria-label="Final milestone" /> : <Flag className="size-4 text-muted-foreground" />}
                      <h3 className="text-[13px] font-semibold text-foreground">{milestone.title}</h3>
                      <Pill tone={MILESTONE_STATUS_TONES[milestone.status]}>{MILESTONE_STATUS_LABELS[milestone.status]}</Pill>
                      <Pill tone={PRIORITY_TONES[milestone.priority]}>{PRIORITY_LABELS[milestone.priority]}</Pill>
                      {milestone.risk.level && (
                        <span className={`inline-flex items-center gap-1 text-[10px] font-semibold ${RISK_TONES[milestone.risk.level]}`} title={milestone.risk.reasons.join("; ")}>
                          <AlertTriangle className="size-3" />{milestone.risk.level === "overdue" ? "Overdue" : "At risk"}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {!projectId && (
                        <Link href={`/projects/${milestone.projectId}?tab=milestones`} className="font-medium hover:text-foreground">{milestone.project.projectCode} · {milestone.project.name} · </Link>
                      )}
                      Due {formatDate(milestone.dueDate)} · {milestone.taskCounts.done}/{milestone.taskCounts.total} tasks done
                      {milestone.completedAt && ` · Completed ${formatTimestamp(milestone.completedAt)}`}
                    </p>
                    {milestone.description && <p className="mt-1 text-[12px] text-foreground/80">{milestone.description}</p>}
                    {milestone.overrideReason && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-md bg-warning/10 px-2 py-1.5 text-[11px] text-foreground">
                        <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
                        Completed with open criteria by {milestone.overriddenBy?.name ?? "the owner"} on {formatTimestamp(milestone.overriddenAt)}: {milestone.overrideReason}
                      </p>
                    )}
                  </div>
                  {editable && (
                    <div className="flex gap-1">
                      {milestone.status !== "COMPLETED" && milestone.status !== "CANCELLED" && (
                        <Button size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" onClick={() => void save(milestone, { status: "COMPLETED" }, `"${milestone.title}" completed`)}>
                          <CheckCircle2 className="size-3.5" />Mark complete
                        </Button>
                      )}
                      <Button size="icon" variant="ghost" className="size-8" aria-label={`Edit ${milestone.title}`} onClick={() => setEditing(milestone)}><Pencil className="size-3.5" /></Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-danger hover:text-danger"
                        aria-label={`Delete ${milestone.title}`}
                        onClick={async () => {
                          if (!window.confirm(`Delete the milestone "${milestone.title}"? Its tasks stay, without a milestone.`)) return;
                          try {
                            await milestonesApi.remove(milestone.id);
                            toast.success("Milestone deleted");
                            reload();
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Could not delete the milestone.");
                          }
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
                {criteria.length > 0 && (
                  <div className="mt-3 border-t border-border/60 pt-3">
                    <div className="mb-2 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Acceptance criteria · {done}/{criteria.length}{milestone.outstandingCriteria.length ? ` · ${milestone.outstandingCriteria.length} mandatory open` : ""}</span>
                    </div>
                    <Progress value={(done / criteria.length) * 100} className="mb-2 h-1" />
                    <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2" aria-label={`${milestone.title} acceptance criteria`}>
                      {criteria.map((criterion, index) => (
                        <li key={`${criterion.label}-${index}`}>
                          <label className="flex items-start gap-2 text-xs">
                            <input type="checkbox" className="mt-0.5" checked={criterion.done} disabled={!editable} onChange={() => toggleCriterion(milestone, index)} />
                            <span className={criterion.done ? "text-muted-foreground line-through" : "text-foreground"}>
                              {criterion.label}
                              {criterion.mandatory && !criterion.done && <span className="ml-1 text-[10px] text-danger">required</span>}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {projectId && (
        <MilestoneDialog
          open={editing !== null}
          milestone={editing === "new" ? null : editing}
          suggestFinal={!hasFinal}
          onOpenChange={(open) => !open && setEditing(null)}
          onSave={async (input) => {
            if (editing === "new") await milestonesApi.create(projectId, input);
            else if (editing) await milestonesApi.update(editing.id, input);
            reload();
          }}
          onNeedsOverride={(milestone, change, outstanding) => setOverride({ milestone, change, outstanding })}
        />
      )}

      <OverrideDialog
        state={override}
        onCancel={() => setOverride(null)}
        onConfirm={async (reason) => {
          if (!override) return;
          const ok = await save(override.milestone, { ...override.change, overrideReason: reason }, `"${override.milestone.title}" completed with a recorded override`);
          if (ok) setOverride(null);
        }}
      />
    </div>
  );
}

function OverrideDialog({ state, onCancel, onConfirm }: { state: { milestone: Milestone; outstanding: string[] } | null; onCancel: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  useEffect(() => setReason(""), [state]);
  return (
    <AlertDialog open={state !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2"><ShieldAlert className="size-5 text-warning" />Mandatory criteria are still open</AlertDialogTitle>
          <AlertDialogDescription>
            &ldquo;{state?.milestone.title}&rdquo; cannot be completed until these are done. As the owner you can override, and the reason is kept in the activity history.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="max-h-40 list-disc space-y-0.5 overflow-y-auto rounded-lg border border-border bg-muted/40 py-2 pl-7 pr-3 text-xs" aria-label="Open criteria">
          {state?.outstanding.map((label) => <li key={label}>{label}</li>)}
        </ul>
        <Field id="override-reason" label="Reason for the override">
          <Textarea id="override-reason" rows={3} value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} className="text-xs" />
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it open</AlertDialogCancel>
          <AlertDialogAction
            disabled={reason.trim().length < 5}
            className="bg-warning text-white hover:bg-warning/90"
            onClick={(event) => {
              event.preventDefault();
              void onConfirm(reason.trim());
            }}
          >
            Complete with override
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

type MilestoneForm = { title: string; description: string; dueDate: string; status: MilestoneStatus; priority: Priority; isFinal: boolean; notes: string; criteria: Criterion[] };

function MilestoneDialog({
  open,
  milestone,
  suggestFinal,
  onOpenChange,
  onSave,
  onNeedsOverride,
}: {
  open: boolean;
  milestone: Milestone | null;
  suggestFinal: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (input: MilestoneInput) => Promise<void>;
  onNeedsOverride: (milestone: Milestone, change: MilestoneInput, outstanding: string[]) => void;
}) {
  const initial = (): MilestoneForm => ({
    title: milestone?.title ?? (suggestFinal ? "Final delivery" : ""),
    description: milestone?.description ?? "",
    dueDate: toDateInput(milestone?.dueDate ?? null),
    status: milestone?.status ?? "PENDING",
    priority: milestone?.priority ?? (suggestFinal ? "HIGH" : "MEDIUM"),
    isFinal: milestone?.isFinal ?? suggestFinal,
    notes: milestone?.notes ?? "",
    criteria: milestone?.acceptanceCriteria ?? [],
  });
  const [form, setForm] = useState<MilestoneForm>(initial);
  const [newCriterion, setNewCriterion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setForm(initial());
      setNewCriterion("");
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, milestone?.id]);
  const set = <K extends keyof MilestoneForm>(key: K, value: MilestoneForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    if (!form.title.trim()) return setError("Give the milestone a title.");
    const input: MilestoneInput = {
      title: form.title.trim(),
      description: orNull(form.description),
      dueDate: orNull(form.dueDate),
      status: form.status,
      priority: form.priority,
      isFinal: form.isFinal,
      notes: orNull(form.notes),
      // A new final milestone with no criteria gets the standard checklist from the API.
      ...(form.criteria.length || milestone ? { acceptanceCriteria: form.criteria } : {}),
    };
    setBusy(true);
    try {
      await onSave(input);
      toast.success(milestone ? "Milestone saved" : "Milestone added");
      onOpenChange(false);
    } catch (err) {
      const outstanding = outstandingOf(err);
      if (outstanding && milestone) {
        onOpenChange(false);
        onNeedsOverride(milestone, input, outstanding);
      } else setError(err instanceof Error ? err.message : "Could not save the milestone.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{milestone ? `Edit ${milestone.title}` : "Add milestone"}</DialogTitle>
          <DialogDescription>The final milestone comes with the standard delivery checklist. Mandatory items must be done before it can be completed.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <Field id="milestone-title" label="Title" className="sm:col-span-2">
            <Input id="milestone-title" value={form.title} maxLength={200} onChange={(event) => set("title", event.target.value)} className="h-9 text-sm" />
          </Field>
          <Field id="milestone-due" label="Due date">
            <Input id="milestone-due" type="date" value={form.dueDate} onChange={(event) => set("dueDate", event.target.value)} className="h-9 text-xs" />
          </Field>
          <Field id="milestone-status" label="Status">
            <ChoiceSelect id="milestone-status" value={form.status} options={MILESTONE_STATUSES} labels={MILESTONE_STATUS_LABELS} onChange={(value) => set("status", value ?? "PENDING")} />
          </Field>
          <Field id="milestone-priority" label="Priority">
            <ChoiceSelect id="milestone-priority" value={form.priority} options={PRIORITIES} labels={PRIORITY_LABELS} onChange={(value) => set("priority", value ?? "MEDIUM")} />
          </Field>
          <Field id="milestone-final" label="Final delivery milestone">
            <label className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
              <Switch id="milestone-final" checked={form.isFinal} onCheckedChange={(checked) => set("isFinal", checked)} />
              {form.isFinal ? "Yes" : "No"}
            </label>
          </Field>
          <Field id="milestone-description" label="Description" className="sm:col-span-2">
            <Textarea id="milestone-description" rows={2} value={form.description} onChange={(event) => set("description", event.target.value)} className="text-xs" />
          </Field>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-xs font-medium">Acceptance criteria</p>
            {!form.criteria.length && (
              <p className="text-[11px] text-muted-foreground">{form.isFinal && !milestone ? "The standard delivery checklist will be added." : "None yet."}</p>
            )}
            <ul className="space-y-1">
              {form.criteria.map((criterion, index) => (
                <li key={index} className="flex items-center gap-2 text-xs">
                  <input type="checkbox" aria-label={`Done: ${criterion.label}`} checked={criterion.done} onChange={(event) => set("criteria", form.criteria.map((item, i) => (i === index ? { ...item, done: event.target.checked } : item)))} />
                  <span className="flex-1">{criterion.label}</span>
                  <label className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <input type="checkbox" checked={criterion.mandatory} onChange={(event) => set("criteria", form.criteria.map((item, i) => (i === index ? { ...item, mandatory: event.target.checked } : item)))} />
                    Mandatory
                  </label>
                  <Button type="button" size="icon" variant="ghost" className="size-6" aria-label={`Remove ${criterion.label}`} onClick={() => set("criteria", form.criteria.filter((_, i) => i !== index))}><X className="size-3" /></Button>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Input aria-label="New criterion" placeholder="Add a criterion" value={newCriterion} maxLength={300} onChange={(event) => setNewCriterion(event.target.value)} className="h-8 text-xs" />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-[11px]"
                disabled={!newCriterion.trim()}
                onClick={() => {
                  set("criteria", [...form.criteria, { label: newCriterion.trim(), mandatory: true, done: false }]);
                  setNewCriterion("");
                }}
              >
                Add
              </Button>
            </div>
          </div>
          <Field id="milestone-notes" label="Notes" className="sm:col-span-2">
            <Textarea id="milestone-notes" rows={2} value={form.notes} onChange={(event) => set("notes", event.target.value)} className="text-xs" />
          </Field>
          {error && <p className="text-xs text-danger sm:col-span-2">{error}</p>}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save milestone"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

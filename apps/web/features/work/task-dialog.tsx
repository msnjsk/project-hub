"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { projectsApi, toDateInput } from "@/features/projects/api";
import { PRIORITIES, PRIORITY_LABELS, type Priority } from "@/features/projects/constants";
import { useApi } from "@/hooks/use-api";
import { ApiError } from "@/services/api";

import { milestonesApi, phasesApi, tasksApi, type Task } from "./api";
import { TASK_STATUS_LABELS, TASK_STATUSES, type TaskStatus } from "./constants";

type Form = {
  projectId: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  phaseId: string | null;
  milestoneId: string | null;
  plannedStart: string;
  dueDate: string;
  estimatedHours: string;
  actualHours: string;
  tags: string;
  notes: string;
  completionNotes: string;
  dependsOn: string[];
};

const blank = (projectId: string, defaults: Partial<Form>): Form => ({
  projectId,
  title: "",
  description: "",
  status: "TODO",
  priority: "MEDIUM",
  phaseId: null,
  milestoneId: null,
  plannedStart: "",
  dueDate: "",
  estimatedHours: "",
  actualHours: "",
  tags: "",
  notes: "",
  completionNotes: "",
  dependsOn: [],
  ...defaults,
});

const fromTask = (task: Task): Form => ({
  projectId: task.projectId,
  title: task.title,
  description: task.description ?? "",
  status: task.status,
  priority: task.priority,
  phaseId: task.phaseId,
  milestoneId: task.milestoneId,
  plannedStart: toDateInput(task.plannedStart),
  dueDate: toDateInput(task.dueDate),
  estimatedHours: task.estimatedHours?.toString() ?? "",
  actualHours: task.actualHours?.toString() ?? "",
  tags: task.tags.join(", "),
  notes: task.notes ?? "",
  completionNotes: task.completionNotes ?? "",
  dependsOn: task.dependencies.map((dep) => dep.id),
});

/**
 * Create or edit a task. Without a fixed project the user picks one; the
 * phase, milestone and dependency choices follow the chosen project.
 */
export function TaskDialog({
  open,
  onOpenChange,
  task,
  projectId,
  defaults = {},
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: Task | null;
  projectId?: string;
  defaults?: Partial<Form>;
  onSaved: (task: Task | null) => void;
}) {
  const [form, setForm] = useState<Form>(() => (task ? fromTask(task) : blank(projectId ?? "", defaults)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const editing = Boolean(task);

  useEffect(() => {
    if (!open) return;
    setForm(task ? fromTask(task) : blank(projectId ?? "", defaults));
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task?.id, projectId]);

  const projects = useApi(open && !projectId && !task ? "task-dialog:projects" : null, () => projectsApi.list({ archived: "active", sort: "name", pageSize: 100 }));
  const pid = form.projectId;
  const phases = useApi(open && pid ? `task-dialog:phases:${pid}` : null, () => phasesApi.list(pid));
  const milestones = useApi(open && pid ? `task-dialog:milestones:${pid}` : null, () => milestonesApi.forProject(pid));
  const siblings = useApi(open && pid ? `task-dialog:tasks:${pid}` : null, () => tasksApi.list({ projectId: pid, pageSize: 500, sort: "title" }));

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    const problems: Record<string, string> = {};
    if (!form.projectId) problems.projectId = "Choose a project.";
    if (!form.title.trim()) problems.title = "Give the task a title.";
    if (form.plannedStart && form.dueDate && form.dueDate < form.plannedStart) problems.dueDate = "The due date cannot be before the planned start.";
    for (const key of ["estimatedHours", "actualHours"] as const) {
      if (form[key] && !(Number(form[key]) >= 0)) problems[key] = "Enter hours as a number.";
    }
    setErrors(problems);
    if (Object.keys(problems).length) return;

    const body = {
      phaseId: form.phaseId,
      milestoneId: form.milestoneId,
      title: form.title.trim(),
      description: orNull(form.description),
      status: form.status,
      priority: form.priority,
      plannedStart: orNull(form.plannedStart),
      dueDate: orNull(form.dueDate),
      estimatedHours: form.estimatedHours ? Number(form.estimatedHours) : null,
      actualHours: form.actualHours ? Number(form.actualHours) : null,
      tags: form.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      notes: orNull(form.notes),
      completionNotes: orNull(form.completionNotes),
    };
    setBusy(true);
    try {
      let saved: Task;
      if (task) {
        const sameDeps = task.dependencies.map((dep) => dep.id).sort().join() === [...form.dependsOn].sort().join();
        // Dependencies first, so finishing a task that is now unblocked succeeds.
        if (!sameDeps) await tasksApi.setDependencies(task.id, form.dependsOn);
        saved = await tasksApi.update(task.id, body);
      } else {
        saved = await tasksApi.create({ ...body, projectId: form.projectId, dependsOn: form.dependsOn });
      }
      toast.success(editing ? "Task saved" : `Task "${saved.title}" created`);
      onSaved(saved);
      onOpenChange(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save the task.";
      if (err instanceof ApiError && err.status === 400) {
        const fieldErrors: Record<string, string> = {};
        for (const part of message.split(", ")) {
          const [field, ...rest] = part.split(": ");
          if (field && rest.length) fieldErrors[field] = rest.join(": ");
        }
        setErrors(fieldErrors);
      }
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!task || !window.confirm(`Delete the task "${task.title}"? This cannot be undone.`)) return;
    try {
      await tasksApi.remove(task.id);
      toast.success("Task deleted");
      onSaved(null);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the task.");
    }
  };

  const candidates = (siblings.data?.items ?? []).filter((item) => item.id !== task?.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit task" : "New task"}</DialogTitle>
          <DialogDescription>{editing ? `${task!.project.projectCode} · ${task!.project.name}` : "Tasks belong to a project and can be linked to a phase and a milestone."}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {!projectId && !task && (
            <Field id="task-project" label="Project" error={errors.projectId} className="sm:col-span-2">
              <ChoiceSelect
                id="task-project"
                value={form.projectId || null}
                none="Choose a project"
                options={(projects.data?.items ?? []).map((project) => project.id)}
                labels={(id) => {
                  const project = projects.data?.items.find((item) => item.id === id);
                  return project ? `${project.projectCode} · ${project.name}` : id;
                }}
                onChange={(value) => setForm((current) => ({ ...current, projectId: value ?? "", phaseId: null, milestoneId: null, dependsOn: [] }))}
              />
            </Field>
          )}
          <Field id="task-title" label="Title" error={errors.title} className="sm:col-span-2">
            <Input id="task-title" value={form.title} maxLength={250} onChange={(event) => set("title", event.target.value)} className="h-9 text-sm" autoFocus />
          </Field>
          <Field id="task-status" label="Status">
            <ChoiceSelect id="task-status" value={form.status} options={TASK_STATUSES} labels={TASK_STATUS_LABELS} onChange={(value) => set("status", value ?? "TODO")} />
          </Field>
          <Field id="task-priority" label="Priority">
            <ChoiceSelect id="task-priority" value={form.priority} options={PRIORITIES} labels={PRIORITY_LABELS} onChange={(value) => set("priority", value ?? "MEDIUM")} />
          </Field>
          <Field id="task-phase" label="Phase" error={errors.phaseId}>
            <ChoiceSelect
              id="task-phase"
              value={form.phaseId}
              none="No phase"
              disabled={!pid}
              options={(phases.data ?? []).map((phase) => phase.id)}
              labels={(id) => phases.data?.find((phase) => phase.id === id)?.name ?? "…"}
              onChange={(value) => set("phaseId", value)}
            />
          </Field>
          <Field id="task-milestone" label="Milestone" error={errors.milestoneId}>
            <ChoiceSelect
              id="task-milestone"
              value={form.milestoneId}
              none="No milestone"
              disabled={!pid}
              options={(milestones.data ?? []).map((milestone) => milestone.id)}
              labels={(id) => {
                const milestone = milestones.data?.find((item) => item.id === id);
                return milestone ? `${milestone.title}${milestone.isFinal ? " (final)" : ""}` : "…";
              }}
              onChange={(value) => set("milestoneId", value)}
            />
          </Field>
          <Field id="task-start" label="Planned start">
            <Input id="task-start" type="date" value={form.plannedStart} onChange={(event) => set("plannedStart", event.target.value)} className="h-9 text-xs" />
          </Field>
          <Field id="task-due" label="Due date" error={errors.dueDate}>
            <Input id="task-due" type="date" value={form.dueDate} onChange={(event) => set("dueDate", event.target.value)} className="h-9 text-xs" />
          </Field>
          <Field id="task-estimate" label="Estimated hours" error={errors.estimatedHours}>
            <Input id="task-estimate" inputMode="decimal" value={form.estimatedHours} onChange={(event) => set("estimatedHours", event.target.value)} className="h-9 text-xs" />
          </Field>
          <Field id="task-actual" label="Actual hours" error={errors.actualHours}>
            <Input id="task-actual" inputMode="decimal" value={form.actualHours} onChange={(event) => set("actualHours", event.target.value)} className="h-9 text-xs" />
          </Field>
          <Field id="task-description" label="Description" className="sm:col-span-2">
            <Textarea id="task-description" rows={3} value={form.description} onChange={(event) => set("description", event.target.value)} className="text-xs" />
          </Field>
          <Field id="task-deps" label="Depends on" hint="(must be finished first)" className="sm:col-span-2">
            <div id="task-deps" className="max-h-36 overflow-y-auto rounded-md border border-input p-2">
              {!pid ? (
                <p className="text-[11px] text-muted-foreground">Choose a project first.</p>
              ) : !candidates.length ? (
                <p className="text-[11px] text-muted-foreground">No other tasks in this project yet.</p>
              ) : (
                candidates.map((item) => (
                  <label key={item.id} className="flex items-center gap-2 py-0.5 text-xs">
                    <input
                      type="checkbox"
                      checked={form.dependsOn.includes(item.id)}
                      onChange={(event) => set("dependsOn", event.target.checked ? [...form.dependsOn, item.id] : form.dependsOn.filter((id) => id !== item.id))}
                    />
                    <span className={item.status === "DONE" ? "text-muted-foreground line-through" : ""}>{item.title}</span>
                  </label>
                ))
              )}
            </div>
          </Field>
          <Field id="task-tags" label="Tags" hint="(comma separated)">
            <Input id="task-tags" value={form.tags} onChange={(event) => set("tags", event.target.value)} className="h-9 text-xs" />
          </Field>
          <Field id="task-notes" label="Notes">
            <Input id="task-notes" value={form.notes} onChange={(event) => set("notes", event.target.value)} className="h-9 text-xs" />
          </Field>
          {(form.status === "DONE" || form.completionNotes) && (
            <Field id="task-completion" label="Completion notes" className="sm:col-span-2">
              <Textarea id="task-completion" rows={2} value={form.completionNotes} onChange={(event) => set("completionNotes", event.target.value)} className="text-xs" />
            </Field>
          )}
          <DialogFooter className="sm:col-span-2 sm:justify-between">
            {editing ? (
              <Button type="button" variant="ghost" className="gap-1.5 text-danger hover:text-danger" onClick={() => void remove()}><Trash2 className="size-4" />Delete</Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save task" : "Create task"}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

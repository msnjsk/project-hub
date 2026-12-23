"use client";

import { startOfMonth } from "date-fns";
import { AlertTriangle, CalendarDays, Columns3, Link2, List, Plus, Search } from "lucide-react";
import { useEffect, useState, type DragEvent } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PRIORITIES, PRIORITY_LABELS, PRIORITY_TONES, type Priority } from "@/features/projects/constants";
import { formatDate } from "@/features/projects/project-badges";
import { useApi } from "@/hooks/use-api";

import { tasksApi, type Task, type TaskListParams } from "./api";
import { BOARD_COLUMNS, TASK_STATUS_LABELS, TASK_STATUS_TONES, TASK_STATUSES, type TaskStatus } from "./constants";
import { monthRange, MonthCalendar } from "./month-calendar";
import { TaskDialog } from "./task-dialog";

type View = "board" | "list" | "calendar";
type Due = NonNullable<TaskListParams["due"]> | "all";
const DUE_LABELS: Record<Due, string> = { all: "Any due date", open: "Open tasks", overdue: "Overdue", upcoming: "Due in 14 days", completed: "Completed" };
type Group = "status" | "project" | "none";

/**
 * Task board, list and calendar (PRD §3.7 task views). With `projectId` it
 * shows one project's tasks; without, every active project's.
 */
export function TasksView({ projectId, readOnly = false, initialDue = "all" }: { projectId?: string; readOnly?: boolean; initialDue?: Due }) {
  const [view, setView] = useState<View>("board");
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<TaskStatus | null>(null);
  const [priority, setPriority] = useState<Priority | null>(null);
  const [due, setDue] = useState<Due>(initialDue);
  const [group, setGroup] = useState<Group>(projectId ? "status" : "project");
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [editing, setEditing] = useState<Task | null>(null);
  const [creating, setCreating] = useState<TaskStatus | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [dragging, setDragging] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);

  const range = view === "calendar" ? monthRange(month) : null;
  const params: TaskListParams = {
    projectId,
    search: search || undefined,
    status: status ? [status] : undefined,
    priority: priority ? [priority] : undefined,
    due: due === "all" ? undefined : due,
    from: range?.from,
    to: range?.to,
    sort: "due",
    pageSize: 500,
  };
  const { data, loading, error, setData } = useApi(`tasks:${JSON.stringify(params)}:${refresh}`, () => tasksApi.list(params));
  const summary = useApi(`tasks-summary:${projectId ?? "all"}:${refresh}:${data?.total ?? ""}`, () => tasksApi.summary(projectId));
  const tasks = data?.items ?? [];
  const reload = () => setRefresh((value) => value + 1);

  const move = async (task: Task, next: TaskStatus) => {
    if (task.status === next || !data) return;
    // Show the move straight away; put the card back if the API refuses.
    setData({ ...data, items: data.items.map((item) => (item.id === task.id ? { ...item, status: next } : item)) });
    try {
      const saved = await tasksApi.update(task.id, { status: next });
      setData({ ...data, items: data.items.map((item) => (item.id === task.id ? saved : item)) });
      if (next === "DONE") toast.success(`"${task.title}" done`);
      reload();
    } catch (err) {
      setData(data);
      toast.error(err instanceof Error ? err.message : "Could not move the task.");
    }
  };

  const onDrop = (event: DragEvent, column: TaskStatus) => {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/task-id");
    const task = tasks.find((item) => item.id === id);
    setDragging(null);
    if (task) void move(task, column);
  };

  return (
    <div>
      {summary.data && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ["Open", summary.data.open, "open", ""],
              ["Overdue", summary.data.overdue, "overdue", summary.data.overdue ? "text-danger" : ""],
              ["Due in 14 days", summary.data.upcoming, "upcoming", ""],
              ["Done", summary.data.byStatus.DONE ?? 0, "completed", "text-success"],
            ] as const
          ).map(([label, value, filter, tone]) => (
            <button
              key={label}
              type="button"
              onClick={() => setDue(due === filter ? "all" : filter)}
              aria-pressed={due === filter}
              className={`rounded-xl border bg-card p-3 text-left shadow-xs transition-colors ${due === filter ? "border-primary" : "border-border/80 hover:border-primary/40"}`}
            >
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</p>
              <p className={`mt-1 text-xl font-semibold tracking-tight ${tone}`}>{value}</p>
            </button>
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search tasks" placeholder="Search tasks…" value={input} onChange={(event) => setInput(event.target.value)} className="h-9 pl-8 text-xs" />
        </div>
        <ChoiceSelect ariaLabel="Filter by status" value={status} none="All statuses" options={TASK_STATUSES} labels={TASK_STATUS_LABELS} onChange={setStatus} className="h-9 w-36 text-xs" />
        <ChoiceSelect ariaLabel="Filter by priority" value={priority} none="All priorities" options={PRIORITIES} labels={PRIORITY_LABELS} onChange={setPriority} className="h-9 w-36 text-xs" />
        <ChoiceSelect ariaLabel="Filter by due date" value={due} options={Object.keys(DUE_LABELS) as Due[]} labels={DUE_LABELS} onChange={(value) => setDue(value ?? "all")} className="h-9 w-36 text-xs" />
        {view === "list" && (
          <ChoiceSelect
            ariaLabel="Group by"
            value={group}
            options={projectId ? (["status", "none"] as Group[]) : (["project", "status", "none"] as Group[])}
            labels={{ status: "Group by status", project: "Group by project", none: "No grouping" }}
            onChange={(value) => setGroup(value ?? "none")}
            className="h-9 w-40 text-xs"
          />
        )}
        <div className="flex gap-0.5 rounded-md bg-muted p-0.5" role="group" aria-label="Task view">
          {(
            [
              ["board", "Board", Columns3],
              ["list", "List", List],
              ["calendar", "Calendar", CalendarDays],
            ] as const
          ).map(([id, label, Icon]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`inline-flex items-center gap-1 rounded px-2 py-1.5 text-[11px] font-medium ${view === id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"}`}>
              <Icon className="size-3.5" />{label}
            </button>
          ))}
        </div>
        {!readOnly && <Button size="sm" className="h-9 gap-1.5 text-[11px]" onClick={() => setCreating("TODO")}><Plus className="size-3.5" />New task</Button>}
      </div>

      {loading && !data ? (
        <div className="grid gap-3 md:grid-cols-3"><Skeleton className="h-48" /><Skeleton className="h-48" /><Skeleton className="h-48" /></div>
      ) : error ? (
        <p className="rounded-xl border border-border bg-card p-6 text-xs text-danger">{error.message}</p>
      ) : view === "board" ? (
        <div className="flex gap-3 overflow-x-auto pb-2" aria-label="Task board">
          {BOARD_COLUMNS.filter((column) => !status || column === status).map((column) => {
            const columnTasks = tasks.filter((task) => task.status === column);
            return (
              <section
                key={column}
                aria-label={`${TASK_STATUS_LABELS[column]} column`}
                onDragOver={(event) => !readOnly && event.preventDefault()}
                onDrop={(event) => !readOnly && onDrop(event, column)}
                className={`flex w-64 shrink-0 flex-col rounded-xl border bg-muted/30 ${dragging ? "border-dashed border-primary/40" : "border-border/70"}`}
              >
                <header className="flex items-center justify-between px-3 py-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{TASK_STATUS_LABELS[column]}</h3>
                  <span className="rounded-full bg-background px-1.5 text-[10px] font-semibold text-muted-foreground">{columnTasks.length}</span>
                </header>
                <ul className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
                  {columnTasks.map((task) => (
                    <li
                      key={task.id}
                      draggable={!readOnly}
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/task-id", task.id);
                        setDragging(task.id);
                      }}
                      onDragEnd={() => setDragging(null)}
                    >
                      <TaskCard task={task} showProject={!projectId} onOpen={() => setEditing(task)} onMove={readOnly ? undefined : (next) => void move(task, next)} />
                    </li>
                  ))}
                </ul>
                {!readOnly && (
                  <button type="button" onClick={() => setCreating(column)} className="mx-2 mb-2 rounded-md py-1 text-[11px] text-muted-foreground hover:bg-background hover:text-foreground">
                    + Add task
                  </button>
                )}
              </section>
            );
          })}
        </div>
      ) : view === "list" ? (
        <TaskTable tasks={tasks} group={group} showProject={!projectId} onOpen={setEditing} />
      ) : (
        <MonthCalendar
          month={month}
          onMonthChange={setMonth}
          label="Task calendar"
          items={tasks
            .filter((task) => task.dueDate)
            .map((task) => ({
              id: task.id,
              date: task.dueDate!,
              content: (
                <button type="button" onClick={() => setEditing(task)} className={`block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium ${task.overdue ? "bg-danger/10 text-danger" : TASK_STATUS_TONES[task.status]}`} title={task.title}>
                  {task.title}
                </button>
              ),
            }))}
        />
      )}

      <TaskDialog
        open={creating !== null || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(null);
            setEditing(null);
          }
        }}
        task={editing}
        projectId={projectId}
        defaults={creating ? { status: creating } : {}}
        onSaved={() => reload()}
      />
    </div>
  );
}

function DueLabel({ task }: { task: Task }) {
  if (!task.dueDate) return null;
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] ${task.overdue ? "font-semibold text-danger" : "text-muted-foreground"}`}>
      {task.overdue && <AlertTriangle className="size-3" />}
      {task.overdue ? "Overdue · " : "Due "}
      {formatDate(task.dueDate, "d MMM")}
    </span>
  );
}

function TaskCard({ task, showProject, onOpen, onMove }: { task: Task; showProject: boolean; onOpen: () => void; onMove?: (status: TaskStatus) => void }) {
  return (
    <article className={`rounded-lg border bg-card p-2.5 shadow-xs ${task.overdue ? "border-danger/40" : "border-border/80"}`}>
      <button type="button" onClick={onOpen} className="block w-full text-left text-[12px] font-medium leading-snug text-foreground hover:text-primary">
        {task.title}
      </button>
      {showProject && <p className="mt-0.5 text-[10px] text-muted-foreground">{task.project.projectCode}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Pill tone={PRIORITY_TONES[task.priority]}>{PRIORITY_LABELS[task.priority]}</Pill>
        {task.milestone && <Pill tone="bg-muted text-muted-foreground">{task.milestone.isFinal ? "★ " : ""}{task.milestone.title}</Pill>}
        <DueLabel task={task} />
      </div>
      {task.blockedBy.length > 0 && task.status !== "DONE" && (
        <p className="mt-1.5 flex items-center gap-1 text-[10px] text-warning" title={`Waiting for: ${task.blockedBy.join(", ")}`}>
          <Link2 className="size-3" />Waiting for {task.blockedBy.length} task{task.blockedBy.length === 1 ? "" : "s"}
        </p>
      )}
      {onMove && (
        <select
          aria-label={`Move "${task.title}"`}
          value={task.status}
          onChange={(event) => onMove(event.target.value as TaskStatus)}
          className="mt-2 w-full rounded border border-border bg-background px-1 py-0.5 text-[10px] text-muted-foreground"
        >
          {TASK_STATUSES.map((value) => <option key={value} value={value}>{TASK_STATUS_LABELS[value]}</option>)}
        </select>
      )}
    </article>
  );
}

function TaskTable({ tasks, group, showProject, onOpen }: { tasks: Task[]; group: Group; showProject: boolean; onOpen: (task: Task) => void }) {
  if (!tasks.length) return <p className="rounded-xl border border-dashed border-border p-10 text-center text-xs text-muted-foreground">No tasks match these filters.</p>;
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    const key = group === "status" ? TASK_STATUS_LABELS[task.status] : group === "project" ? `${task.project.projectCode} · ${task.project.name}` : "All tasks";
    groups.set(key, [...(groups.get(key) ?? []), task]);
  }
  const ordered = group === "status" ? [...groups.entries()].sort((a, b) => TASK_STATUSES.findIndex((s) => TASK_STATUS_LABELS[s] === a[0]) - TASK_STATUSES.findIndex((s) => TASK_STATUS_LABELS[s] === b[0])) : [...groups.entries()];
  return (
    <div className="space-y-4">
      {ordered.map(([label, items]) => (
        <section key={label} className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs">
          {group !== "none" && <h3 className="border-b border-border/70 bg-muted/30 px-4 py-2 text-[11px] font-semibold text-foreground">{label} <span className="text-muted-foreground">({items.length})</span></h3>}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr className="border-b border-border/70">
                  <th className="px-4 py-2 font-semibold">Task</th>
                  {showProject && group !== "project" && <th className="px-3 py-2 font-semibold">Project</th>}
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Priority</th>
                  <th className="px-3 py-2 font-semibold">Phase / milestone</th>
                  <th className="px-3 py-2 font-semibold">Due</th>
                  <th className="px-3 py-2 font-semibold">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {items.map((task) => (
                  <tr key={task.id} className="hover:bg-muted/30">
                    <td className="px-4 py-2">
                      <button type="button" onClick={() => onOpen(task)} className="font-medium text-foreground hover:text-primary hover:underline">{task.title}</button>
                      {task.blockedBy.length > 0 && task.status !== "DONE" && <span className="ml-2 text-[10px] text-warning">waiting for {task.blockedBy.length}</span>}
                    </td>
                    {showProject && group !== "project" && <td className="px-3 py-2 text-muted-foreground">{task.project.projectCode}</td>}
                    <td className="px-3 py-2"><Pill tone={TASK_STATUS_TONES[task.status]}>{TASK_STATUS_LABELS[task.status]}</Pill></td>
                    <td className="px-3 py-2"><Pill tone={PRIORITY_TONES[task.priority]}>{PRIORITY_LABELS[task.priority]}</Pill></td>
                    <td className="px-3 py-2 text-muted-foreground">{[task.phase?.name, task.milestone?.title].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-3 py-2">{task.dueDate ? <DueLabel task={task} /> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2 text-muted-foreground">{task.actualHours ?? 0}{task.estimatedHours !== null ? ` / ${task.estimatedHours}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}

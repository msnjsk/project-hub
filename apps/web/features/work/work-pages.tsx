"use client";

import { MilestonesPanel } from "./milestones-panel";
import { RoadmapView } from "./roadmap-view";
import { TasksView } from "./tasks-view";

function PageHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className="mb-5">
      <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-foreground">{title}</h1>
      <p className="mt-1 text-xs text-muted-foreground">{description}</p>
    </header>
  );
}

const DUE_FILTERS = ["open", "overdue", "upcoming", "completed"] as const;

/** `due` comes from the URL, e.g. /tasks?due=overdue from a dashboard alert. */
export function TasksPage({ due }: { due?: string | undefined }) {
  const initialDue = DUE_FILTERS.find((value) => value === due) ?? "all";
  return (
    <div>
      <PageHeader title="Tasks" description="Every active project's tasks. Drag cards between columns, or use the menu on each card to move it." />
      <TasksView key={initialDue} initialDue={initialDue} />
    </div>
  );
}

export function RoadmapPage() {
  return (
    <div>
      <PageHeader title="Roadmap" description="Planned and actual delivery across active projects, with overdue and at-risk work marked." />
      <RoadmapView />
    </div>
  );
}

export function MilestonesPage() {
  return (
    <div>
      <PageHeader title="Milestones" description="Delivery points across active projects. Add milestones from a project's Milestones tab." />
      <MilestonesPanel />
    </div>
  );
}

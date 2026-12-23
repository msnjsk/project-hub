import type { Metadata } from "next";

import { TasksPage } from "@/features/work/work-pages";

export const metadata: Metadata = { title: "Tasks" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { due } = await searchParams;
  return <TasksPage due={typeof due === "string" ? due : undefined} />;
}

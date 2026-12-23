import type { Metadata } from "next";
import { Suspense } from "react";

import { ProjectWorkspace } from "@/features/projects/project-workspace";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <ProjectWorkspace id={id} />
    </Suspense>
  );
}

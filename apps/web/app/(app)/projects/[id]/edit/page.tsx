import type { Metadata } from "next";

import { EditProjectPage } from "@/features/projects/project-form-pages";

export const metadata: Metadata = { title: "Edit project" };

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditProjectPage id={id} />;
}

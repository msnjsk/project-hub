import type { Metadata } from "next";

import { CreateProjectPage } from "@/features/projects/project-form-pages";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return <CreateProjectPage />;
}

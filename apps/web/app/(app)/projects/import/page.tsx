import type { Metadata } from "next";

import { ImportProjectsPage } from "@/features/imports/import-page";

export const metadata: Metadata = { title: "Import projects" };

export default function ImportPage() {
  return <ImportProjectsPage />;
}

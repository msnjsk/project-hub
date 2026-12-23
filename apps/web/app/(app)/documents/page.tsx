import type { Metadata } from "next";

import { DocumentSearch } from "@/features/documents/document-search";

export const metadata: Metadata = { title: "Technical documents" };

export default function DocumentsPage() {
  return <DocumentSearch />;
}

import type { Metadata } from "next";

import { DocumentPage } from "@/features/documents/document-page";

export const metadata: Metadata = { title: "Document" };

export default async function DocumentRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DocumentPage id={id} />;
}

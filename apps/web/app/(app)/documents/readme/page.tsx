import type { Metadata } from "next";

import { ReadmeRepository } from "@/features/documents/readme-repository";

export const metadata: Metadata = { title: "README repository" };

export default function ReadmeRepositoryPage() {
  return <ReadmeRepository />;
}

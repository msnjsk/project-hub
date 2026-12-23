import type { Metadata } from "next";

import { RoadmapPage } from "@/features/work/work-pages";

export const metadata: Metadata = { title: "Roadmap" };

export default function Page() {
  return <RoadmapPage />;
}

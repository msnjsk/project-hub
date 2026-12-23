import type { Metadata } from "next";

import { MilestonesPage } from "@/features/work/work-pages";

export const metadata: Metadata = { title: "Milestones" };

export default function Page() {
  return <MilestonesPage />;
}

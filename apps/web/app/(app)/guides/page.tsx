import type { Metadata } from "next";

import { GuidesPage } from "@/features/delivery/delivery-pages";

export const metadata: Metadata = { title: "Build & deployment guides" };

export default function Page() {
  return <GuidesPage />;
}

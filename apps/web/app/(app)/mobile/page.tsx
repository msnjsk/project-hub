import type { Metadata } from "next";

import { MobileAppsPage } from "@/features/delivery/delivery-pages";

export const metadata: Metadata = { title: "Mobile apps" };

export default function Page() {
  return <MobileAppsPage />;
}

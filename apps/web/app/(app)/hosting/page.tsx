import type { Metadata } from "next";
import { Suspense } from "react";

import { HostingPage } from "@/features/infrastructure/hosting-page";

export const metadata: Metadata = { title: "Hosting & servers" };

export default function Page() {
  return (
    <Suspense>
      <HostingPage />
    </Suspense>
  );
}

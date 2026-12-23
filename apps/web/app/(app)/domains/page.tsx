import type { Metadata } from "next";
import { Suspense } from "react";

import { DomainsPage } from "@/features/infrastructure/domains-page";

export const metadata: Metadata = { title: "Domains & SSL" };

export default function Page() {
  return (
    <Suspense>
      <DomainsPage />
    </Suspense>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";

import { RenewalsPage } from "@/features/infrastructure/renewals-page";

export const metadata: Metadata = { title: "Renewals" };

export default function Page() {
  return (
    <Suspense>
      <RenewalsPage />
    </Suspense>
  );
}

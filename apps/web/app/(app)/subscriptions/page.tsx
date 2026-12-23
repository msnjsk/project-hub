import type { Metadata } from "next";
import { Suspense } from "react";

import { SubscriptionsPage } from "@/features/finance/subscriptions-page";

export const metadata: Metadata = { title: "Subscriptions" };

export default function Page() {
  return (
    <Suspense>
      <SubscriptionsPage />
    </Suspense>
  );
}

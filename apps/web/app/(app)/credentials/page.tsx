import type { Metadata } from "next";
import { Suspense } from "react";

import { CredentialsPage } from "@/features/infrastructure/credentials-page";

export const metadata: Metadata = { title: "Credentials vault" };

export default function Page() {
  return (
    <Suspense>
      <CredentialsPage />
    </Suspense>
  );
}

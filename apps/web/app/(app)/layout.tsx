import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/AppShell";
import { SessionProvider } from "@/features/auth/session-provider";

/** Every page in this group requires a session and shares the sidebar and top bar. */
export default function SignedInLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}

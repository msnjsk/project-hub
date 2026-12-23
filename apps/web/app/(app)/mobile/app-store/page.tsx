import type { Metadata } from "next";

import { StoreReleasesPage } from "@/features/delivery/delivery-pages";

export const metadata: Metadata = { title: "App Store releases" };

export default function Page() {
  return <StoreReleasesPage platform="IOS" />;
}

import type { Metadata } from "next";

import { Dashboard } from "@/features/dashboard/dashboard";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Monitor projects, tasks, milestones, infrastructure, subscriptions, and company operations from one dashboard.",
};

export default function DashboardPage() {
  return <Dashboard />;
}

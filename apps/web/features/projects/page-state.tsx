import Link from "next/link";

import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/services/api";

/** Loading skeleton, or a not-found / error message, for a page whose data has not arrived. */
export function PageState({ loading, error }: { loading: boolean; error: Error | null }) {
  if (loading || !error) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }
  const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400);
  return (
    <div className="rounded-xl border border-border/80 bg-card p-8 text-center">
      <p className="text-sm font-semibold text-foreground">{notFound ? "Project not found" : "Could not load the project"}</p>
      <p className="mt-1 text-xs text-muted-foreground">{notFound ? "It may have been removed, or the link is wrong." : error.message}</p>
      <Link href="/projects" className="mt-4 inline-block text-xs font-medium text-primary hover:underline">Back to all projects</Link>
    </div>
  );
}

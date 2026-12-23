/**
 * Shown in the content area straight away while the next page loads
 * (Next.js route loading UI). The sidebar and top bar stay in place.
 */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse">
      <span className="sr-only">Loading page…</span>
      <div className="mb-6 space-y-2">
        <div className="h-6 w-56 rounded-md bg-muted" />
        <div className="h-3 w-96 max-w-full rounded bg-muted/70" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-24 rounded-xl border border-border/60 bg-card" />
        ))}
      </div>
      <div className="mt-5 space-y-3 rounded-xl border border-border/60 bg-card p-5">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="h-4 rounded bg-muted/70" style={{ width: `${90 - index * 8}%` }} />
        ))}
      </div>
    </div>
  );
}

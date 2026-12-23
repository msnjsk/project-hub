"use client";

import { Loader2 } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Thin progress bar at the top of the window. It starts the moment an
 * in-app link is clicked and finishes when the new URL has rendered, so a
 * slow navigation never looks like nothing happened.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [progress, setProgress] = useState<number | null>(null);
  const timers = useRef<number[]>([]);

  const clear = () => {
    // clearTimeout also clears intervals: they share one id pool.
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  };

  // Start on clicks that lead to another page of this app.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor || !anchor.href || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith("/api/")) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;

      clear();
      setProgress(8);
      // Creep towards 90% while waiting; the last stretch happens on arrival.
      timers.current.push(window.setInterval(() => setProgress((value) => (value === null ? value : Math.min(90, value + (90 - value) * 0.08))), 200));
      // Never leave the bar hanging if the navigation is cancelled.
      timers.current.push(window.setTimeout(() => finish(), 15_000));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = () => {
    clear();
    setProgress((value) => (value === null ? null : 100));
    timers.current.push(window.setTimeout(() => setProgress(null), 250));
  };

  // The URL changed: the new page is rendering.
  useEffect(() => {
    finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  useEffect(() => clear, []);

  if (progress === null) return null;
  const done = progress >= 100;
  return (
    <>
      <div role="progressbar" aria-label="Loading page" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]">
        <div className="h-full bg-primary shadow-[0_0_10px_var(--primary)] transition-[width,opacity] duration-200 ease-out" style={{ width: `${progress}%`, opacity: done ? 0 : 1 }} />
      </div>
      <div
        aria-hidden
        className={`pointer-events-none fixed left-1/2 top-3 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-card/95 px-3 py-1.5 text-[11px] font-medium text-foreground shadow-md backdrop-blur transition-opacity duration-200 ${done ? "opacity-0" : "opacity-100"}`}
      >
        <Loader2 className="size-3.5 animate-spin text-primary" />
        Loading…
      </div>
    </>
  );
}

"use client";

import { Bell, CircleAlert, Info, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { useApi } from "@/hooks/use-api";
import { apiFetch } from "@/services/api";

type Alert = { level: "danger" | "warning" | "info"; title: string; detail: string; href: string };

const ICONS = {
  danger: { icon: CircleAlert, tone: "bg-danger/10 text-danger" },
  warning: { icon: TriangleAlert, tone: "bg-warning/10 text-warning" },
  info: { icon: Info, tone: "bg-primary/10 text-primary" },
} as const;

/**
 * Bell menu with the same live alerts as the dashboard: off-track projects,
 * overdue work, failed deployments, renewals and backup problems.
 */
export function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  // Loaded with the page for the badge, refreshed each time the menu opens.
  const [version, setVersion] = useState(0);
  const alerts = useApi(`notifications:${version}`, () => apiFetch<{ alerts: Alert[] }>("/dashboard").then((data) => data.alerts));
  useEffect(() => {
    if (open) setVersion((value) => value + 1);
  }, [open]);

  const items = alerts.data ?? [];
  const urgent = items.filter((item) => item.level !== "info").length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Button variant="ghost" size="icon" className="relative size-8 text-muted-foreground" aria-label={urgent ? `Notifications, ${urgent} need attention` : "Notifications"} onClick={() => setOpen((value) => !value)}>
          <Bell className="size-[17px]" />
          {urgent > 0 && <span className="absolute right-1 top-1 size-2 rounded-full border-2 border-card bg-danger" />}
        </Button>
      </PopoverAnchor>
      <PopoverContent align="end" className="w-[330px] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="text-xs font-semibold text-foreground">Notifications</p>
            <p className="mt-0.5 text-[9px] text-muted-foreground">Live alerts from projects, renewals and backups</p>
          </div>
          {urgent > 0 && <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[9px] font-semibold text-danger">{urgent} need attention</span>}
        </div>
        <div className="max-h-[360px] divide-y divide-border/70 overflow-y-auto">
          {alerts.error && !alerts.data ? (
            <p className="px-4 py-6 text-center text-[11px] text-muted-foreground">Notifications could not load.</p>
          ) : !alerts.data ? (
            <p className="px-4 py-6 text-center text-[11px] text-muted-foreground">Loading…</p>
          ) : !items.length ? (
            <p className="px-4 py-6 text-center text-[11px] text-muted-foreground">You&apos;re all caught up.</p>
          ) : (
            items.map((item) => {
              const { icon: Icon, tone } = ICONS[item.level];
              return (
                <Link key={`${item.title}:${item.href}`} href={item.href} onClick={() => setOpen(false)} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40">
                  <span className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${tone}`}><Icon className="size-4" /></span>
                  <span className="min-w-0">
                    <span className="block text-[10px] font-semibold text-foreground">{item.title}</span>
                    {item.detail && <span className="mt-1 block truncate text-[9px] text-muted-foreground">{item.detail}</span>}
                  </span>
                </Link>
              );
            })
          )}
        </div>
        <Link href="/" onClick={() => setOpen(false)} className="block w-full border-t border-border px-4 py-2.5 text-center text-[10px] font-medium text-primary hover:bg-muted/40">Open dashboard</Link>
      </PopoverContent>
    </Popover>
  );
}

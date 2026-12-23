"use client";

import { BellRing, Save } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi } from "@/hooks/use-api";

import { renewalsApi, type Renewal, type RenewalKind } from "./api";
import { RENEWAL_KIND_LABELS } from "./constants";
import { EmptyState, formatDay, formatMoney, PageHeader, reportError, StatCard } from "./shared";

const RANGES = ["30", "60", "90", "180", "365"] as const;

export function RenewalsPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]>("90");
  const [kind, setKind] = useState<RenewalKind | null>(null);
  const [version, setVersion] = useState(0);
  const renewals = useApi(`renewals:${range}:${version}`, () => renewalsApi.upcoming(Number(range)));
  const items = (renewals.data?.items ?? []).filter((item) => !kind || item.kind === kind);
  const expired = items.filter((item) => item.state === "expired");
  const due = items.filter((item) => item.state === "due");

  return (
    <div>
      <PageHeader title="Renewals" description="Hosting, SSL certificates, domains and subscriptions that renew or expire soon, grouped by reminder window." />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Overdue" value={renewals.data?.counts.expired ?? "—"} tone="text-danger" hint="Past the renewal or expiry date" />
        <StatCard label={`Due in ${range} days`} value={renewals.data?.counts.due ?? "—"} tone="text-warning" />
        {(renewals.data?.reminderDays ?? []).slice(-2).map((limit) => (
          <StatCard key={limit} label={`Within ${limit} days`} value={Object.entries(renewals.data!.counts.byReminder).filter(([key]) => Number(key) <= limit).reduce((sum, [, count]) => sum + count, 0)} />
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ChoiceSelect ariaLabel="Window" className="h-9 w-36 text-xs" value={range} onChange={(value) => setRange(value ?? "90")} options={RANGES} labels={(value) => `Next ${value} days`} />
        <ChoiceSelect ariaLabel="Type" className="h-9 w-44 text-xs" value={kind} onChange={setKind} options={Object.keys(RENEWAL_KIND_LABELS) as RenewalKind[]} labels={RENEWAL_KIND_LABELS} none="Everything" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <div className="space-y-5">
          {renewals.loading && !renewals.data ? (
            <p className="text-xs text-muted-foreground">Loading renewals…</p>
          ) : !items.length ? (
            <EmptyState title="Nothing renews in this window">Renewal dates come from hosting accounts, services, domains and subscriptions.</EmptyState>
          ) : (
            <>
              {expired.length > 0 && <RenewalList title="Overdue" items={expired} />}
              {due.length > 0 && <RenewalList title="Coming up" items={due} />}
            </>
          )}
        </div>
        <ReminderSettings onSaved={() => setVersion((value) => value + 1)} />
      </div>
    </div>
  );
}

export function RenewalList({ title, items }: { title: string; items: Renewal[] }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      <ul className="divide-y divide-border rounded-xl border border-border bg-card">
        {items.map((item) => (
          <li key={`${item.kind}:${item.id}:${item.date}`} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-xs">
            <div className="min-w-0 flex-1">
              <Link href={item.href} className="font-semibold text-foreground hover:underline">{item.name}</Link>
              <p className="text-[11px] text-muted-foreground">
                {RENEWAL_KIND_LABELS[item.kind]}
                {item.detail ? ` · ${item.detail}` : ""}
                {item.autoRenew ? " · auto-renew" : ""}
              </p>
            </div>
            <span className="text-muted-foreground">{formatMoney(item.cost, item.currency)}</span>
            <span className="w-24 text-right">{formatDay(item.date)}</span>
            {item.state === "expired" ? (
              <Pill tone="bg-danger/10 text-danger">{-item.daysLeft}d overdue</Pill>
            ) : (
              <Pill tone={item.reminder ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"}>{item.daysLeft === 0 ? "Today" : `${item.daysLeft}d`}</Pill>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReminderSettings({ onSaved }: { onSaved: () => void }) {
  const settings = useApi("renewals:reminders", renewalsApi.reminders);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (settings.data) setText(settings.data.days.join(", "));
  }, [settings.data]);

  const save = async () => {
    const days = text.split(/[,\s]+/).filter(Boolean).map(Number);
    if (!days.length || days.some((day) => !Number.isInteger(day) || day < 1 || day > 365)) {
      toast.error("Enter whole numbers of days between 1 and 365, e.g. 30, 15, 7.");
      return;
    }
    setBusy(true);
    try {
      const saved = await renewalsApi.setReminders(days);
      setText(saved.days.join(", "));
      toast.success("Reminder windows saved");
      onSaved();
    } catch (err) {
      reportError(err, "Could not save the reminder windows.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="h-fit rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <BellRing className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">Reminder windows</h2>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Days before a renewal when it is flagged. Default: {settings.data?.defaults.join(", ") ?? "30, 15, 7"}.</p>
      <div className="mt-3 flex gap-2">
        <Input aria-label="Reminder days" className="h-9 text-xs" value={text} onChange={(event) => setText(event.target.value)} />
        <Button size="sm" className="h-9" disabled={busy} onClick={() => void save()}>
          <Save className="h-3.5 w-3.5" />
          <span className="sr-only">Save</span>
        </Button>
      </div>
    </aside>
  );
}

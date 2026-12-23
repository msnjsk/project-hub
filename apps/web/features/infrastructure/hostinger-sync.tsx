"use client";

import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiFetch } from "@/services/api";

type FieldValue = string | number | boolean | null;
type PlanItem = {
  ref: string;
  kind: "account" | "service" | "domain";
  action: "create" | "update" | "unchanged";
  label: string;
  detail: string;
  existingId: string | null;
  changes: { field: string; from: FieldValue; to: FieldValue }[];
};
type Preview = { items: PlanItem[]; warnings: string[]; fetchedAt: string; summary: { create: number; update: number; unchanged: number } };
type SyncResult = {
  summary: { created: number; updated: number; unchanged: number; skipped: number; failed: number };
  results: { ref: string; label: string; outcome: string; error?: string }[];
  warnings: string[];
};
type Status = { configured: boolean; lastSync: { at: string; summary: string } | null };

export const hostingerApi = {
  status: () => apiFetch<Status>("/integrations/hostinger/status"),
  preview: () => apiFetch<Preview>("/integrations/hostinger/preview", { method: "POST" }),
  sync: (exclude: string[]) => apiFetch<SyncResult>("/integrations/hostinger/sync", { method: "POST", body: JSON.stringify({ exclude }) }),
};

const FIELD_LABELS: Record<string, string> = {
  provider: "Provider",
  accountName: "Account name",
  accountIdentifier: "Customer ID",
  accountRef: "Account",
  serviceRef: "Points to",
  projectId: "Project",
  name: "Name",
  serviceType: "Type",
  domain: "Domain",
  serverIp: "IP address",
  operatingSystem: "OS",
  cpu: "CPU",
  ram: "RAM",
  storage: "Storage",
  status: "Status",
  renewalDate: "Renews",
  cost: "Cost",
  currency: "Currency",
  billingCycle: "Billing",
  registrar: "Registrar",
  registeredOn: "Registered",
  expiryDate: "Expires",
  autoRenew: "Auto-renew",
  dnsProvider: "DNS",
  renewalCost: "Renewal cost",
};
/** Link fields hold internal references; show that a link will be made, not the reference. */
const LINKS = new Set(["accountRef", "serviceRef", "projectId"]);
const GROUPS: { kind: PlanItem["kind"]; title: string }[] = [
  { kind: "account", title: "Account" },
  { kind: "service", title: "Servers, hosting and email" },
  { kind: "domain", title: "Domains" },
];

function show(field: string, value: FieldValue) {
  if (value === null) return "—";
  if (LINKS.has(field)) return "linked";
  if (typeof value === "boolean") return value ? "on" : "off";
  const text = String(value);
  // Enum values such as SEMI_ANNUAL or SHARED_HOSTING read as "Semi annual", "Shared hosting".
  return /^[A-Z_]+$/.test(text) ? text[0] + text.slice(1).toLowerCase().replace(/_/g, " ") : text;
}

/** "Sync from Hostinger" button with its preview and result dialog. */
export function HostingerSyncButton({ onSynced }: { onSynced: () => void }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);

  const start = async () => {
    setOpen(true);
    setPreview(null);
    setResult(null);
    setLoading(true);
    try {
      const current = await hostingerApi.status();
      setStatus(current);
      if (!current.configured) return;
      const plan = await hostingerApi.preview();
      setPreview(plan);
      setSelected(new Set(plan.items.filter((item) => item.action !== "unchanged").map((item) => item.ref)));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Hostinger could not be read.");
      setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const apply = async () => {
    if (!preview) return;
    setSyncing(true);
    try {
      const exclude = preview.items.filter((item) => item.action !== "unchanged" && !selected.has(item.ref)).map((item) => item.ref);
      const outcome = await hostingerApi.sync(exclude);
      setResult(outcome);
      const { created, updated, failed } = outcome.summary;
      if (failed) toast.error(`${failed} item${failed === 1 ? "" : "s"} could not be saved.`);
      else toast.success(`Hostinger sync done: ${created} added, ${updated} updated`);
      onSynced();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The sync failed.");
    } finally {
      setSyncing(false);
    }
  };

  const pending = preview?.items.filter((item) => item.action !== "unchanged") ?? [];
  const chosen = pending.filter((item) => selected.has(item.ref)).length;

  return (
    <>
      <Button variant="outline" size="sm" onClick={start}>
        <RefreshCw className="mr-1 h-3.5 w-3.5" /> Sync from Hostinger
      </Button>
      <Dialog open={open} onOpenChange={(next) => !syncing && setOpen(next)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Sync from Hostinger</DialogTitle>
            <DialogDescription>
              Reads your VPS servers, web hosting plans, business email, domains and subscriptions from the Hostinger API and adds or updates them here. Nothing is changed on Hostinger. Notes, vault references, SSL, backups and links you made by hand are kept.
            </DialogDescription>
          </DialogHeader>

          {loading && (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" />Reading your Hostinger account…</p>
          )}

          {!loading && status && !status.configured && (
            <div className="space-y-2 rounded-lg border border-border/80 bg-muted/40 p-4 text-xs text-muted-foreground">
              <p className="text-sm font-medium text-foreground">Hostinger is not connected yet</p>
              <ol className="list-decimal space-y-1 pl-4">
                <li>In Hostinger&apos;s hPanel open <strong>Profile → API</strong> and create a token.</li>
                <li>Add it to the server&apos;s <code>.env</code> as <code>HOSTINGER_API_TOKEN=…</code> and restart the API.</li>
                <li>Come back and press <strong>Sync from Hostinger</strong> again.</li>
              </ol>
              <p>The token stays in the server settings and is never stored in the database. The hub only reads with it.</p>
            </div>
          )}

          {!loading && preview && !result && (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">
                {preview.summary.create} to add · {preview.summary.update} to update · {preview.summary.unchanged} already up to date
                {status?.lastSync && <> · last sync {new Date(status.lastSync.at).toLocaleString()}</>}
              </p>
              {preview.warnings.map((warning) => <p key={warning} className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">{warning}</p>)}
              {!preview.items.length && <p className="text-sm text-muted-foreground">Hostinger returned no servers, hosting plans or domains for this account.</p>}
              {GROUPS.map(({ kind, title }) => {
                const items = preview.items.filter((item) => item.kind === kind);
                if (!items.length) return null;
                return (
                  <section key={kind}>
                    <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
                    <ul className="divide-y divide-border/60 rounded-lg border border-border/70">
                      {items.map((item) => (
                        <li key={item.ref} className={`flex gap-3 px-3 py-2.5 ${item.action === "unchanged" ? "opacity-60" : ""}`}>
                          {item.action === "unchanged" ? (
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-label="Up to date" />
                          ) : (
                            <Checkbox
                              className="mt-0.5"
                              aria-label={`Include ${item.label}`}
                              checked={selected.has(item.ref)}
                              onCheckedChange={(on) =>
                                setSelected((current) => {
                                  const next = new Set(current);
                                  if (on === true) next.add(item.ref);
                                  else next.delete(item.ref);
                                  return next;
                                })
                              }
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium text-foreground">{item.label}</span>
                              {item.action === "create" && <Pill tone="bg-success/10 text-success">New</Pill>}
                              {item.action === "update" && <Pill tone="bg-info/10 text-info">{item.changes.length} change{item.changes.length === 1 ? "" : "s"}</Pill>}
                              {item.action === "unchanged" && <Pill tone="bg-muted text-muted-foreground">Up to date</Pill>}
                            </div>
                            <p className="text-[11px] text-muted-foreground">{item.detail}</p>
                            {item.action === "update" && (
                              <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                                {item.changes.map((change) => (
                                  <li key={change.field}>
                                    <span className="text-foreground/80">{FIELD_LABELS[change.field] ?? change.field}:</span> {show(change.field, change.from)} → <span className="text-foreground">{show(change.field, change.to)}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}

          {result && (
            <div className="space-y-2 text-sm">
              <p className="flex items-center gap-2 font-medium text-foreground"><CheckCircle2 className="h-4 w-4 text-success" />Sync finished</p>
              <p className="text-xs text-muted-foreground">
                {result.summary.created} added · {result.summary.updated} updated · {result.summary.unchanged} unchanged · {result.summary.skipped} skipped
                {result.summary.failed ? ` · ${result.summary.failed} failed` : ""}
              </p>
              {result.results.filter((item) => item.outcome === "failed").map((item) => (
                <p key={item.ref} className="text-xs text-danger">{item.label}: {item.error}</p>
              ))}
              {result.warnings.map((warning) => <p key={warning} className="text-xs text-warning">{warning}</p>)}
            </div>
          )}

          <DialogFooter>
            {result || (status && !status.configured) ? (
              <Button size="sm" onClick={() => setOpen(false)}>Close</Button>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={syncing}>Cancel</Button>
                <Button size="sm" onClick={apply} disabled={loading || syncing || !preview || chosen === 0}>
                  {syncing && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
                  {chosen ? `Apply ${chosen} change${chosen === 1 ? "" : "s"}` : "Nothing to apply"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

"use client";

import { Download, FileUp, Plus, Search, Trash2, X } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BILLING_CYCLE_LABELS, BILLING_CYCLES, type BillingCycle } from "@/features/infrastructure/constants";
import { EmptyState, fieldErrors, formatDay, formatMoney, PageHeader, reportError, StatCard } from "@/features/infrastructure/shared";
import { projectsApi, toDateInput } from "@/features/projects/api";
import { useApi } from "@/hooks/use-api";

import {
  formatTotals,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_CATEGORY_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUS_TONES,
  SUBSCRIPTION_STATUSES,
  subscriptionsApi,
  type Subscription,
  type SubscriptionCategory,
  type SubscriptionStatus,
} from "./api";

export function SubscriptionsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const category = (params.get("category") as SubscriptionCategory | null) ?? null;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; subscription: Subscription | null }>({ open: false, subscription: null });
  const dashboard = useApi(`subscriptions:dashboard:${category}:${version}`, () => subscriptionsApi.dashboard(category ?? undefined));
  const list = useApi(`subscriptions:${search}:${category}:${status}:${version}`, () => subscriptionsApi.list({ search, category: category ?? undefined, status: status ?? undefined }));
  const refresh = () => setVersion((value) => value + 1);
  const stats = dashboard.data;
  // When a category is chosen, the cards cover that category only; say so on the first card.
  const scope = category ? SUBSCRIPTION_CATEGORY_LABELS[category] : null;
  const setCategory = (value: SubscriptionCategory | null) => router.replace(value ? `/subscriptions?category=${value}` : "/subscriptions", { scroll: false });

  return (
    <div>
      <PageHeader
        title="Subscriptions"
        description="Recurring software, LLM and tooling costs, normalised to monthly and yearly figures and allocated to projects. Amounts in different currencies are never converted."
        actions={<Button size="sm" onClick={() => setDialog({ open: true, subscription: null })}><Plus className="mr-1 h-3.5 w-3.5" /> Subscription</Button>}
      />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={scope ? `Monthly spend · ${scope}` : "Monthly spend"} value={stats ? formatTotals(stats.monthly) : "—"} hint={scope ? `Active and trial ${scope} subscriptions` : "Active and trial subscriptions"} />
        <StatCard label="Yearly spend" value={stats ? formatTotals(stats.annual) : "—"} />
        <StatCard label="Active" value={stats?.counts.active ?? "—"} hint={`${stats?.counts.trial ?? 0} on trial · ${stats?.counts.cancelled ?? 0} cancelled`} />
        <StatCard label="Renewing soon" value={stats?.upcoming.length ?? "—"} hint={stats?.counts.unassigned ? `${stats.counts.unassigned} not allocated to a project` : "Within the reminder window"} tone="text-warning" />
      </div>
      {stats && stats.upcoming.length > 0 && (
        <div className="mb-5 rounded-xl border border-warning/30 bg-warning/5 p-3">
          <p className="mb-2 text-xs font-semibold">Upcoming renewals</p>
          <div className="flex flex-wrap gap-2">
            {stats.upcoming.map((item) => (
              <button key={item.id} type="button" onClick={() => setDialog({ open: true, subscription: item })} className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-left text-[11px] hover:border-primary/40">
                <span className="font-semibold">{item.provider} {item.productName}</span> · {formatDay(item.nextRenewal)} · {item.daysToRenewal}d · {formatMoney(item.amount, item.currency)}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input aria-label="Search subscriptions" className="h-9 w-56 pl-7 text-xs" placeholder="Provider, product, owner…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <ChoiceSelect ariaLabel="Category" className="h-9 w-44 text-xs" value={category} onChange={setCategory} options={SUBSCRIPTION_CATEGORIES} labels={SUBSCRIPTION_CATEGORY_LABELS} none="All categories" />
        <ChoiceSelect ariaLabel="Status" className="h-9 w-36 text-xs" value={status} onChange={setStatus} options={SUBSCRIPTION_STATUSES} labels={SUBSCRIPTION_STATUS_LABELS} none="Any status" />
      </div>
      {list.loading && !list.data ? (
        <p className="text-xs text-muted-foreground">Loading subscriptions…</p>
      ) : !list.data?.length ? (
        <EmptyState title="No subscriptions">Add the tools you pay for — LLM APIs, IDEs, design tools, monitoring — and which projects use them.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Subscription</th>
                <th className="px-3 py-2 font-medium">Category</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th>
                <th className="px-3 py-2 text-right font-medium">Per month</th>
                <th className="px-3 py-2 font-medium">Next renewal</th>
                <th className="px-3 py-2 font-medium">Projects</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((item) => (
                <tr key={item.id} className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/40" onClick={() => setDialog({ open: true, subscription: item })}>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold">{item.provider} {item.productName}</p>
                    <p className="text-[11px] text-muted-foreground">{[item.planName, item.ownerName, item.seats ? `${item.seats} seats` : null].filter(Boolean).join(" · ") || "—"}</p>
                  </td>
                  <td className="px-3 py-2.5">{SUBSCRIPTION_CATEGORY_LABELS[item.category]}</td>
                  <td className="px-3 py-2.5"><Pill tone={SUBSCRIPTION_STATUS_TONES[item.status]}>{SUBSCRIPTION_STATUS_LABELS[item.status]}</Pill></td>
                  <td className="px-3 py-2.5 text-right">{formatMoney(item.amount, item.currency)}<p className="text-[11px] text-muted-foreground">{BILLING_CYCLE_LABELS[item.billingCycle]}</p></td>
                  <td className="px-3 py-2.5 text-right">{formatMoney(item.monthlyCost, item.currency)}</td>
                  <td className="px-3 py-2.5">
                    {formatDay(item.nextRenewal)}
                    {item.reminder !== null && <Pill tone="ml-1 bg-warning/15 text-warning">{item.daysToRenewal}d</Pill>}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1">{item.projects.length ? item.projects.map((link) => <Pill key={link.projectId} tone="bg-primary/8 text-primary">{link.project.projectCode}</Pill>) : <span className="text-muted-foreground">Unallocated</span>}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {stats && stats.perProject.length > 0 && (
        <section className="mt-5">
          <h2 className="mb-2 text-sm font-semibold">Monthly cost by project</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {stats.perProject.map((entry) => (
              <div key={entry.project.id} className="rounded-lg border border-border bg-card p-3 text-xs">
                <p className="font-semibold">{entry.project.projectCode} · {entry.project.name}</p>
                <p className="mt-1 text-muted-foreground">{formatTotals(entry.monthly)} / month</p>
              </div>
            ))}
          </div>
        </section>
      )}
      <SubscriptionDialog open={dialog.open} subscription={dialog.subscription} defaultCategory={category} onOpenChange={(open) => setDialog((value) => ({ ...value, open }))} onSaved={refresh} />
    </div>
  );
}

type Allocation = { id: string; allocationAmount: string };
type Form = {
  provider: string;
  productName: string;
  category: SubscriptionCategory;
  status: SubscriptionStatus;
  planName: string;
  ownerName: string;
  accountEmail: string;
  amount: string;
  currency: string;
  billingCycle: BillingCycle;
  billingDate: string;
  renewalDate: string;
  seats: string;
  usageNotes: string;
  allocations: Allocation[];
};

const toForm = (item: Subscription | null, category: SubscriptionCategory | null): Form => ({
  provider: item?.provider ?? "",
  productName: item?.productName ?? "",
  category: item?.category ?? category ?? "OTHER",
  status: item?.status ?? "ACTIVE",
  planName: item?.planName ?? "",
  ownerName: item?.ownerName ?? "",
  accountEmail: item?.accountEmail ?? "",
  amount: item?.amount?.toString() ?? "",
  currency: item?.currency ?? "INR",
  billingCycle: item?.billingCycle ?? "MONTHLY",
  billingDate: toDateInput(item?.billingDate ?? null),
  renewalDate: toDateInput(item?.renewalDate ?? null),
  seats: item?.seats?.toString() ?? "",
  usageNotes: item?.usageNotes ?? "",
  allocations: item?.projects.map((link) => ({ id: link.projectId, allocationAmount: link.allocationAmount?.toString() ?? "" })) ?? [],
});

function SubscriptionDialog({ open, subscription, defaultCategory, onOpenChange, onSaved }: { open: boolean; subscription: Subscription | null; defaultCategory: SubscriptionCategory | null; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(() => toForm(subscription, defaultCategory));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setForm(toForm(subscription, defaultCategory));
      setErrors({});
    }
  }, [open, subscription, defaultCategory]);
  const projects = useApi(open ? "subscription-dialog:projects" : null, () => projectsApi.list({ archived: "active", sort: "name", pageSize: 100 }));
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));
  const input = (key: Exclude<keyof Form, "category" | "status" | "billingCycle" | "allocations" | "usageNotes">, label: string, props: { type?: string; placeholder?: string } = {}) => (
    <Field id={`sub-${key}`} label={label} error={errors[key]}>
      <Input id={`sub-${key}`} type={props.type ?? "text"} className="h-9 text-xs" placeholder={props.placeholder} value={form[key]} onChange={(event) => set(key, event.target.value)} />
    </Field>
  );

  const submit = async () => {
    const problems: Record<string, string> = {};
    if (!form.provider.trim()) problems.provider = "Name the provider.";
    if (!form.productName.trim()) problems.productName = "Name the product.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    const body = {
      provider: form.provider.trim(),
      productName: form.productName.trim(),
      category: form.category,
      status: form.status,
      planName: orNull(form.planName),
      ownerName: orNull(form.ownerName),
      accountEmail: orNull(form.accountEmail),
      amount: orNull(form.amount),
      currency: form.currency.trim().toUpperCase() || "INR",
      billingCycle: form.billingCycle,
      billingDate: orNull(form.billingDate),
      renewalDate: orNull(form.renewalDate),
      seats: form.seats ? Number(form.seats) : null,
      usageNotes: orNull(form.usageNotes),
    };
    const allocations = form.allocations.map((item) => ({ id: item.id, allocationAmount: orNull(item.allocationAmount) }));
    setBusy(true);
    try {
      if (subscription) {
        await subscriptionsApi.update(subscription.id, body);
        await subscriptionsApi.setProjects(subscription.id, allocations);
      } else {
        await subscriptionsApi.create({ ...body, projects: allocations });
      }
      toast.success(subscription ? "Subscription saved" : `Added ${body.provider} ${body.productName}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the subscription.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!subscription || !window.confirm(`Delete ${subscription.provider} ${subscription.productName} and its ${subscription._count.invoices} invoice(s)? To stop counting it, set the status to Cancelled instead.`)) return;
    try {
      await subscriptionsApi.remove(subscription.id);
      toast.success("Subscription deleted");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not delete the subscription.");
    }
  };

  const projectItems = projects.data?.items ?? [];
  const available = projectItems.filter((project) => !form.allocations.some((item) => item.id === project.id));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{subscription ? `${subscription.provider} ${subscription.productName}` : "New subscription"}</DialogTitle>
          <DialogDescription>Account logins and API keys belong in the vault; record them in the Credentials vault.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-3" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          {input("provider", "Provider", { placeholder: "Anthropic, GitHub, Figma…" })}
          {input("productName", "Product", { placeholder: "Claude Team, Copilot…" })}
          {input("planName", "Plan")}
          <Field id="sub-category" label="Category">
            <ChoiceSelect id="sub-category" value={form.category} onChange={(value) => set("category", value ?? "OTHER")} options={SUBSCRIPTION_CATEGORIES} labels={SUBSCRIPTION_CATEGORY_LABELS} />
          </Field>
          <Field id="sub-status" label="Status">
            <ChoiceSelect id="sub-status" value={form.status} onChange={(value) => set("status", value ?? "ACTIVE")} options={SUBSCRIPTION_STATUSES} labels={SUBSCRIPTION_STATUS_LABELS} />
          </Field>
          {input("seats", "Seats", { type: "number" })}
          {input("amount", "Amount per charge", { placeholder: "0.00" })}
          {input("currency", "Currency")}
          <Field id="sub-cycle" label="Billing cycle">
            <ChoiceSelect id="sub-cycle" value={form.billingCycle} onChange={(value) => set("billingCycle", value ?? "MONTHLY")} options={BILLING_CYCLES} labels={BILLING_CYCLE_LABELS} />
          </Field>
          {input("billingDate", "Billing date", { type: "date" })}
          {input("renewalDate", "Renewal date", { type: "date" })}
          {input("ownerName", "Owner")}
          {input("accountEmail", "Account email", { type: "email" })}
          <Field id="sub-usage" label="Usage notes" error={errors.usageNotes} className="sm:col-span-2">
            <Textarea id="sub-usage" rows={2} className="text-xs" value={form.usageNotes} onChange={(event) => set("usageNotes", event.target.value)} />
          </Field>
          <Field id="sub-projects" label="Project allocation" hint="(amount per charge; leave empty to split evenly)" error={errors.projects} className="sm:col-span-3">
            <div className="space-y-2">
              {form.allocations.map((item, index) => {
                const project = projectItems.find((entry) => entry.id === item.id);
                return (
                  <div key={item.id} className="flex items-center gap-2">
                    <span className="flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">{project ? `${project.projectCode} · ${project.name}` : "Project"}</span>
                    <Input aria-label="Allocation amount" className="h-8 w-32 text-xs" placeholder="Even split" value={item.allocationAmount} onChange={(event) => set("allocations", form.allocations.map((entry, i) => (i === index ? { ...entry, allocationAmount: event.target.value } : entry)))} />
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Remove allocation" onClick={() => set("allocations", form.allocations.filter((_, i) => i !== index))}><X className="h-3.5 w-3.5" /></Button>
                  </div>
                );
              })}
              {available.length > 0 && (
                <select aria-label="Allocate to a project" className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs" value="" onChange={(event) => event.target.value && set("allocations", [...form.allocations, { id: event.target.value, allocationAmount: "" }])}>
                  <option value="">Allocate to a project…</option>
                  {available.map((project) => <option key={project.id} value={project.id}>{project.projectCode} · {project.name}</option>)}
                </select>
              )}
            </div>
          </Field>
          {subscription && <Invoices subscription={subscription} onChanged={onSaved} />}
          <DialogFooter className="sm:col-span-3">
            {subscription && <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Invoices({ subscription, onChanged }: { subscription: Subscription; onChanged: () => void }) {
  const [version, setVersion] = useState(0);
  const invoices = useApi(`invoices:${subscription.id}:${version}`, () => subscriptionsApi.invoices(subscription.id));
  const [form, setForm] = useState({ invoiceNumber: "", invoiceDate: new Date().toISOString().slice(0, 10), amount: subscription.amount?.toString() ?? "", currency: subscription.currency });
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (!form.amount || !form.invoiceDate) return toast.error("Enter the invoice date and amount.");
    const data = new FormData();
    data.set("invoiceDate", form.invoiceDate);
    data.set("amount", form.amount);
    data.set("currency", form.currency);
    if (form.invoiceNumber) data.set("invoiceNumber", form.invoiceNumber);
    const file = fileRef.current?.files?.[0];
    if (file) data.set("file", file);
    setBusy(true);
    try {
      await subscriptionsApi.addInvoice(subscription.id, data);
      toast.success("Invoice added");
      setForm({ ...form, invoiceNumber: "" });
      if (fileRef.current) fileRef.current.value = "";
      setVersion((value) => value + 1);
      onChanged();
    } catch (err) {
      reportError(err, "Could not add the invoice.");
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    if (!window.confirm("Delete this invoice and its file?")) return;
    try {
      await subscriptionsApi.removeInvoice(id);
      setVersion((value) => value + 1);
    } catch (err) {
      reportError(err, "Could not delete the invoice.");
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-border p-3 sm:col-span-3">
      <p className="text-xs font-semibold">Invoices</p>
      {invoices.data?.length ? (
        <ul className="divide-y divide-border text-xs">
          {invoices.data.map((invoice) => (
            <li key={invoice.id} className="flex items-center gap-3 py-1.5">
              <span className="w-24">{formatDay(invoice.invoiceDate)}</span>
              <span className="flex-1 text-muted-foreground">{invoice.invoiceNumber ?? "—"}</span>
              <span>{formatMoney(invoice.amount, invoice.currency)}</span>
              {invoice.attachment ? (
                <a href={subscriptionsApi.invoiceUrl(invoice.id)} className="inline-flex items-center gap-1 text-primary hover:underline"><Download className="h-3 w-3" /> {invoice.attachment.fileName}</a>
              ) : (
                <span className="text-muted-foreground">No file</span>
              )}
              <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label="Delete invoice" onClick={() => void remove(invoice.id)}><Trash2 className="h-3 w-3" /></Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[11px] text-muted-foreground">{invoices.loading ? "Loading…" : "No invoices yet."}</p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Input aria-label="Invoice date" type="date" className="h-8 w-36 text-xs" value={form.invoiceDate} onChange={(event) => setForm({ ...form, invoiceDate: event.target.value })} />
        <Input aria-label="Invoice number" className="h-8 w-32 text-xs" placeholder="Invoice no." value={form.invoiceNumber} onChange={(event) => setForm({ ...form, invoiceNumber: event.target.value })} />
        <Input aria-label="Invoice amount" className="h-8 w-24 text-xs" placeholder="Amount" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
        <Input aria-label="Invoice currency" className="h-8 w-16 text-xs" value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })} />
        <input ref={fileRef} aria-label="Invoice file" type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" className="max-w-52 text-[11px]" />
        <Button type="button" size="sm" variant="outline" className="h-8" disabled={busy} onClick={() => void add()}><FileUp className="mr-1 h-3.5 w-3.5" /> Add invoice</Button>
      </div>
    </div>
  );
}

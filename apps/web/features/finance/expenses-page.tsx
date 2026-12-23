"use client";

import { AlertTriangle, Download, Paperclip, Plus, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ChoiceSelect, Field, orNull, Pill } from "@/components/form-bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { BILLING_CYCLE_LABELS } from "@/features/infrastructure/constants";
import { EmptyState, fieldErrors, formatDay, formatMoney, PageHeader, reportError, StatCard } from "@/features/infrastructure/shared";
import { projectsApi, toDateInput } from "@/features/projects/api";
import { useApi } from "@/hooks/use-api";

import { COST_SOURCE_LABELS, EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, expensesApi, formatTotals, RECURRENCE_LABELS, RECURRENCES, type CostItem, type CostSource, type Expense, type ExpenseCategory, type Recurrence, type Totals } from "./api";

const SOURCE_PAGES: Record<Exclude<CostSource, "EXPENSE">, string> = { HOSTING: "/hosting", DOMAIN: "/domains", SUBSCRIPTION: "/subscriptions" };
const SOURCE_TONES: Record<CostSource, string> = {
  HOSTING: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  DOMAIN: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  SUBSCRIPTION: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  EXPENSE: "bg-muted text-muted-foreground",
};

/** The currency with the largest total, used for bar heights so mixed currencies are never added up. */
function mainCurrency(months: { totals: Totals }[]) {
  const sums: Record<string, number> = {};
  for (const month of months) for (const [currency, amount] of Object.entries(month.totals)) sums[currency] = (sums[currency] ?? 0) + amount;
  const currencies = Object.keys(sums).sort((a, b) => sums[b] - sums[a]);
  return { main: currencies[0], others: currencies.length > 1 };
}

function MonthBars({ title, months }: { title: string; months: { month: string; totals: Totals }[] }) {
  const { main, others } = mainCurrency(months);
  const peak = Math.max(1, ...months.map((month) => month.totals[main ?? ""] ?? 0));
  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label={title}>
      <p className="mb-3 text-xs font-semibold">{title}{main ? ` (${main}${others ? "; hover a month for other currencies" : ""})` : ""}</p>
      {!main ? (
        <p className="text-xs text-muted-foreground">Nothing to show yet.</p>
      ) : (
        <div className="flex h-32 items-end gap-1.5">
          {months.map((month) => {
            const value = month.totals[main] ?? 0;
            return (
              <div key={month.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${month.month}: ${formatTotals(month.totals)}`}>
                <div className={`w-full rounded-t ${value ? "bg-primary/70" : "bg-muted"}`} style={{ height: `${Math.max(2, (value / peak) * 100)}%` }} />
                <span className="text-[9px] text-muted-foreground">{month.month.slice(5)}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CategorySplit({ byCategory }: { byCategory: Record<string, Totals> }) {
  const rows = Object.entries(byCategory).sort(([, a], [, b]) => Math.max(0, ...Object.values(b)) - Math.max(0, ...Object.values(a)));
  return (
    <section className="rounded-xl border border-border bg-card p-4" aria-label="Monthly cost by category">
      <p className="mb-3 text-xs font-semibold">Per month by category</p>
      {!rows.length ? (
        <p className="text-xs text-muted-foreground">Nothing to show yet.</p>
      ) : (
        <ul className="space-y-2 text-xs">
          {rows.map(([key, totals]) => (
            <li key={key} className="flex items-center justify-between gap-3">
              <span>{EXPENSE_CATEGORY_LABELS[key as ExpenseCategory] ?? key}</span>
              <span className="font-semibold">{formatTotals(totals)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ExpensesPage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | null>(null);
  const [recurrence, setRecurrence] = useState<Recurrence | null>(null);
  const [source, setSource] = useState<CostSource | null>(null);
  const [version, setVersion] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; expense: Expense | null }>({ open: false, expense: null });
  const summary = useApi(`expenses:summary:${version}`, expensesApi.summary);
  const recurring = useApi(`expenses:recurring:${version}`, expensesApi.recurring);
  const list = useApi(`expenses:${search}:${category}:${recurrence}:${version}`, () => expensesApi.list({ search, category: category ?? undefined, recurrence: recurrence ?? undefined }));
  const refresh = () => setVersion((value) => value + 1);
  // Costs live on the hosting, domain and subscription pages: pick up edits made there (or in another tab).
  const reloadRecurring = recurring.reload;
  useEffect(() => {
    const onFocus = () => void reloadRecurring();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reloadRecurring]);
  const data = summary.data;
  const costs = recurring.data;
  const recordedAny = (data?.byMonth ?? []).some((month) => Object.keys(month.totals).length > 0);
  const shown = (costs?.items ?? []).filter((item) => !source || item.source === source);
  const openSource = (item: CostItem) => {
    if (item.source !== "EXPENSE") return;
    const expense = list.data?.find((row) => row.id === item.id);
    if (expense) setDialog({ open: true, expense });
  };

  return (
    <div>
      <PageHeader title="Expenses" description="Every running cost in one place: hosting, domains and subscriptions are picked up automatically, alongside the expenses you record." actions={<Button size="sm" onClick={() => setDialog({ open: true, expense: null })}><Plus className="mr-1 h-3.5 w-3.5" /> Expense</Button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Per month" value={costs ? formatTotals(costs.monthly) : "—"} hint={costs ? `${costs.items.length} recurring costs` : undefined} />
        <StatCard label="Per year" value={costs ? formatTotals(costs.annual) : "—"} />
        <StatCard label="Due in 30 days" value={costs ? formatTotals(costs.dueSoon.totals) : "—"} hint={costs ? `${costs.dueSoon.count} charge${costs.dueSoon.count === 1 ? "" : "s"}` : undefined} />
        <StatCard label="Recorded this year" value={data ? formatTotals(data.yearToDate) : "—"} hint="One-off and recurring expenses you entered" />
      </div>
      {costs && costs.missingCost > 0 && (
        <p className="mb-4 flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs">
          <AlertTriangle className="h-3.5 w-3.5 text-warning" />
          {costs.missingCost} item{costs.missingCost === 1 ? " has" : "s have"} no cost yet, so the totals leave {costs.missingCost === 1 ? "it" : "them"} out. Add the cost on the hosting, domain or subscription page.
        </p>
      )}
      <div className="mb-5 grid gap-3 lg:grid-cols-[2fr_1fr]">
        {costs && <MonthBars title="Upcoming charges, next 12 months" months={costs.upcoming} />}
        {costs && <CategorySplit byCategory={costs.byCategory} />}
      </div>
      {recordedAny && data && <div className="mb-5"><MonthBars title="Recorded expenses, last 12 months" months={data.byMonth} /></div>}

      <section className="mb-8" aria-label="Recurring costs">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="mr-2 text-sm font-semibold">Recurring costs</h2>
          {([null, "HOSTING", "DOMAIN", "SUBSCRIPTION", "EXPENSE"] as const).map((key) => (
            <button key={key ?? "all"} type="button" onClick={() => setSource(key)} className={`rounded-full border px-2.5 py-1 text-[11px] ${source === key ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"}`}>
              {key ? COST_SOURCE_LABELS[key] : "All"} {costs ? `(${key ? (costs.bySource[key] ?? 0) : costs.items.length})` : ""}
            </button>
          ))}
        </div>
        {recurring.loading && !costs ? (
          <p className="text-xs text-muted-foreground">Loading recurring costs…</p>
        ) : recurring.error && !costs ? (
          <p className="text-xs text-danger">Could not load recurring costs.</p>
        ) : !shown.length ? (
          <EmptyState title="No recurring costs">Add hosting services, domains or subscriptions with a cost, and they appear here automatically.</EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-[11px] text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Cost</th>
                  <th className="px-3 py-2 font-medium">Source</th>
                  <th className="px-3 py-2 font-medium">Category</th>
                  <th className="px-3 py-2 font-medium">Projects</th>
                  <th className="px-3 py-2 font-medium">Billing</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 text-right font-medium">Per month</th>
                  <th className="px-3 py-2 font-medium">Next charge</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((item) => (
                  <tr key={`${item.source}:${item.id}`} className="border-b border-border last:border-0 hover:bg-muted/40">
                    <td className="px-3 py-2.5">
                      {item.source === "EXPENSE" ? (
                        <button type="button" className="text-left font-semibold hover:underline" onClick={() => openSource(item)}>{item.name}</button>
                      ) : (
                        <Link href={SOURCE_PAGES[item.source]} className="font-semibold hover:underline">{item.name}</Link>
                      )}
                      <p className="text-[11px] text-muted-foreground">{item.provider ?? ""}</p>
                    </td>
                    <td className="px-3 py-2.5"><Pill tone={SOURCE_TONES[item.source]}>{COST_SOURCE_LABELS[item.source]}</Pill></td>
                    <td className="px-3 py-2.5">{EXPENSE_CATEGORY_LABELS[item.category as ExpenseCategory] ?? item.category}</td>
                    <td className="px-3 py-2.5">{item.projects.length ? <span className="flex flex-wrap gap-1">{item.projects.map((project) => <Pill key={project.id} tone="bg-primary/8 text-primary">{project.projectCode}</Pill>)}</span> : "—"}</td>
                    <td className="px-3 py-2.5">{BILLING_CYCLE_LABELS[item.cycle]}{item.cycleAssumed && <span className="text-muted-foreground" title="No billing cycle is set on the hosting service, so yearly is assumed."> (assumed)</span>}</td>
                    <td className="px-3 py-2.5 text-right">{item.amount === null ? <span className="text-warning">Cost missing</span> : formatMoney(item.amount, item.currency)}</td>
                    <td className="px-3 py-2.5 text-right">{item.amount === null ? "—" : formatMoney(item.monthly, item.currency)}</td>
                    <td className="px-3 py-2.5">{formatDay(item.nextCharge)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <h2 className="mb-3 text-sm font-semibold">Recorded expenses</h2>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input aria-label="Search expenses" className="h-9 w-56 pl-7 text-xs" placeholder="Name, provider…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <ChoiceSelect ariaLabel="Category" className="h-9 w-40 text-xs" value={category} onChange={setCategory} options={EXPENSE_CATEGORIES} labels={EXPENSE_CATEGORY_LABELS} none="All categories" />
        <ChoiceSelect ariaLabel="Recurrence" className="h-9 w-36 text-xs" value={recurrence} onChange={setRecurrence} options={RECURRENCES} labels={RECURRENCE_LABELS} none="Any recurrence" />
      </div>
      {list.loading && !list.data ? (
        <p className="text-xs text-muted-foreground">Loading expenses…</p>
      ) : !list.data?.length ? (
        <EmptyState title="No expenses">Record costs such as hardware, one-off services and domain transfers, with the receipt attached.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-[11px] text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Expense</th>
                <th className="px-3 py-2 font-medium">Category</th>
                <th className="px-3 py-2 font-medium">Project</th>
                <th className="px-3 py-2 font-medium">Recurrence</th>
                <th className="px-3 py-2 text-right font-medium">Amount</th>
                <th className="px-3 py-2 font-medium">Receipt</th>
              </tr>
            </thead>
            <tbody>
              {list.data.map((expense) => (
                <tr key={expense.id} className="cursor-pointer border-b border-border last:border-0 hover:bg-muted/40" onClick={() => setDialog({ open: true, expense })}>
                  <td className="px-3 py-2.5">{formatDay(expense.expenseDate)}</td>
                  <td className="px-3 py-2.5"><p className="font-semibold">{expense.name}</p><p className="text-[11px] text-muted-foreground">{expense.provider ?? ""}</p></td>
                  <td className="px-3 py-2.5">{EXPENSE_CATEGORY_LABELS[expense.category] ?? expense.category}</td>
                  <td className="px-3 py-2.5">{expense.project ? <Pill tone="bg-primary/8 text-primary">{expense.project.projectCode}</Pill> : "—"}</td>
                  <td className="px-3 py-2.5">{RECURRENCE_LABELS[expense.recurrence]}</td>
                  <td className="px-3 py-2.5 text-right">{formatMoney(expense.amount, expense.currency)}</td>
                  <td className="px-3 py-2.5">{expense.attachment ? <a href={expensesApi.receiptUrl(expense.id)} onClick={(event) => event.stopPropagation()} className="inline-flex items-center gap-1 text-primary hover:underline"><Download className="h-3 w-3" /> File</a> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ExpenseDialog open={dialog.open} expense={dialog.expense} onOpenChange={(open) => setDialog((value) => ({ ...value, open }))} onSaved={refresh} />
    </div>
  );
}

type Form = { name: string; category: ExpenseCategory; amount: string; currency: string; expenseDate: string; provider: string; projectId: string | null; recurrence: Recurrence; notes: string };
const toForm = (expense: Expense | null): Form => ({
  name: expense?.name ?? "",
  category: expense?.category ?? "OTHER",
  amount: expense?.amount.toString() ?? "",
  currency: expense?.currency ?? "INR",
  expenseDate: toDateInput(expense?.expenseDate ?? null) || new Date().toISOString().slice(0, 10),
  provider: expense?.provider ?? "",
  projectId: expense?.projectId ?? null,
  recurrence: expense?.recurrence ?? "NONE",
  notes: expense?.notes ?? "",
});

function ExpenseDialog({ open, expense, onOpenChange, onSaved }: { open: boolean; expense: Expense | null; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(() => toForm(expense));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) {
      setForm(toForm(expense));
      setErrors({});
    }
  }, [open, expense]);
  const projects = useApi(open ? "expense-dialog:projects" : null, () => projectsApi.list({ archived: "all", sort: "name", pageSize: 100 }));
  const items = projects.data?.items ?? [];

  const submit = async () => {
    const problems: Record<string, string> = {};
    if (!form.name.trim()) problems.name = "Describe the expense.";
    if (!form.amount.trim()) problems.amount = "Enter the amount.";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    const body = { name: form.name.trim(), category: form.category, amount: form.amount.trim(), currency: form.currency.trim().toUpperCase() || "INR", expenseDate: form.expenseDate, provider: orNull(form.provider), projectId: form.projectId, recurrence: form.recurrence, notes: orNull(form.notes) };
    setBusy(true);
    try {
      const saved = expense ? await expensesApi.update(expense.id, body) : await expensesApi.create(body);
      const file = fileRef.current?.files?.[0];
      if (file) {
        const data = new FormData();
        data.set("file", file);
        await expensesApi.attach(saved.id, data);
      }
      toast.success(expense ? "Expense saved" : `Recorded ${saved.name}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      reportError(err, "Could not save the expense.");
      onSaved();
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!expense || !window.confirm(`Delete ${expense.name}${expense.attachment ? " and its receipt" : ""}?`)) return;
    try {
      await expensesApi.remove(expense.id);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      reportError(err, "Could not delete the expense.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{expense ? "Edit expense" : "New expense"}</DialogTitle>
          <DialogDescription>Receipts can be PDF, PNG or JPEG.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <Field id="exp-name" label="Expense" error={errors.name} className="sm:col-span-2">
            <Input id="exp-name" className="h-9 text-xs" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          </Field>
          <Field id="exp-category" label="Category">
            <ChoiceSelect id="exp-category" value={form.category} onChange={(value) => setForm({ ...form, category: value ?? "OTHER" })} options={EXPENSE_CATEGORIES} labels={EXPENSE_CATEGORY_LABELS} />
          </Field>
          <Field id="exp-date" label="Date" error={errors.expenseDate}>
            <Input id="exp-date" type="date" className="h-9 text-xs" value={form.expenseDate} onChange={(event) => setForm({ ...form, expenseDate: event.target.value })} />
          </Field>
          <div className="grid grid-cols-[1fr_80px] gap-2">
            <Field id="exp-amount" label="Amount" error={errors.amount}>
              <Input id="exp-amount" className="h-9 text-xs" placeholder="0.00" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} />
            </Field>
            <Field id="exp-currency" label="Currency" error={errors.currency}>
              <Input id="exp-currency" className="h-9 text-xs" value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })} />
            </Field>
          </div>
          <Field id="exp-recurrence" label="Recurrence">
            <ChoiceSelect id="exp-recurrence" value={form.recurrence} onChange={(value) => setForm({ ...form, recurrence: value ?? "NONE" })} options={RECURRENCES} labels={RECURRENCE_LABELS} />
          </Field>
          <Field id="exp-provider" label="Provider / vendor">
            <Input id="exp-provider" className="h-9 text-xs" value={form.provider} onChange={(event) => setForm({ ...form, provider: event.target.value })} />
          </Field>
          <Field id="exp-project" label="Project">
            <ChoiceSelect id="exp-project" value={form.projectId} onChange={(value) => setForm({ ...form, projectId: value })} options={items.map((item) => item.id)} labels={(id) => { const project = items.find((item) => item.id === id); return project ? `${project.projectCode} · ${project.name}` : "Project"; }} none="No project" />
          </Field>
          <Field id="exp-notes" label="Notes" error={errors.notes} className="sm:col-span-2">
            <Textarea id="exp-notes" rows={2} className="text-xs" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
          </Field>
          <Field id="exp-file" label={expense?.attachment ? `Replace receipt (${expense.attachment.fileName})` : "Receipt"} className="sm:col-span-2">
            <div className="flex items-center gap-2">
              <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
              <input id="exp-file" ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" className="text-xs" />
            </div>
          </Field>
          <DialogFooter className="sm:col-span-2">
            {expense && <Button type="button" variant="ghost" className="mr-auto text-danger" onClick={() => void remove()}><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

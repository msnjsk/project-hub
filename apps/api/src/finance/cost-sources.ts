import type { BillingCycle, ExpenseRecurrence, SubscriptionCategory } from "@prisma/client";

import { annualEquivalent, monthKey, monthlyEquivalent, nextRenewal, sumByCurrency } from "./finance.rules";

/**
 * Recurring costs read live from the records that own them (hosting services, domains,
 * subscriptions and recurring expenses). Nothing is copied: change the cost at its source
 * and the expenses page follows.
 */
export type CostSource = "HOSTING" | "DOMAIN" | "SUBSCRIPTION" | "EXPENSE";

export type CostItem = {
  source: CostSource;
  id: string;
  name: string;
  provider: string | null;
  /** An expense category key, so recorded and live costs group together. */
  category: string;
  amount: number | null;
  currency: string;
  cycle: BillingCycle;
  /** True when the source had no billing cycle and a yearly one was assumed. */
  cycleAssumed: boolean;
  monthly: number;
  annual: number;
  nextCharge: string | null;
  projects: { id: string; projectCode: string; name: string }[];
};

const CYCLE_MONTHS: Record<BillingCycle, number | null> = { MONTHLY: 1, QUARTERLY: 3, SEMI_ANNUAL: 6, ANNUAL: 12, ONE_TIME: null, USAGE_BASED: 1 };
const RECURRENCE_CYCLE: Record<Exclude<ExpenseRecurrence, "NONE">, BillingCycle> = { MONTHLY: "MONTHLY", QUARTERLY: "QUARTERLY", ANNUAL: "ANNUAL" };

/** Hosting billing cycles are free text ("ANNUAL", "12 months", "Yearly"). Null when unreadable. */
export function parseCycle(text: string | null | undefined): BillingCycle | null {
  const value = (text ?? "").trim().toUpperCase().replace(/[\s_-]+/g, " ");
  if (!value) return null;
  if (/ONE ?TIME|LIFETIME|ONCE/.test(value)) return "ONE_TIME";
  if (/USAGE|PAY AS/.test(value)) return "USAGE_BASED";
  if (/SEMI|HALF|\b6 ?MONTH/.test(value)) return "SEMI_ANNUAL";
  if (/QUARTER|\b3 ?MONTH/.test(value)) return "QUARTERLY";
  if (/ANNUAL|YEAR|\b12 ?MONTH|\b1 ?Y/.test(value)) return "ANNUAL";
  const months = /\b(\d+) ?MONTH/.exec(value);
  if (months) {
    const count = Number(months[1]);
    if (count === 1) return "MONTHLY";
    if (count % 12 === 0) return "ANNUAL";
  }
  if (/MONTH/.test(value)) return "MONTHLY";
  return null;
}

const SUBSCRIPTION_CATEGORY: Record<SubscriptionCategory, string> = {
  LLM_AI: "LLM_AI",
  HOSTING: "HOSTING",
  DATABASE: "HOSTING",
  DEVELOPER_TOOLS: "SOFTWARE",
  DESIGN_TOOLS: "SOFTWARE",
  PRODUCTIVITY: "SOFTWARE",
  MONITORING: "SOFTWARE",
  OTHER: "OTHER",
};

const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

function item(base: Omit<CostItem, "monthly" | "annual" | "nextCharge">, renewal: Date | null, now: Date): CostItem {
  const monthly = monthlyEquivalent(base.amount, base.cycle);
  return { ...base, monthly, annual: annualEquivalent(base.amount, base.cycle), nextCharge: day(nextRenewal(renewal, base.cycle, now)) };
}

type ProjectRef = { id: string; projectCode: string; name: string };
export type HostingRow = { id: string; name: string; cost: unknown; currency: string; billingCycle: string | null; renewalDate: Date | null; account: { provider: string } | null; projects: { project: ProjectRef }[] };
export type DomainRow = { id: string; name: string; registrar: string | null; renewalCost: unknown; currency: string; expiryDate: Date | null; project: ProjectRef | null };
export type SubscriptionRow = { id: string; provider: string; productName: string; category: SubscriptionCategory; amount: unknown; currency: string; billingCycle: BillingCycle; billingDate: Date | null; renewalDate: Date | null; projects: { project: ProjectRef }[] };
export type RecurringExpenseRow = { id: string; name: string; provider: string | null; category: string; amount: unknown; currency: string; recurrence: ExpenseRecurrence; expenseDate: Date; project: ProjectRef | null };

const num = (value: unknown) => (value === null || value === undefined ? null : Number(value));

export function costItems(rows: { hosting: HostingRow[]; domains: DomainRow[]; subscriptions: SubscriptionRow[]; expenses: RecurringExpenseRow[] }, now = new Date()): CostItem[] {
  const items: CostItem[] = [];
  for (const row of rows.hosting) {
    const parsed = parseCycle(row.billingCycle);
    items.push(item({ source: "HOSTING", id: row.id, name: row.name, provider: row.account?.provider ?? null, category: "HOSTING", amount: num(row.cost), currency: row.currency, cycle: parsed ?? "ANNUAL", cycleAssumed: !parsed, projects: row.projects.map((link) => link.project) }, row.renewalDate, now));
  }
  for (const row of rows.domains) {
    items.push(item({ source: "DOMAIN", id: row.id, name: row.name, provider: row.registrar, category: "DOMAIN", amount: num(row.renewalCost), currency: row.currency, cycle: "ANNUAL", cycleAssumed: false, projects: row.project ? [row.project] : [] }, row.expiryDate, now));
  }
  for (const row of rows.subscriptions) {
    items.push(item({ source: "SUBSCRIPTION", id: row.id, name: row.productName, provider: row.provider, category: SUBSCRIPTION_CATEGORY[row.category], amount: num(row.amount), currency: row.currency, cycle: row.billingCycle, cycleAssumed: false, projects: row.projects.map((link) => link.project) }, row.renewalDate ?? row.billingDate, now));
  }
  for (const row of rows.expenses) {
    if (row.recurrence === "NONE") continue;
    items.push(item({ source: "EXPENSE", id: row.id, name: row.name, provider: row.provider, category: row.category, amount: num(row.amount), currency: row.currency, cycle: RECURRENCE_CYCLE[row.recurrence], cycleAssumed: false, projects: row.project ? [row.project] : [] }, row.expenseDate, now));
  }
  return items.sort((a, b) => (b.monthly || 0) - (a.monthly || 0) || a.name.localeCompare(b.name));
}

/** Charge dates of one item from `from` (inclusive) to `until` (exclusive). */
export function chargeDates(costItem: CostItem, from: Date, until: Date): Date[] {
  const months = CYCLE_MONTHS[costItem.cycle];
  if (costItem.amount === null || !costItem.nextCharge) return [];
  const first = new Date(`${costItem.nextCharge}T00:00:00Z`);
  if (months === null || costItem.cycle === "USAGE_BASED") return first >= from && first < until ? [first] : [];
  const dates: Date[] = [];
  for (let step = 0; step < 240; step++) {
    const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + step * months, first.getUTCDate()));
    if (date >= until) break;
    if (date >= from) dates.push(date);
  }
  return dates;
}

/** Run-rate, upcoming charges by month and the split by category, per currency. */
export function costOverview(items: CostItem[], now = new Date(), months = 12) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const until = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, 1));
  const in30 = new Date(today.getTime() + 30 * 86_400_000);
  const keys = Array.from({ length: months }, (_, offset) => monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))));
  const charges = items.flatMap((costItem) => chargeDates(costItem, monthStart, until).map((date) => ({ date, costItem })));
  const priced = items.filter((costItem) => costItem.amount !== null);
  const byCategory: Record<string, Record<string, number>> = {};
  for (const costItem of priced) {
    byCategory[costItem.category] = sumByCurrency([...Object.entries(byCategory[costItem.category] ?? {}).map(([currency, amount]) => ({ currency, amount })), { currency: costItem.currency, amount: costItem.monthly }]);
  }
  const due = charges.filter(({ date }) => date >= today && date < in30).sort((a, b) => a.date.getTime() - b.date.getTime());
  const bySource: Record<string, number> = {};
  for (const costItem of items) bySource[costItem.source] = (bySource[costItem.source] ?? 0) + 1;
  return {
    monthly: sumByCurrency(priced.map((costItem) => ({ currency: costItem.currency, amount: costItem.monthly }))),
    annual: sumByCurrency(priced.map((costItem) => ({ currency: costItem.currency, amount: costItem.annual }))),
    upcoming: keys.map((key) => ({ month: key, totals: sumByCurrency(charges.filter(({ date }) => monthKey(date) === key).map(({ costItem }) => ({ currency: costItem.currency, amount: costItem.amount! }))) })),
    dueSoon: { totals: sumByCurrency(due.map(({ costItem }) => ({ currency: costItem.currency, amount: costItem.amount! }))), count: due.length },
    byCategory,
    bySource,
    missingCost: items.filter((costItem) => costItem.amount === null).length,
  };
}

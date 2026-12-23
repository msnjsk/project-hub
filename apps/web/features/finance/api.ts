import type { BillingCycle } from "@/features/infrastructure/constants";
import { apiFetch } from "@/services/api";

type ProjectRef = { id: string; name: string; projectCode: string; archivedAt: string | null };
export type Totals = Record<string, number>;

export const SUBSCRIPTION_CATEGORIES = ["LLM_AI", "DEVELOPER_TOOLS", "DESIGN_TOOLS", "HOSTING", "DATABASE", "PRODUCTIVITY", "MONITORING", "OTHER"] as const;
export type SubscriptionCategory = (typeof SUBSCRIPTION_CATEGORIES)[number];
export const SUBSCRIPTION_CATEGORY_LABELS: Record<SubscriptionCategory, string> = {
  LLM_AI: "LLM / AI",
  DEVELOPER_TOOLS: "Developer tools",
  DESIGN_TOOLS: "Design tools",
  HOSTING: "Hosting & cloud",
  DATABASE: "Database",
  PRODUCTIVITY: "Productivity",
  MONITORING: "Monitoring",
  OTHER: "Other",
};
export const SUBSCRIPTION_STATUSES = ["ACTIVE", "TRIAL", "PAUSED", "CANCELLED", "EXPIRED"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = { ACTIVE: "Active", TRIAL: "Trial", PAUSED: "Paused", CANCELLED: "Cancelled", EXPIRED: "Expired" };
export const SUBSCRIPTION_STATUS_TONES: Record<SubscriptionStatus, string> = {
  ACTIVE: "bg-success/10 text-success",
  TRIAL: "bg-primary/10 text-primary",
  PAUSED: "bg-warning/15 text-warning",
  CANCELLED: "bg-muted text-muted-foreground",
  EXPIRED: "bg-danger/10 text-danger",
};

export const EXPENSE_CATEGORIES = ["HOSTING", "DOMAIN", "SOFTWARE", "LLM_AI", "HARDWARE", "SERVICES", "MARKETING", "TRAVEL", "OTHER"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  HOSTING: "Hosting",
  DOMAIN: "Domains",
  SOFTWARE: "Software",
  LLM_AI: "LLM / AI",
  HARDWARE: "Hardware",
  SERVICES: "Services",
  MARKETING: "Marketing",
  TRAVEL: "Travel",
  OTHER: "Other",
};
export const RECURRENCES = ["NONE", "MONTHLY", "QUARTERLY", "ANNUAL"] as const;
export type Recurrence = (typeof RECURRENCES)[number];
export const RECURRENCE_LABELS: Record<Recurrence, string> = { NONE: "One-off", MONTHLY: "Monthly", QUARTERLY: "Quarterly", ANNUAL: "Yearly" };

export type Subscription = {
  id: string;
  provider: string;
  productName: string;
  category: SubscriptionCategory;
  accountEmail: string | null;
  ownerName: string | null;
  planName: string | null;
  amount: number | null;
  currency: string;
  billingCycle: BillingCycle;
  billingDate: string | null;
  renewalDate: string | null;
  seats: number | null;
  usageNotes: string | null;
  status: SubscriptionStatus;
  cancelledAt: string | null;
  projects: { projectId: string; allocationAmount: number | null; project: ProjectRef }[];
  _count: { invoices: number };
  monthlyCost: number;
  annualCost: number;
  nextRenewal: string | null;
  daysToRenewal: number | null;
  reminder: number | null;
};
export type SubscriptionInput = Partial<Pick<Subscription, "provider" | "productName" | "category" | "accountEmail" | "ownerName" | "planName" | "currency" | "billingCycle" | "billingDate" | "renewalDate" | "seats" | "usageNotes" | "status">> & {
  amount?: number | string | null;
  projects?: { id: string; allocationAmount: number | string | null }[];
};
export type Invoice = {
  id: string;
  invoiceNumber: string | null;
  invoiceDate: string;
  amount: number;
  currency: string;
  notes: string | null;
  attachment: { id: string; fileName: string; mimeType: string; sizeBytes: number } | null;
};
export type SubscriptionDashboard = {
  counts: { total: number; active: number; trial: number; cancelled: number; unassigned: number };
  monthly: Totals;
  annual: Totals;
  byCategory: Record<string, Totals>;
  upcoming: Subscription[];
  perProject: { project: ProjectRef; monthly: Totals }[];
};

export type Expense = {
  id: string;
  name: string;
  category: ExpenseCategory;
  amount: number;
  currency: string;
  expenseDate: string;
  provider: string | null;
  projectId: string | null;
  recurrence: Recurrence;
  notes: string | null;
  project: ProjectRef | null;
  attachment: { id: string; fileName: string; mimeType: string; sizeBytes: number } | null;
  monthlyEquivalent: number;
};
export type ExpenseInput = Partial<Pick<Expense, "name" | "category" | "currency" | "expenseDate" | "provider" | "projectId" | "recurrence" | "notes">> & { amount?: number | string };
export type ExpenseSummary = { byMonth: { month: string; totals: Totals }[]; byCategory: Record<string, Totals>; yearToDate: Totals; recurringMonthly: Totals; recurringCount: number };

export type CostSource = "HOSTING" | "DOMAIN" | "SUBSCRIPTION" | "EXPENSE";
export const COST_SOURCE_LABELS: Record<CostSource, string> = { HOSTING: "Hosting", DOMAIN: "Domain", SUBSCRIPTION: "Subscription", EXPENSE: "Recurring expense" };
export type CostItem = {
  source: CostSource;
  id: string;
  name: string;
  provider: string | null;
  category: string;
  amount: number | null;
  currency: string;
  cycle: "MONTHLY" | "QUARTERLY" | "SEMI_ANNUAL" | "ANNUAL" | "ONE_TIME" | "USAGE_BASED";
  cycleAssumed: boolean;
  monthly: number;
  annual: number;
  nextCharge: string | null;
  projects: { id: string; projectCode: string; name: string }[];
};
export type RecurringCosts = {
  items: CostItem[];
  monthly: Totals;
  annual: Totals;
  upcoming: { month: string; totals: Totals }[];
  dueSoon: { totals: Totals; count: number };
  byCategory: Record<string, Totals>;
  bySource: Partial<Record<CostSource, number>>;
  missingCost: number;
};

export type ReportInfo = { key: string; title: string; description: string };
export type Report = ReportInfo & { generatedAt: string; columns: { key: string; label: string }[]; rows: Record<string, string | number | boolean | null>[]; summary: Record<string, string | number | boolean | null> };

const json = (body: unknown) => ({ body: JSON.stringify(body) });
const query = (params: Record<string, string | number | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};

export const subscriptionsApi = {
  list: (params: { search?: string; category?: string; status?: string; projectId?: string } = {}) => apiFetch<Subscription[]>(`/subscriptions${query(params)}`),
  /** Totals for all subscriptions, or for one category. */
  dashboard: (category?: SubscriptionCategory) => apiFetch<SubscriptionDashboard>(`/subscriptions/dashboard${category ? `?category=${category}` : ""}`),
  create: (body: SubscriptionInput) => apiFetch<Subscription>("/subscriptions", { method: "POST", ...json(body) }),
  update: (id: string, body: SubscriptionInput) => apiFetch<Subscription>(`/subscriptions/${id}`, { method: "PATCH", ...json(body) }),
  setProjects: (id: string, projects: { id: string; allocationAmount: number | string | null }[]) => apiFetch<Subscription>(`/subscriptions/${id}/projects`, { method: "PUT", ...json({ projects }) }),
  remove: (id: string) => apiFetch<void>(`/subscriptions/${id}`, { method: "DELETE" }),
  invoices: (id: string) => apiFetch<Invoice[]>(`/subscriptions/${id}/invoices`),
  addInvoice: (id: string, form: FormData) => apiFetch<Invoice>(`/subscriptions/${id}/invoices`, { method: "POST", body: form }),
  removeInvoice: (invoiceId: string) => apiFetch<void>(`/subscriptions/invoices/${invoiceId}`, { method: "DELETE" }),
  invoiceUrl: (invoiceId: string) => `/api/subscriptions/invoices/${invoiceId}/file`,
};

export const expensesApi = {
  list: (params: { search?: string; category?: string; projectId?: string; recurrence?: string; from?: string; to?: string } = {}) => apiFetch<Expense[]>(`/expenses${query(params)}`),
  summary: () => apiFetch<ExpenseSummary>("/expenses/summary"),
  recurring: () => apiFetch<RecurringCosts>("/expenses/recurring"),
  create: (body: ExpenseInput) => apiFetch<Expense>("/expenses", { method: "POST", ...json(body) }),
  update: (id: string, body: ExpenseInput) => apiFetch<Expense>(`/expenses/${id}`, { method: "PATCH", ...json(body) }),
  remove: (id: string) => apiFetch<void>(`/expenses/${id}`, { method: "DELETE" }),
  attach: (id: string, form: FormData) => apiFetch<Expense>(`/expenses/${id}/receipt`, { method: "POST", body: form }),
  receiptUrl: (id: string) => `/api/expenses/${id}/receipt`,
};

export const reportsApi = {
  catalogue: () => apiFetch<ReportInfo[]>("/reports"),
  get: (key: string) => apiFetch<Report>(`/reports/${key}`),
  downloadUrl: (key: string, format: "csv" | "json" | "md") => `/api/reports/${key}?format=${format}`,
};

export const formatTotals = (totals: Totals | undefined) => {
  const entries = Object.entries(totals ?? {});
  if (!entries.length) return "—";
  return entries
    .map(([currency, amount]) => {
      try {
        return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
      } catch {
        return `${currency} ${amount.toFixed(0)}`;
      }
    })
    .join(" + ");
};

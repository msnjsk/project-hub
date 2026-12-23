import type { BillingCycle, ExpenseRecurrence } from "@prisma/client";

/** Months covered by one charge. One-time charges have no recurring cost. */
const CYCLE_MONTHS: Record<BillingCycle, number | null> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMI_ANNUAL: 6,
  ANNUAL: 12,
  ONE_TIME: null,
  // Usage-based amounts are recorded as a typical month.
  USAGE_BASED: 1,
};
const RECURRENCE_MONTHS: Record<ExpenseRecurrence, number | null> = { NONE: null, MONTHLY: 1, QUARTERLY: 3, ANNUAL: 12 };

const round2 = (value: number) => Math.round(value * 100) / 100;

export function monthlyEquivalent(amount: number | null, cycle: BillingCycle): number {
  const months = CYCLE_MONTHS[cycle];
  if (amount === null || months === null) return 0;
  return round2(amount / months);
}

export function annualEquivalent(amount: number | null, cycle: BillingCycle): number {
  const months = CYCLE_MONTHS[cycle];
  if (amount === null || months === null) return 0;
  return round2((amount * 12) / months);
}

export function recurringMonthly(amount: number, recurrence: ExpenseRecurrence): number {
  const months = RECURRENCE_MONTHS[recurrence];
  return months === null ? 0 : round2(amount / months);
}

/** Adds amounts per currency: { INR: 1200, USD: 40 }. Currencies are never converted. */
export function sumByCurrency(items: { amount: number; currency: string }[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const item of items) totals[item.currency] = round2((totals[item.currency] ?? 0) + item.amount);
  return totals;
}

/** The next renewal on or after `from`, rolling a past date forward by the billing cycle. */
export function nextRenewal(date: Date | null, cycle: BillingCycle, from = new Date()): Date | null {
  if (!date) return null;
  const months = CYCLE_MONTHS[cycle];
  if (months === null || cycle === "USAGE_BASED") return date;
  const result = new Date(date);
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  let guard = 0;
  while (result.getTime() < start && guard++ < 1200) result.setUTCMonth(result.getUTCMonth() + months);
  return result;
}

/** "2026-12" for grouping by month. */
export const monthKey = (date: Date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

/** The last `count` month keys ending with the month of `now`, oldest first. */
export function lastMonths(count: number, now = new Date()): string[] {
  const keys: string[] = [];
  for (let offset = count - 1; offset >= 0; offset--) keys.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1))));
  return keys;
}

export type AttachmentKind = { extension: "pdf" | "png" | "jpg"; mimeType: string };

/** Invoices and receipts: PDF, PNG or JPEG, checked by content, not by name. */
export function inspectReceipt(bytes: Buffer): AttachmentKind | null {
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return { extension: "pdf", mimeType: "application/pdf" };
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { extension: "png", mimeType: "image/png" };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { extension: "jpg", mimeType: "image/jpeg" };
  return null;
}

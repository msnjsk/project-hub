import { today } from "../work/work.rules";

const DAY = 86_400_000;

export type ExpiryState = "expired" | "due_soon" | "ok" | "none";

/** Whole days from today to a date (negative when past). */
export function daysUntil(date: Date | null, now = new Date()): number | null {
  if (!date) return null;
  return Math.round((date.getTime() - today(now).getTime()) / DAY);
}

export function expiryState(date: Date | null, warnDays = 30, now = new Date()): ExpiryState {
  const days = daysUntil(date, now);
  if (days === null) return "none";
  if (days < 0) return "expired";
  return days <= warnDays ? "due_soon" : "ok";
}

/** The reminder bucket a renewal falls in, e.g. [30, 15, 7] → 7 when 5 days away. */
export function reminderBucket(days: number | null, reminderDays: number[]): number | null {
  if (days === null || days < 0) return null;
  const sorted = [...reminderDays].sort((a, b) => a - b);
  return sorted.find((limit) => days <= limit) ?? null;
}

/**
 * A safe link to the vault item: the reference itself when it is an http(s)
 * URL, otherwise the configured template with {id} filled in.
 */
export function vaultAccessUrl(reference: string | null, template: string | undefined): string | null {
  if (!reference) return null;
  const trimmed = reference.trim();
  if (/^https:\/\/\S+$/i.test(trimmed) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/\S*$/i.test(trimmed)) return trimmed;
  if (template && template.includes("{id}") && /^[\w.:-]{1,200}$/.test(trimmed)) return template.replace("{id}", encodeURIComponent(trimmed));
  return null;
}

/** Hostnames such as example.com or app.example.co.in (no scheme, path or port). */
export const DOMAIN_PATTERN = /^(?=.{1,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** IPv4 or IPv6, loosely. */
export const IP_PATTERN = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}|[0-9a-f:]{2,39})$/i;

import type { HostingServiceStatus } from "@prisma/client";

import { projectForDomain, type ProjectUrls } from "../infrastructure/domain-links";
import type { HDomainDetails, HostingerSnapshot, HSubscription, HVirtualMachine } from "./hostinger.client";

/**
 * Pure rules that turn a Hostinger snapshot into a sync plan against the hub's
 * hosting accounts, services and domains. Only fields Hostinger knows are ever
 * written; notes, vault references, SSL, backups, monitoring and project links
 * the user set by hand are left alone, and a value Hostinger does not report
 * never clears one the hub already has.
 */

export const ACCOUNT_REF = "hostinger:account";
export const vpsRef = (id: number) => `hostinger:vps:${id}`;
export const hostingRef = (orderId: number) => `hostinger:hosting:${orderId}`;
export const domainRef = (name: string) => `hostinger:domain:${name}`;
export const emailRef = (orderId: string) => `hostinger:email:${orderId}`;

export type ExistingAccount = { id: string; provider: string; accountName: string | null; accountIdentifier: string | null; externalRef: string | null };
export type ExistingService = {
  id: string;
  name: string;
  serviceType: string;
  hostingAccountId: string | null;
  domain: string | null;
  serverIp: string | null;
  operatingSystem: string | null;
  cpu: string | null;
  ram: string | null;
  storage: string | null;
  status: HostingServiceStatus;
  renewalDate: Date | null;
  cost: { toString(): string } | null;
  currency: string;
  billingCycle: string | null;
  externalRef: string | null;
};
export type ExistingDomain = {
  id: string;
  name: string;
  registrar: string | null;
  hostingAccountId: string | null;
  hostingServiceId: string | null;
  projectId: string | null;
  registeredOn: Date | null;
  expiryDate: Date | null;
  autoRenew: boolean;
  dnsProvider: string | null;
  renewalCost: { toString(): string } | null;
  currency: string;
};
export type { ProjectUrls } from "../infrastructure/domain-links";
export { projectForDomain } from "../infrastructure/domain-links";

export type Existing = { accounts: ExistingAccount[]; services: ExistingService[]; domains: ExistingDomain[]; projects: ProjectUrls[] };

export type FieldValue = string | number | boolean | null;
export type Change = { field: string; from: FieldValue; to: FieldValue };
export type PlanKind = "account" | "service" | "domain";
export type PlanItem = {
  ref: string;
  kind: PlanKind;
  action: "create" | "update" | "unchanged";
  label: string;
  /** Short description for the preview, e.g. "VPS · KVM 2 · 1.2.3.4". */
  detail: string;
  existingId: string | null;
  changes: Change[];
  /** Values to write. Dates are YYYY-MM-DD; links are refs resolved when applying. */
  data: Record<string, FieldValue>;
  /** Written only when the row is created. */
  createOnly: Record<string, FieldValue>;
};
export type SyncPlan = { items: PlanItem[]; warnings: string[]; fetchedAt: string };

/** Link fields: set when empty, never replaced, so links made by hand win. */
const LINK_FIELDS = new Set(["accountRef", "serviceRef", "projectId"]);

const day = (value: string | null | undefined) => (value ? value.slice(0, 10) : null);
const dayOf = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);
const money = (cents: number | null | undefined) => (typeof cents === "number" && Number.isFinite(cents) ? Math.round(cents) / 100 : null);

export function billingCycle(sub: Pick<HSubscription, "billing_period" | "billing_period_unit">): string | null {
  const unit = sub.billing_period_unit?.toLowerCase();
  const months = unit === "month" ? sub.billing_period : unit === "year" ? sub.billing_period * 12 : null;
  return ({ 1: "MONTHLY", 3: "QUARTERLY", 6: "SEMI_ANNUAL", 12: "ANNUAL" } as Record<number, string>)[months ?? -1] ?? null;
}

/** 8192 (MB) -> "8 GB"; 1536 -> "1.5 GB"; 512 -> "512 MB". */
export function megabytes(value: number | null | undefined): string | null {
  if (!value || value <= 0) return null;
  if (value < 1024) return `${value} MB`;
  const gb = value / 1024;
  return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
}

export function vpsStatus(state: string): HostingServiceStatus {
  if (state === "suspended" || state === "suspending") return "SUSPENDED";
  if (state === "destroyed" || state === "destroying") return "DECOMMISSIONED";
  if (state === "stopped" || state === "error") return "INACTIVE";
  return "ACTIVE";
}

export function orderStatus(status: string): HostingServiceStatus {
  const value = status.toLowerCase();
  if (value === "active") return "ACTIVE";
  if (value.includes("suspend")) return "SUSPENDED";
  if (/cancel|expire|delete|destroy|terminat/.test(value)) return "DECOMMISSIONED";
  return "INACTIVE";
}

export function mailStatus(status: string): HostingServiceStatus {
  if (status === "active") return "ACTIVE";
  if (status === "suspended") return "SUSPENDED";
  return "INACTIVE";
}

/** Who runs a domain's DNS, from its nameservers. */
export function dnsProviderFrom(details: HDomainDetails | undefined): string | null {
  const servers = Object.values(details?.name_servers ?? {}).filter((value): value is string => typeof value === "string" && value.length > 0).map((value) => value.toLowerCase());
  if (!servers.length) return null;
  const all = servers.join(" ");
  if (/hostinger|dns-parking|main-hosting/.test(all)) return "Hostinger";
  if (/cloudflare/.test(all)) return "Cloudflare";
  if (/awsdns/.test(all)) return "Amazon Route 53";
  if (/googledomains|google\.com|domains\.google/.test(all)) return "Google Cloud DNS";
  if (/azure-dns/.test(all)) return "Azure DNS";
  if (/digitalocean/.test(all)) return "DigitalOcean";
  if (/vercel-dns/.test(all)) return "Vercel";
  return servers[0]!.slice(0, 100);
}

/** "hostinger_business" -> "Business"; "premium_web_hosting" -> "Premium Web Hosting". */
export function planLabel(name: string | null | undefined): string {
  if (!name) return "Web hosting";
  const words = name.replace(/^hostinger[_-]?/i, "").split(/[_\s-]+/).filter(Boolean);
  return words.length ? words.map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ") : "Web hosting";
}

const DAY_MS = 86_400_000;
/** How long before a domain expires Hostinger may bill its renewal. */
const RENEWAL_WINDOW_DAYS = 60;

/**
 * Pairs domains with the subscriptions that renew them. A subscription whose
 * name contains the domain wins. Otherwise Hostinger names them only by
 * extension (".COM Domain"), so a domain takes the unused subscription for its
 * extension whose next billing date falls closest before its expiry, within
 * RENEWAL_WINDOW_DAYS. Each subscription pays for one domain.
 */
export function matchDomainSubscriptions(domains: { name: string; expiresAt: string | null }[], subscriptions: HSubscription[]): Map<string, HSubscription> {
  const result = new Map<string, HSubscription>();
  const used = new Set<string>();
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const domain of domains) {
    const pattern = new RegExp(`(^|[^a-z0-9.-])${escape(domain.name)}($|[^a-z0-9.-])`, "i");
    const named = subscriptions.find((sub) => !used.has(sub.id) && pattern.test(sub.name));
    if (named) {
      result.set(domain.name, named);
      used.add(named.id);
    }
  }
  // Per extension, walk domains and subscriptions in date order. Renewals are
  // billed a fixed time before expiry, so the order of the two lists agrees.
  const byTld = new Map<string, { name: string; expiry: number }[]>();
  for (const domain of domains) {
    const expiry = domain.expiresAt ? Date.parse(domain.expiresAt) : NaN;
    if (result.has(domain.name) || Number.isNaN(expiry)) continue;
    const tld = domain.name.slice(domain.name.lastIndexOf(".")).toLowerCase();
    byTld.set(tld, [...(byTld.get(tld) ?? []), { name: domain.name, expiry }]);
  }
  for (const [tld, list] of byTld) {
    const pattern = new RegExp(`^${escape(tld)}\\s+domain\\b`, "i");
    const subs = subscriptions.filter((sub) => !used.has(sub.id) && pattern.test(sub.name.trim()));
    for (const [name, sub] of pairByRenewal(list.map((domain) => ({ key: domain.name, expiry: domain.expiry })), subs)) {
      result.set(name, sub);
      used.add(sub.id);
    }
  }
  return result;
}

/**
 * Pairs items with subscriptions by date order: renewals are billed a fixed
 * time before expiry (0–RENEWAL_WINDOW_DAYS days), so sorted by date the two
 * lists line up. Items without a match are left out.
 */
function pairByRenewal(items: { key: string; expiry: number }[], subscriptions: HSubscription[]): Map<string, HSubscription> {
  const result = new Map<string, HSubscription>();
  const subs = subscriptions
    .map((sub) => ({ sub, billed: Date.parse(sub.next_billing_at ?? sub.expires_at ?? "") }))
    .filter((entry) => !Number.isNaN(entry.billed))
    .sort((a, b) => a.billed - b.billed);
  let next = 0;
  for (const item of [...items].filter((entry) => !Number.isNaN(entry.expiry)).sort((a, b) => a.expiry - b.expiry)) {
    while (next < subs.length) {
      const gap = (item.expiry - subs[next]!.billed) / DAY_MS;
      if (gap > RENEWAL_WINDOW_DAYS) {
        next++; // Billed too early for this or any later item.
        continue;
      }
      if (gap >= -1) {
        result.set(item.key, subs[next]!.sub);
        next++;
      }
      break; // Billed after this item expires: it belongs to a later one.
    }
  }
  return result;
}

/** Subscriptions bought together with something are created within this many days of it. */
const PURCHASE_WINDOW_DAYS = 3;

/**
 * Pairs email orders with their "… Business Email" subscriptions, which name
 * neither the order nor the domain. Each order takes the email subscription
 * created closest to it (both are made by the same purchase); any left over are
 * paired by renewal date.
 */
export function matchEmailSubscriptions(orders: { id: string; createdAt: string; expiresAt: string | null }[], subscriptions: HSubscription[]): Map<string, HSubscription> {
  const result = new Map<string, HSubscription>();
  const used = new Set<string>();
  const emailSubs = subscriptions.filter((sub) => /\bemail\b/i.test(sub.name));
  const candidates: { order: string; sub: HSubscription; diff: number }[] = [];
  for (const order of orders) {
    const created = Date.parse(order.createdAt);
    for (const sub of emailSubs) {
      const diff = Math.abs(Date.parse(sub.created_at) - created) / DAY_MS;
      if (!Number.isNaN(diff) && diff <= PURCHASE_WINDOW_DAYS) candidates.push({ order: order.id, sub, diff });
    }
  }
  for (const { order, sub } of candidates.sort((a, b) => a.diff - b.diff)) {
    if (result.has(order) || used.has(sub.id)) continue;
    result.set(order, sub);
    used.add(sub.id);
  }
  const rest = orders.filter((order) => !result.has(order.id) && order.expiresAt).map((order) => ({ key: order.id, expiry: Date.parse(order.expiresAt!) }));
  for (const [order, sub] of pairByRenewal(rest, emailSubs.filter((sub) => !used.has(sub.id)))) result.set(order, sub);
  return result;
}

/** One entry per name: Hostinger can list a domain twice (e.g. a free domain later registered). */
export function uniqueDomains(entries: HostingerSnapshot["domains"]) {
  const rank = (entry: HostingerSnapshot["domains"][number]) =>
    (entry.status === "active" ? 4 : 0) + (entry.type === "domain" || entry.type === "domain_transfer" ? 2 : 0) + (entry.expires_at ? 1 : 0);
  const best = new Map<string, HostingerSnapshot["domains"][number]>();
  for (const entry of entries) {
    if (!entry.domain || entry.status === "deleted") continue;
    const name = entry.domain.toLowerCase().replace(/\.$/, "");
    const current = best.get(name);
    if (!current || rank(entry) > rank(current) || (rank(entry) === rank(current) && (entry.expires_at ?? "") > (current.expires_at ?? ""))) best.set(name, entry);
  }
  return [...best.entries()].map(([name, entry]) => ({ name, entry }));
}

function billing(sub: HSubscription | undefined | null): Record<string, FieldValue> {
  if (!sub) return {};
  return {
    renewalDate: day(sub.next_billing_at ?? sub.expires_at),
    cost: money(sub.renewal_price ?? sub.total_price),
    currency: sub.currency_code?.toUpperCase().slice(0, 3) || null,
    billingCycle: billingCycle(sub),
  };
}

function compare(field: string, from: FieldValue, to: FieldValue): boolean {
  if (to === null || to === undefined) return false;
  if (LINK_FIELDS.has(field)) return from === null;
  if (typeof to === "number") return from === null || Number(from) !== to;
  return from !== to;
}

function makeItem(
  base: Omit<PlanItem, "action" | "changes" | "existingId">,
  existing: { id: string; values: Record<string, FieldValue> } | null,
): PlanItem {
  if (!existing) {
    const changes = Object.entries(base.data)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([field, to]) => ({ field, from: null, to }));
    return { ...base, action: "create", existingId: null, changes };
  }
  const changes = Object.entries(base.data)
    .filter(([field, to]) => compare(field, existing.values[field] ?? null, to))
    .map(([field, to]) => ({ field, from: existing.values[field] ?? null, to }));
  return { ...base, action: changes.length ? "update" : "unchanged", existingId: existing.id, changes };
}

export function buildPlan(snapshot: HostingerSnapshot, existing: Existing): SyncPlan {
  const items: PlanItem[] = [];
  const subscriptions = new Map(snapshot.subscriptions.map((sub) => [sub.id, sub]));
  const clientId = snapshot.orders[0]?.client_id ?? null;

  // The Hostinger account: the linked one, or an unlinked account whose provider is Hostinger.
  const account =
    existing.accounts.find((row) => row.externalRef === ACCOUNT_REF) ??
    existing.accounts.find((row) => !row.externalRef && /hostinger/i.test(row.provider)) ??
    null;
  items.push(
    makeItem(
      {
        ref: ACCOUNT_REF,
        kind: "account",
        label: account?.accountName || "Hostinger",
        detail: "Hosting account",
        data: { provider: "Hostinger", accountName: account?.accountName ? null : "Hostinger", accountIdentifier: clientId ? String(clientId) : null },
        createOnly: { notes: "Kept in step with the Hostinger API by Sync from Hostinger." },
      },
      account ? { id: account.id, values: { provider: account.provider, accountName: account.accountName, accountIdentifier: account.accountIdentifier } } : null,
    ),
  );

  const usedServices = new Set<string>();
  const serviceValues = (row: ExistingService): Record<string, FieldValue> => ({
    accountRef: row.hostingAccountId,
    name: row.name,
    serviceType: row.serviceType,
    domain: row.domain,
    serverIp: row.serverIp,
    operatingSystem: row.operatingSystem,
    cpu: row.cpu,
    ram: row.ram,
    storage: row.storage,
    status: row.status,
    renewalDate: dayOf(row.renewalDate),
    cost: row.cost === null ? null : Number(row.cost.toString()),
    currency: row.currency,
    billingCycle: row.billingCycle,
  });
  const claim = (ref: string, fallback: (row: ExistingService) => boolean) => {
    const row = existing.services.find((service) => service.externalRef === ref) ?? existing.services.find((service) => !service.externalRef && !usedServices.has(service.id) && fallback(service)) ?? null;
    if (row) usedServices.add(row.id);
    return row;
  };

  const dataCenters = new Map(snapshot.dataCenters.map((dc) => [dc.id, dc]));
  for (const vm of snapshot.virtualMachines) {
    const ip = vm.ipv4?.[0]?.address ?? null;
    const ref = vpsRef(vm.id);
    const row = claim(ref, (service) => (ip !== null && service.serverIp === ip) || service.name.toLowerCase() === vm.hostname.toLowerCase());
    const dc = vm.data_center_id ? dataCenters.get(vm.data_center_id) : undefined;
    const where = dc ? [dc.city, dc.location?.toUpperCase()].filter(Boolean).join(", ") : null;
    items.push(
      makeItem(
        {
          ref,
          kind: "service",
          label: vm.hostname,
          detail: ["VPS", vm.plan, ip, where].filter(Boolean).join(" · "),
          data: {
            accountRef: ACCOUNT_REF,
            name: row ? null : vm.hostname.slice(0, 200),
            serviceType: "VPS",
            serverIp: ip,
            operatingSystem: vm.template?.name?.slice(0, 100) ?? null,
            cpu: vm.cpus ? `${vm.cpus} vCPU` : null,
            ram: megabytes(vm.memory),
            storage: megabytes(vm.disk),
            status: vpsStatus(vm.state),
            ...billing(vm.subscription_id ? subscriptions.get(vm.subscription_id) : null),
          },
          createOnly: { notes: vpsNote(vm, where) },
        },
        row ? { id: row.id, values: serviceValues(row) } : null,
      ),
    );
  }

  const websitesByOrder = new Map<number, typeof snapshot.websites>();
  for (const site of snapshot.websites) websitesByOrder.set(site.order_id, [...(websitesByOrder.get(site.order_id) ?? []), site]);
  const serviceRefForDomain = new Map<string, string>();
  for (const order of snapshot.orders) {
    const sites = websitesByOrder.get(order.id) ?? [];
    const main = sites.find((site) => site.vhost_type === "main" && site.domain) ?? sites.find((site) => site.domain) ?? null;
    const mainDomain = main?.domain?.toLowerCase() ?? null;
    const ref = hostingRef(order.id);
    for (const site of sites) if (site.domain) serviceRefForDomain.set(site.domain.toLowerCase(), ref);
    const row = claim(ref, (service) => service.serviceType === "SHARED_HOSTING" && mainDomain !== null && service.domain === mainDomain);
    const label = `${planLabel(order.plan?.name)}${mainDomain ? ` · ${mainDomain}` : ` · order ${order.id}`}`;
    items.push(
      makeItem(
        {
          ref,
          kind: "service",
          label,
          detail: ["Web hosting", `${sites.length} website${sites.length === 1 ? "" : "s"}`, order.status].join(" · "),
          data: {
            accountRef: ACCOUNT_REF,
            name: row ? null : label.slice(0, 200),
            serviceType: "SHARED_HOSTING",
            domain: mainDomain,
            status: orderStatus(order.status),
            ...billing(order.subscription_id ? subscriptions.get(order.subscription_id) : null),
          },
          createOnly: {
            notes: sites.length
              ? `Hostinger ${planLabel(order.plan?.name)} hosting (order ${order.id}). Websites: ${sites.map((site) => `${site.domain ?? "?"} (${site.website_type})`).join(", ")}.`.slice(0, 5000)
              : `Hostinger ${planLabel(order.plan?.name)} hosting (order ${order.id}).`,
          },
        },
        row ? { id: row.id, values: serviceValues(row) } : null,
      ),
    );
  }

  const mailSubs = matchEmailSubscriptions(
    snapshot.mailOrders.map((order) => ({ id: order.id, createdAt: order.created_at, expiresAt: order.expires_at })),
    snapshot.subscriptions,
  );
  for (const order of snapshot.mailOrders) {
    const domain = order.domain?.name?.toLowerCase() ?? null;
    const ref = emailRef(order.id);
    const row = claim(ref, (service) => service.serviceType === "EMAIL" && domain !== null && service.domain === domain);
    // "Starter Business Email Free Trial" -> "Starter Business Email"; the trial shows in the detail and notes.
    const title = order.plan?.title?.trim().replace(/\s*\(?free trial\)?$/i, "") || "Business Email";
    const trial = order.is_trial || /free trial/i.test(order.plan?.title ?? "");
    const label = `${title} · ${domain ?? `order ${order.id}`}`;
    const boxes = snapshot.mailboxes[order.id] ?? [];
    items.push(
      makeItem(
        {
          ref,
          kind: "service",
          label,
          detail: ["Email", `${boxes.length} of ${order.seats} mailbox${order.seats === 1 ? "" : "es"} in use`, trial ? "trial" : null, order.status.replace(/_/g, " ")].filter(Boolean).join(" · "),
          data: {
            accountRef: ACCOUNT_REF,
            name: row ? null : label.slice(0, 200),
            serviceType: "EMAIL",
            domain,
            status: mailStatus(order.status),
            ...billing(mailSubs.get(order.id)),
          },
          createOnly: {
            notes: [
              `Hostinger ${title}${trial ? " (trial)" : ""}, ${order.seats} mailbox seat${order.seats === 1 ? "" : "s"}.`,
              boxes.length ? `Mailboxes: ${boxes.map((box) => box.address).join(", ")}.` : "No mailboxes yet.",
              "Mailbox passwords belong in the password vault.",
            ].join(" ").slice(0, 5000),
          },
        },
        row ? { id: row.id, values: serviceValues(row) } : null,
      ),
    );
  }

  const domainsByName = new Map(existing.domains.map((row) => [row.name.toLowerCase(), row]));
  const portfolio = uniqueDomains(snapshot.domains);
  const domainSubs = matchDomainSubscriptions(
    portfolio.map(({ name, entry }) => ({ name, expiresAt: snapshot.domainDetails[name]?.expires_at ?? entry.expires_at })),
    snapshot.subscriptions.filter((sub) => !snapshot.orders.some((order) => order.subscription_id === sub.id) && !snapshot.virtualMachines.some((vm) => vm.subscription_id === sub.id)),
  );
  for (const { name, entry } of portfolio) {
    const details = snapshot.domainDetails[name];
    const row = domainsByName.get(name) ?? null;
    const sub = domainSubs.get(name) ?? null;
    const project = projectForDomain(name, existing.projects);
    const subBilling = billing(sub);
    items.push(
      makeItem(
        {
          ref: domainRef(name),
          kind: "domain",
          label: name,
          detail: [entry.type === "free_domain" ? "Free domain" : "Domain", entry.status, entry.expires_at ? `expires ${day(entry.expires_at)}` : null].filter(Boolean).join(" · "),
          data: {
            registrar: "Hostinger",
            accountRef: ACCOUNT_REF,
            serviceRef: serviceRefForDomain.get(name) ?? null,
            projectId: project?.id ?? null,
            registeredOn: day(details?.registered_at ?? entry.created_at),
            expiryDate: day(details?.expires_at ?? entry.expires_at),
            autoRenew: sub ? sub.is_auto_renewed : null,
            dnsProvider: dnsProviderFrom(details),
            renewalCost: (subBilling.cost as number | null | undefined) ?? null,
            currency: (subBilling.currency as string | null | undefined) ?? null,
          },
          createOnly: { notes: entry.status === "active" ? null : `Hostinger reports this domain as ${entry.status}.` },
        },
        row
          ? {
              id: row.id,
              values: {
                registrar: row.registrar,
                accountRef: row.hostingAccountId,
                serviceRef: row.hostingServiceId,
                projectId: row.projectId,
                registeredOn: dayOf(row.registeredOn),
                expiryDate: dayOf(row.expiryDate),
                autoRenew: row.autoRenew,
                dnsProvider: row.dnsProvider,
                renewalCost: row.renewalCost === null ? null : Number(row.renewalCost.toString()),
                currency: row.currency,
              },
            }
          : null,
      ),
    );
  }

  return { items, warnings: snapshot.warnings, fetchedAt: snapshot.fetchedAt };
}

function vpsNote(vm: HVirtualMachine, where: string | null) {
  return [`Hostinger ${vm.plan ?? "VPS"} (VM ${vm.id})`, where ? `in ${where}` : null, vm.ipv6?.[0]?.address ? `IPv6 ${vm.ipv6[0].address}` : null].filter(Boolean).join(", ") + ".";
}

import { Injectable } from "@nestjs/common";

import { toNumber } from "../common/money";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import { daysUntil, reminderBucket } from "./infrastructure.rules";

export type RenewalKind = "HOSTING_ACCOUNT" | "HOSTING_SERVICE" | "SSL_CERTIFICATE" | "DOMAIN" | "SUBSCRIPTION";

export type Renewal = {
  kind: RenewalKind;
  id: string;
  name: string;
  detail: string | null;
  date: Date;
  daysLeft: number;
  state: "expired" | "due";
  /** The reminder threshold this renewal falls in, e.g. 7 when 5 days away. */
  reminder: number | null;
  cost: number | null;
  currency: string | null;
  autoRenew: boolean | null;
  href: string;
};

/** Upcoming renewals and expiries across the inventory (PRD §3.9, §3.13). */
@Injectable()
export class RenewalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async upcoming(days: number, includeExpired: boolean) {
    const reminderDays = await this.settings.reminderDays();
    const horizon = new Date(Date.now() + days * 86_400_000);
    const range = { lte: horizon, ...(includeExpired ? {} : { gte: startOfToday() }) };

    const [accounts, services, sslServices, domains, sslDomains, subscriptions] = await Promise.all([
      this.prisma.hostingAccount.findMany({ where: { renewalDate: range } }),
      this.prisma.hostingService.findMany({ where: { renewalDate: range, status: { in: ["ACTIVE", "SUSPENDED"] } }, include: { account: { select: { provider: true } } } }),
      this.prisma.hostingService.findMany({ where: { sslExpiry: range, status: { in: ["ACTIVE", "SUSPENDED"] } } }),
      this.prisma.domain.findMany({ where: { expiryDate: range } }),
      this.prisma.domain.findMany({ where: { sslExpiry: range } }),
      this.prisma.subscription.findMany({ where: { renewalDate: range, cancelledAt: null, status: "ACTIVE" } }),
    ]);

    const make = (item: Omit<Renewal, "daysLeft" | "state" | "reminder">): Renewal => {
      const daysLeft = daysUntil(item.date) ?? 0;
      return { ...item, daysLeft, state: daysLeft < 0 ? "expired" : "due", reminder: reminderBucket(daysLeft, reminderDays) };
    };

    const items: Renewal[] = [
      ...accounts.map((row) =>
        make({ kind: "HOSTING_ACCOUNT", id: row.id, name: row.accountName ? `${row.provider} — ${row.accountName}` : row.provider, detail: row.plan, date: row.renewalDate!, cost: toNumber(row.cost), currency: row.currency, autoRenew: null, href: `/hosting?account=${row.id}` }),
      ),
      ...services.map((row) =>
        make({ kind: "HOSTING_SERVICE", id: row.id, name: row.name, detail: row.account?.provider ?? row.serviceType, date: row.renewalDate!, cost: toNumber(row.cost), currency: row.currency, autoRenew: null, href: `/hosting?service=${row.id}` }),
      ),
      ...sslServices.map((row) =>
        make({ kind: "SSL_CERTIFICATE", id: row.id, name: row.domain ?? row.name, detail: row.sslProvider, date: row.sslExpiry!, cost: null, currency: null, autoRenew: null, href: `/hosting?service=${row.id}` }),
      ),
      ...domains.map((row) =>
        make({ kind: "DOMAIN", id: row.id, name: row.name, detail: row.registrar, date: row.expiryDate!, cost: toNumber(row.renewalCost), currency: row.currency, autoRenew: row.autoRenew, href: `/domains?focus=${row.id}` }),
      ),
      ...sslDomains.map((row) =>
        make({ kind: "SSL_CERTIFICATE", id: row.id, name: row.name, detail: row.sslProvider, date: row.sslExpiry!, cost: null, currency: null, autoRenew: null, href: `/domains?focus=${row.id}` }),
      ),
      ...subscriptions.map((row) =>
        make({ kind: "SUBSCRIPTION", id: row.id, name: `${row.provider} ${row.productName}`, detail: row.planName, date: row.renewalDate!, cost: toNumber(row.amount), currency: row.currency, autoRenew: null, href: "/subscriptions" }),
      ),
    ].sort((a, b) => a.date.getTime() - b.date.getTime() || a.name.localeCompare(b.name));

    return {
      reminderDays,
      days,
      items,
      counts: {
        expired: items.filter((item) => item.state === "expired").length,
        due: items.filter((item) => item.state === "due").length,
        byReminder: Object.fromEntries(reminderDays.map((limit) => [limit, items.filter((item) => item.reminder === limit).length])),
      },
    };
  }

  /** Counts for the hosting overview dashboard. */
  async overview() {
    const [services, accounts, domains, credentials, linkedProjects, renewals] = await Promise.all([
      this.prisma.hostingService.findMany({ select: { status: true, renewalDate: true, sslExpiry: true, cost: true, currency: true, billingCycle: true, serviceType: true } }),
      this.prisma.hostingAccount.count(),
      this.prisma.domain.findMany({ select: { expiryDate: true, sslExpiry: true } }),
      this.prisma.credential.findMany({ select: { category: true, lastVerifiedAt: true } }),
      this.prisma.projectHosting.findMany({ distinct: ["projectId"], select: { projectId: true } }),
      this.upcoming(30, true),
    ]);
    const isPast = (date: Date | null) => date !== null && (daysUntil(date) ?? 0) < 0;
    const active = services.filter((service) => service.status === "ACTIVE");
    const expired = active.filter((service) => isPast(service.renewalDate) || isPast(service.sslExpiry));
    const byType: Record<string, number> = {};
    for (const service of services) byType[service.serviceType] = (byType[service.serviceType] ?? 0) + 1;
    const staleLimit = Date.now() - 180 * 86_400_000;

    return {
      services: {
        total: services.length,
        active: active.length - expired.length,
        inactive: services.length - active.length,
        expired: expired.length,
        byType,
      },
      accounts,
      domains: { total: domains.length, expired: domains.filter((domain) => isPast(domain.expiryDate)).length, sslExpired: domains.filter((domain) => isPast(domain.sslExpiry)).length },
      credentials: { total: credentials.length, needsVerification: credentials.filter((item) => !item.lastVerifiedAt || item.lastVerifiedAt.getTime() < staleLimit).length },
      projectsWithHosting: linkedProjects.length,
      renewals: { counts: renewals.counts, next: renewals.items.slice(0, 8) },
    };
  }
}

function startOfToday() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

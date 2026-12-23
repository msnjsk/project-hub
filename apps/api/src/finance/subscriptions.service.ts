import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma, SubscriptionCategory } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { refuseSecretsIn, toNumber } from "../common/money";
import { PROJECT_REF, projectOrThrow } from "../common/project-access";
import type { UploadedFileData } from "../documents/documents.service";
import { daysUntil, reminderBucket } from "../infrastructure/infrastructure.rules";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "../settings/settings.service";
import { FinanceFilesService } from "./finance-files.service";
import { annualEquivalent, monthlyEquivalent, nextRenewal, sumByCurrency } from "./finance.rules";
import type { AllocationsInput, CreateSubscriptionInput, InvoiceBody, ListSubscriptionsQuery, UpdateSubscriptionInput } from "./finance.schemas";

const INCLUDE = {
  projects: { include: { project: PROJECT_REF }, orderBy: { createdAt: "asc" } },
  _count: { select: { invoices: true } },
} satisfies Prisma.SubscriptionInclude;
type SubscriptionRow = Prisma.SubscriptionGetPayload<{ include: typeof INCLUDE }>;

const COUNTED = new Set(["ACTIVE", "TRIAL"]);

/** Software, LLM and tooling subscriptions with project allocations and invoices (PRD §3.13). */
@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly files: FinanceFilesService,
    private readonly settings: SettingsService,
  ) {}

  async list(query: ListSubscriptionsQuery) {
    const and: Prisma.SubscriptionWhereInput[] = [];
    if (query.search) and.push({ OR: ["provider", "productName", "planName", "ownerName", "accountEmail"].map((field) => ({ [field]: { contains: query.search, mode: "insensitive" } })) });
    if (query.category.length) and.push({ category: { in: query.category } });
    if (query.status.length) and.push({ status: { in: query.status } });
    if (query.projectId) and.push({ projects: { some: { projectId: query.projectId } } });
    const rows = await this.prisma.subscription.findMany({ where: { AND: and }, include: INCLUDE, orderBy: [{ provider: "asc" }, { productName: "asc" }] });
    const reminderDays = await this.settings.reminderDays();
    let presented = rows.map((row) => present(row, reminderDays));
    if (query.renewingWithin) presented = presented.filter((row) => row.daysToRenewal !== null && row.daysToRenewal >= 0 && row.daysToRenewal <= query.renewingWithin!);
    return presented;
  }

  async get(id: string) {
    const row = await this.prisma.subscription.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new NotFoundException("Subscription not found.");
    return present(row, await this.settings.reminderDays());
  }

  async create(input: CreateSubscriptionInput, user: AuthUser) {
    const { projects, ...fields } = input;
    refuseSecretsIn(fields);
    const links = dedupe(projects);
    await this.assertProjects(links.map((link) => link.id));
    const row = await this.prisma.subscription.create({
      data: {
        ...fields,
        cancelledAt: fields.status === "CANCELLED" ? new Date() : null,
        projects: { create: links.map((link) => ({ projectId: link.id, allocationAmount: link.allocationAmount })) },
      },
    });
    await this.log(user, row.id, "CREATED", `Added subscription ${row.provider} ${row.productName}`, { projects: links.length });
    return this.get(row.id);
  }

  async update(id: string, input: UpdateSubscriptionInput, user: AuthUser) {
    const current = await this.prisma.subscription.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Subscription not found.");
    refuseSecretsIn(input);
    const data: Prisma.SubscriptionUpdateInput = { ...input };
    if (input.status && input.status !== current.status) {
      data.cancelledAt = input.status === "CANCELLED" ? new Date() : null;
    }
    const row = await this.prisma.subscription.update({ where: { id }, data });
    if (input.status && input.status !== current.status) {
      await this.log(user, id, input.status === "CANCELLED" ? "CANCELLED" : "STATUS_CHANGED", `${row.provider} ${row.productName} is now ${row.status.toLowerCase()}`, { from: current.status, to: row.status });
    } else {
      await this.log(user, id, "UPDATED", `Updated subscription ${row.provider} ${row.productName}`, { fields: Object.keys(input) });
    }
    return this.get(id);
  }

  async setProjects(id: string, input: AllocationsInput, user: AuthUser) {
    const current = await this.prisma.subscription.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Subscription not found.");
    const links = dedupe(input.projects);
    await this.assertProjects(links.map((link) => link.id));
    const total = links.reduce((sum, link) => sum + (toNumber(link.allocationAmount) ?? 0), 0);
    const amount = toNumber(current.amount);
    if (amount !== null && total > amount + 0.001) throw new BadRequestException([`projects: allocations (${total.toFixed(2)}) exceed the subscription amount (${amount.toFixed(2)})`]);
    await this.prisma.$transaction([
      this.prisma.subscriptionProject.deleteMany({ where: { subscriptionId: id } }),
      this.prisma.subscriptionProject.createMany({ data: links.map((link) => ({ subscriptionId: id, projectId: link.id, allocationAmount: link.allocationAmount })) }),
    ]);
    await this.log(user, id, "PROJECTS_LINKED", `${current.provider} ${current.productName} is allocated to ${links.length} project(s)`, { projects: links.map((link) => link.id) });
    return this.get(id);
  }

  async remove(id: string, user: AuthUser) {
    const current = await this.prisma.subscription.findUnique({ where: { id }, include: { invoices: { select: { attachmentId: true } } } });
    if (!current) throw new NotFoundException("Subscription not found.");
    await this.prisma.subscription.delete({ where: { id } });
    for (const invoice of current.invoices) await this.files.remove(invoice.attachmentId);
    await this.log(user, id, "DELETED", `Removed subscription ${current.provider} ${current.productName}`);
  }

  // ── Invoices ────────────────────────────────────────────────────────────

  async invoices(id: string) {
    await this.get(id);
    const rows = await this.prisma.subscriptionInvoice.findMany({
      where: { subscriptionId: id },
      include: { attachment: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true } } },
      orderBy: { invoiceDate: "desc" },
    });
    return rows.map((row) => ({ ...row, amount: toNumber(row.amount) }));
  }

  async addInvoice(id: string, file: UploadedFileData | undefined, body: InvoiceBody, user: AuthUser) {
    const subscription = await this.prisma.subscription.findUnique({ where: { id } });
    if (!subscription) throw new NotFoundException("Subscription not found.");
    refuseSecretsIn(body);
    const attachmentId = file ? await this.files.store(file, "SUBSCRIPTION_INVOICE", null, user) : null;
    try {
      const invoice = await this.prisma.subscriptionInvoice.create({ data: { ...body, subscriptionId: id, attachmentId } });
      if (attachmentId) await this.files.link(attachmentId, invoice.id);
      await this.log(user, id, "INVOICE_ADDED", `Added invoice ${invoice.invoiceNumber ?? ""} for ${subscription.provider} ${subscription.productName}`.replace("  ", " "), { hasFile: Boolean(attachmentId) });
      return { ...invoice, amount: toNumber(invoice.amount) };
    } catch (error) {
      await this.files.remove(attachmentId);
      throw error;
    }
  }

  async invoiceFile(invoiceId: string) {
    const invoice = await this.prisma.subscriptionInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException("Invoice not found.");
    return this.files.read(invoice.attachmentId);
  }

  async removeInvoice(invoiceId: string, user: AuthUser) {
    const invoice = await this.prisma.subscriptionInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException("Invoice not found.");
    await this.prisma.subscriptionInvoice.delete({ where: { id: invoiceId } });
    await this.files.remove(invoice.attachmentId);
    await this.log(user, invoice.subscriptionId, "INVOICE_DELETED", "Removed an invoice");
  }

  // ── Dashboard ───────────────────────────────────────────────────────────

  /** Totals for every subscription, or for one category when given (the Subscriptions page filter). */
  async dashboard(category?: SubscriptionCategory) {
    const reminderDays = await this.settings.reminderDays();
    const rows = (await this.prisma.subscription.findMany({ where: category ? { category } : undefined, include: INCLUDE })).map((row) => present(row, reminderDays));
    const counted = rows.filter((row) => COUNTED.has(row.status));
    const byCategory: Record<string, Record<string, number>> = {};
    for (const row of counted) {
      byCategory[row.category] ??= {};
      byCategory[row.category]![row.currency] = Math.round(((byCategory[row.category]![row.currency] ?? 0) + row.monthlyCost) * 100) / 100;
    }
    const perProject = new Map<string, { project: SubscriptionRow["projects"][number]["project"]; monthly: { amount: number; currency: string }[] }>();
    for (const row of counted) {
      for (const link of row.projects) {
        const share = link.allocationAmount !== null ? monthlyEquivalent(link.allocationAmount, row.billingCycle) : row.projects.length ? row.monthlyCost / row.projects.length : 0;
        const entry = perProject.get(link.projectId) ?? { project: link.project, monthly: [] };
        entry.monthly.push({ amount: share, currency: row.currency });
        perProject.set(link.projectId, entry);
      }
    }
    return {
      counts: {
        total: rows.length,
        active: rows.filter((row) => row.status === "ACTIVE").length,
        trial: rows.filter((row) => row.status === "TRIAL").length,
        cancelled: rows.filter((row) => row.status === "CANCELLED").length,
        unassigned: counted.filter((row) => !row.projects.length).length,
      },
      monthly: sumByCurrency(counted.map((row) => ({ amount: row.monthlyCost, currency: row.currency }))),
      annual: sumByCurrency(counted.map((row) => ({ amount: row.annualCost, currency: row.currency }))),
      byCategory,
      upcoming: counted.filter((row) => row.daysToRenewal !== null && row.daysToRenewal >= 0 && row.daysToRenewal <= Math.max(...reminderDays)).sort((a, b) => a.daysToRenewal! - b.daysToRenewal!),
      perProject: [...perProject.values()].map((entry) => ({ project: entry.project, monthly: sumByCurrency(entry.monthly) })).sort((a, b) => a.project.name.localeCompare(b.project.name)),
    };
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private async assertProjects(ids: string[]) {
    if (!ids.length) return;
    for (const id of ids) await projectOrThrow(this.prisma, id, false);
  }

  private log(user: AuthUser, entityId: string, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, entityType: "SUBSCRIPTION", entityId, action, description, metadata });
  }
}

function dedupe<T extends { id: string }>(links: T[]) {
  return [...new Map(links.map((link) => [link.id, link])).values()];
}

export function present(row: SubscriptionRow, reminderDays: number[]) {
  const amount = toNumber(row.amount);
  const renewal = nextRenewal(row.renewalDate, row.billingCycle);
  const daysToRenewal = daysUntil(renewal);
  return {
    ...row,
    amount,
    projects: row.projects.map((link) => ({ ...link, allocationAmount: toNumber(link.allocationAmount) })),
    monthlyCost: monthlyEquivalent(amount, row.billingCycle),
    annualCost: annualEquivalent(amount, row.billingCycle),
    nextRenewal: renewal,
    daysToRenewal,
    reminder: reminderBucket(daysToRenewal, reminderDays),
  };
}

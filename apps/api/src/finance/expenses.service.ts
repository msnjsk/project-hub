import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { refuseSecretsIn, toNumber } from "../common/money";
import { PROJECT_REF, projectOrThrow } from "../common/project-access";
import type { UploadedFileData } from "../documents/documents.service";
import { PrismaService } from "../prisma/prisma.service";
import { costItems, costOverview } from "./cost-sources";
import { FinanceFilesService } from "./finance-files.service";
import { lastMonths, monthKey, recurringMonthly, sumByCurrency } from "./finance.rules";
import type { CreateExpenseInput, ListExpensesQuery, UpdateExpenseInput } from "./finance.schemas";

const INCLUDE = {
  project: PROJECT_REF,
  attachment: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true } },
} satisfies Prisma.ExpenseInclude;
type ExpenseRow = Prisma.ExpenseGetPayload<{ include: typeof INCLUDE }>;

/** One-off and recurring expenses with receipts (PRD §3.13). */
@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly files: FinanceFilesService,
  ) {}

  async list(query: ListExpensesQuery) {
    const and: Prisma.ExpenseWhereInput[] = [];
    if (query.search) and.push({ OR: ["name", "provider", "notes"].map((field) => ({ [field]: { contains: query.search, mode: "insensitive" } })) });
    if (query.category) and.push({ category: query.category });
    if (query.projectId) and.push({ projectId: query.projectId });
    if (query.recurrence.length) and.push({ recurrence: { in: query.recurrence } });
    if (query.from) and.push({ expenseDate: { gte: query.from } });
    if (query.to) and.push({ expenseDate: { lte: query.to } });
    const rows = await this.prisma.expense.findMany({ where: { AND: and }, include: INCLUDE, orderBy: [{ expenseDate: "desc" }, { name: "asc" }], take: 2000 });
    return rows.map(present);
  }

  async get(id: string) {
    const row = await this.prisma.expense.findUnique({ where: { id }, include: INCLUDE });
    if (!row) throw new NotFoundException("Expense not found.");
    return present(row);
  }

  async create(input: CreateExpenseInput, user: AuthUser) {
    refuseSecretsIn(input);
    if (input.projectId) await projectOrThrow(this.prisma, input.projectId, false);
    const row = await this.prisma.expense.create({ data: input });
    await this.log(user, row, "CREATED", `Recorded expense ${row.name}`);
    return this.get(row.id);
  }

  async update(id: string, input: UpdateExpenseInput, user: AuthUser) {
    const current = await this.prisma.expense.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Expense not found.");
    refuseSecretsIn(input);
    if (input.projectId) await projectOrThrow(this.prisma, input.projectId, false);
    const row = await this.prisma.expense.update({ where: { id }, data: input });
    await this.log(user, row, "UPDATED", `Updated expense ${row.name}`, { fields: Object.keys(input) });
    return this.get(id);
  }

  async remove(id: string, user: AuthUser) {
    const current = await this.prisma.expense.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Expense not found.");
    await this.prisma.expense.delete({ where: { id } });
    await this.files.remove(current.attachmentId);
    await this.log(user, current, "DELETED", `Removed expense ${current.name}`);
  }

  /** Attaches (or replaces) the receipt. */
  async attach(id: string, file: UploadedFileData | undefined, user: AuthUser) {
    const current = await this.prisma.expense.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Expense not found.");
    const attachmentId = await this.files.store(file, "EXPENSE", current.projectId, user);
    await this.files.link(attachmentId, id);
    await this.prisma.expense.update({ where: { id }, data: { attachmentId } });
    await this.files.remove(current.attachmentId);
    await this.log(user, current, "RECEIPT_ATTACHED", `Attached a receipt to ${current.name}`);
    return this.get(id);
  }

  async receipt(id: string) {
    const current = await this.prisma.expense.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Expense not found.");
    return this.files.read(current.attachmentId);
  }

  /** Monthly totals for the last 12 months, recurring run-rate and category split. */
  async summary(months = 12) {
    const keys = lastMonths(months);
    const from = new Date(`${keys[0]}-01T00:00:00Z`);
    const [recent, recurring] = await Promise.all([
      this.prisma.expense.findMany({ where: { expenseDate: { gte: from } }, select: { amount: true, currency: true, expenseDate: true, category: true, projectId: true } }),
      this.prisma.expense.findMany({ where: { recurrence: { not: "NONE" } }, select: { amount: true, currency: true, recurrence: true } }),
    ]);
    const byMonth = keys.map((key) => ({
      month: key,
      totals: sumByCurrency(recent.filter((row) => monthKey(row.expenseDate) === key).map((row) => ({ amount: Number(row.amount), currency: row.currency }))),
    }));
    const byCategory: Record<string, Record<string, number>> = {};
    for (const row of recent) {
      byCategory[row.category] = sumByCurrency([...Object.entries(byCategory[row.category] ?? {}).map(([currency, amount]) => ({ currency, amount })), { amount: Number(row.amount), currency: row.currency }]);
    }
    const thisYear = String(new Date().getUTCFullYear());
    return {
      byMonth,
      byCategory,
      yearToDate: sumByCurrency(recent.filter((row) => monthKey(row.expenseDate).startsWith(thisYear)).map((row) => ({ amount: Number(row.amount), currency: row.currency }))),
      recurringMonthly: sumByCurrency(recurring.map((row) => ({ amount: recurringMonthly(Number(row.amount), row.recurrence), currency: row.currency }))),
      recurringCount: recurring.length,
    };
  }

  /**
   * Recurring costs picked up live from hosting services, domains, subscriptions and recurring
   * expenses, with the run-rate and the charges due in the next 12 months.
   */
  async recurring() {
    const ref = { select: { id: true, projectCode: true, name: true } } as const;
    const [hosting, domains, subscriptions, expenses] = await Promise.all([
      this.prisma.hostingService.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true, cost: true, currency: true, billingCycle: true, renewalDate: true, account: { select: { provider: true } }, projects: { select: { project: ref } } } }),
      this.prisma.domain.findMany({ select: { id: true, name: true, registrar: true, renewalCost: true, currency: true, expiryDate: true, project: ref } }),
      this.prisma.subscription.findMany({ where: { status: { in: ["ACTIVE", "TRIAL"] } }, select: { id: true, provider: true, productName: true, category: true, amount: true, currency: true, billingCycle: true, billingDate: true, renewalDate: true, projects: { select: { project: ref } } } }),
      this.prisma.expense.findMany({ where: { recurrence: { not: "NONE" } }, select: { id: true, name: true, provider: true, category: true, amount: true, currency: true, recurrence: true, expenseDate: true, project: ref } }),
    ]);
    const items = costItems({ hosting, domains, subscriptions, expenses });
    return { items, ...costOverview(items) };
  }

  private log(user: AuthUser, expense: { id: string; projectId: string | null }, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, projectId: expense.projectId, entityType: "EXPENSE", entityId: expense.id, action, description, metadata });
  }
}

function present(row: ExpenseRow) {
  const amount = toNumber(row.amount)!;
  return { ...row, amount, monthlyEquivalent: recurringMonthly(amount, row.recurrence) };
}

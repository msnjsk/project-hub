import { BillingCycle, ExpenseRecurrence, SubscriptionCategory, SubscriptionStatus } from "@prisma/client";
import { z } from "zod";

import { currency, optionalAmount, optionalEmail, requiredAmount } from "../common/money";
import { csvEnum, optionalDate, optionalText } from "../projects/projects.schemas";

const currencyCode = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "use a three-letter currency code such as INR or USD");
const dateOnly = z.coerce.date();

function partialOf<T extends z.ZodRawShape>(shape: T) {
  return z
    .object(Object.fromEntries(Object.entries(shape).map(([key, schema]) => [key, (schema as z.ZodType).optional()])) as unknown as { [K in keyof T]: z.ZodOptional<T[K]> })
    .refine((value) => Object.values(value).some((item) => item !== undefined), "Nothing to update.");
}

const subscriptionShape = {
  provider: z.string().trim().min(1, "is required").max(150),
  productName: z.string().trim().min(1, "is required").max(200),
  category: z.enum(SubscriptionCategory),
  accountEmail: optionalEmail,
  ownerName: optionalText(150),
  planName: optionalText(100),
  amount: optionalAmount,
  currency: currencyCode,
  billingCycle: z.enum(BillingCycle),
  billingDate: optionalDate,
  renewalDate: optionalDate,
  seats: z.coerce.number().int().min(1).max(100_000).nullish().transform((value) => value ?? null),
  usageNotes: optionalText(5000),
  status: z.enum(SubscriptionStatus),
};
export const createSubscriptionSchema = z.object({
  ...subscriptionShape,
  category: z.enum(SubscriptionCategory).default("OTHER"),
  currency,
  billingCycle: z.enum(BillingCycle).default("MONTHLY"),
  status: z.enum(SubscriptionStatus).default("ACTIVE"),
  projects: z.array(z.object({ id: z.uuid(), allocationAmount: optionalAmount })).max(100).default([]),
});
export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;
export const updateSubscriptionSchema = partialOf(subscriptionShape);
export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionSchema>;

export const allocationsSchema = z.object({ projects: z.array(z.object({ id: z.uuid(), allocationAmount: optionalAmount })).max(100) });
export type AllocationsInput = z.infer<typeof allocationsSchema>;

export const listSubscriptionsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  category: csvEnum(SubscriptionCategory),
  status: csvEnum(SubscriptionStatus),
  projectId: z.uuid().optional(),
  renewingWithin: z.coerce.number().int().min(1).max(730).optional(),
});
export type ListSubscriptionsQuery = z.infer<typeof listSubscriptionsQuerySchema>;

/** Multipart fields that come with an invoice file. */
export const invoiceBodySchema = z.object({
  invoiceNumber: optionalText(100),
  invoiceDate: dateOnly,
  amount: requiredAmount,
  currency,
  notes: optionalText(2000),
});
export type InvoiceBody = z.infer<typeof invoiceBodySchema>;

export const EXPENSE_CATEGORIES = ["HOSTING", "DOMAIN", "SOFTWARE", "LLM_AI", "HARDWARE", "SERVICES", "MARKETING", "TRAVEL", "OTHER"] as const;

const expenseShape = {
  name: z.string().trim().min(1, "is required").max(200),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: requiredAmount,
  currency: currencyCode,
  expenseDate: dateOnly,
  provider: optionalText(150),
  projectId: z.uuid().nullish().transform((value) => value ?? null),
  recurrence: z.enum(ExpenseRecurrence),
  notes: optionalText(5000),
};
export const createExpenseSchema = z.object({ ...expenseShape, currency, recurrence: z.enum(ExpenseRecurrence).default("NONE") });
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export const updateExpenseSchema = partialOf(expenseShape);
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;

export const listExpensesQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  category: z.string().trim().max(50).optional(),
  projectId: z.uuid().optional(),
  recurrence: csvEnum(ExpenseRecurrence),
  from: optionalDate.optional(),
  to: optionalDate.optional(),
});
export type ListExpensesQuery = z.infer<typeof listExpensesQuerySchema>;

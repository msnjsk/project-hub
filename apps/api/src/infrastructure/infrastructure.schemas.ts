import { CredentialCategory, HostingServiceStatus } from "@prisma/client";
import { z } from "zod";

import { currency, optionalAmount, optionalEmail } from "../common/money";
import { csvEnum, optionalDate, optionalText, optionalUrl } from "../projects/projects.schemas";
import { DOMAIN_PATTERN, IP_PATTERN } from "./infrastructure.rules";

const name = (max: number) => z.string().trim().min(1, "is required").max(max);
const billingCycle = z
  .enum(["MONTHLY", "QUARTERLY", "SEMI_ANNUAL", "ANNUAL", "ONE_TIME", "USAGE_BASED"])
  .nullish()
  .transform((value) => value ?? null);
const optionalDomain = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .nullish()
  .transform((value) => (value ? value.replace(/\.$/, "") : null))
  .refine((value) => value === null || DOMAIN_PATTERN.test(value), "must be a domain such as example.com (no https:// or path)");
const optionalIp = z
  .string()
  .trim()
  .max(45)
  .nullish()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || IP_PATTERN.test(value), "must be an IPv4 or IPv6 address");
/** A vault item ID or link. Long free text is refused so it cannot hold a pasted secret block. */
const vaultReference = z
  .string()
  .trim()
  .max(500)
  .nullish()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || !/\s/.test(value) || /^https?:\/\//i.test(value), "must be a vault item ID or link, without spaces");

/** Makes every field optional without applying defaults, for PATCH bodies. */
function partial<T extends z.ZodRawShape>(shape: T) {
  return z
    .object(Object.fromEntries(Object.entries(shape).map(([key, schema]) => [key, (schema as z.ZodType).optional()])) as unknown as { [K in keyof T]: z.ZodOptional<T[K]> })
    .refine((value) => Object.values(value).some((item) => item !== undefined), "Nothing to update.");
}

// ── Hosting accounts ──────────────────────────────────────────────────────

const accountShape = {
  provider: name(100),
  accountName: optionalText(200),
  accountEmail: optionalEmail,
  accountIdentifier: optionalText(200),
  accountReference: vaultReference,
  plan: optionalText(100),
  billingCycle,
  renewalDate: optionalDate,
  cost: optionalAmount,
  currency,
  notes: optionalText(10_000),
};
export const createAccountSchema = z.object(accountShape);
export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export const updateAccountSchema = partial({ ...accountShape, currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "use a three-letter currency code") });
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

// ── Hosting services ──────────────────────────────────────────────────────

export const SERVICE_TYPES = ["VPS", "DEDICATED_SERVER", "SHARED_HOSTING", "STATIC_SITE", "SERVERLESS", "CONTAINER", "DATABASE", "OBJECT_STORAGE", "CDN", "DNS", "EMAIL", "BACKEND_PLATFORM", "OTHER"] as const;

const serviceShape = {
  hostingAccountId: z.uuid().nullish().transform((value) => value ?? null),
  name: name(200),
  serviceType: z.enum(SERVICE_TYPES),
  domain: optionalDomain,
  serverIp: optionalIp,
  operatingSystem: optionalText(100),
  cpu: optionalText(50),
  ram: optionalText(50),
  storage: optionalText(50),
  databaseService: optionalText(100),
  dnsProvider: optionalText(100),
  sslProvider: optionalText(100),
  sslExpiry: optionalDate,
  backupStrategy: optionalText(2000),
  monitoringUrl: optionalUrl,
  status: z.enum(HostingServiceStatus).default("ACTIVE"),
  renewalDate: optionalDate,
  cost: optionalAmount,
  currency,
  billingCycle,
  notes: optionalText(10_000),
};
export const createServiceSchema = z.object({ ...serviceShape, projectIds: z.array(z.uuid()).max(100).default([]) });
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export const updateServiceSchema = partial({ ...serviceShape, status: z.enum(HostingServiceStatus), currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/) });
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const listServicesQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  status: csvEnum(HostingServiceStatus),
  accountId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  /** "expired": renewal or SSL date passed; "due": within 30 days. */
  expiry: z.enum(["expired", "due"]).optional(),
});
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;

/** PUT /hosting/services/:id/projects and PUT /projects/:id/hosting */
export const serviceProjectsSchema = z.object({
  links: z.array(z.object({ id: z.uuid(), purpose: optionalText(200) })).max(100),
});

// ── Domains ───────────────────────────────────────────────────────────────

const domainShape = {
  name: z.string().trim().toLowerCase().transform((value) => value.replace(/\.$/, "")).pipe(z.string().regex(DOMAIN_PATTERN, "must be a domain such as example.com (no https:// or path)")),
  registrar: optionalText(100),
  hostingAccountId: z.uuid().nullish().transform((value) => value ?? null),
  hostingServiceId: z.uuid().nullish().transform((value) => value ?? null),
  projectId: z.uuid().nullish().transform((value) => value ?? null),
  registeredOn: optionalDate,
  expiryDate: optionalDate,
  autoRenew: z.boolean().default(false),
  dnsProvider: optionalText(100),
  sslProvider: optionalText(100),
  sslExpiry: optionalDate,
  renewalCost: optionalAmount,
  currency,
  notes: optionalText(10_000),
};
export const createDomainSchema = z.object(domainShape);
export type CreateDomainInput = z.infer<typeof createDomainSchema>;
export const updateDomainSchema = partial({ ...domainShape, autoRenew: z.boolean(), currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/) });
export type UpdateDomainInput = z.infer<typeof updateDomainSchema>;

// ── Credentials ───────────────────────────────────────────────────────────

const credentialShape = {
  name: name(200),
  category: z.enum(CredentialCategory),
  provider: optionalText(100),
  loginUrl: optionalUrl,
  accountEmail: optionalEmail,
  vaultProvider: optionalText(100),
  vaultItemReference: vaultReference,
  notes: optionalText(5000),
  lastVerifiedAt: optionalDate,
};
export const createCredentialSchema = z.object({ ...credentialShape, projects: z.array(z.object({ id: z.uuid(), purpose: optionalText(200) })).max(100).default([]) });
export type CreateCredentialInput = z.infer<typeof createCredentialSchema>;
export const updateCredentialSchema = partial(credentialShape);
export type UpdateCredentialInput = z.infer<typeof updateCredentialSchema>;
export const listCredentialsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  category: csvEnum(CredentialCategory),
  projectId: z.uuid().optional(),
  /** Not verified in the last N days (or never). */
  staleDays: z.coerce.number().int().min(1).max(3650).optional(),
});
export type ListCredentialsQuery = z.infer<typeof listCredentialsQuerySchema>;

export const renewalsQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(730).default(90),
  includeExpired: z.enum(["true", "false"]).default("true").transform((value) => value === "true"),
});


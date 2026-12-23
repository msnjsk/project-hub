import { BadRequestException, UnprocessableEntityException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { z } from "zod";

import { scanForSecrets } from "../documents/secret-scan";

/** A non-negative amount with at most two decimals, sent as a number or a string. Empty → null. */
export const optionalAmount = z
  .union([z.number(), z.string().trim()])
  .nullish()
  .transform((value) => (value === "" || value === null || value === undefined ? null : String(value)))
  .refine((value) => value === null || /^\d{1,10}(\.\d{1,2})?$/.test(value), "must be a non-negative amount with at most two decimals")
  .transform((value) => (value === null ? null : new Prisma.Decimal(value)));

export const requiredAmount = z
  .union([z.number(), z.string().trim().min(1)])
  .transform((value) => String(value))
  .refine((value) => /^\d{1,10}(\.\d{1,2})?$/.test(value), "must be a non-negative amount with at most two decimals")
  .transform((value) => new Prisma.Decimal(value));

/** ISO 4217 code, upper-cased. */
export const currency = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "use a three-letter currency code such as INR or USD")
  .default("INR");

export const optionalEmail = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((value) => (value ? value.toLowerCase() : null))
  .refine((value) => value === null || z.email().safeParse(value).success, "must be an email address");

/** Decimal → number for JSON responses (amounts here stay well within double precision). */
export const toNumber = (value: Prisma.Decimal | null | undefined) => (value === null || value === undefined ? null : Number(value));

/**
 * Inventory records hold references, never secrets (PRD §3.10). Any field that
 * looks like a password, key or token is refused outright: there is no override.
 */
export function refuseSecrets(fields: Record<string, string | null | undefined>) {
  const problems: string[] = [];
  for (const [name, value] of Object.entries(fields)) {
    if (!value) continue;
    const findings = scanForSecrets(value);
    if (findings.length) problems.push(`${name}: looks like it contains a ${findings[0]!.kind.toLowerCase()}`);
  }
  if (problems.length) {
    throw new UnprocessableEntityException({
      message: "Store passwords, keys and tokens in the password vault and save only the vault item reference here.",
      details: { secretFields: problems },
    });
  }
}

/** Raises a 400 in the same shape as schema validation errors. */
export function fieldError(field: string, message: string): never {
  throw new BadRequestException([`${field}: ${message}`]);
}

/** refuseSecrets over every string field of an input object. */
export function refuseSecretsIn(input: object, skip: string[] = []) {
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) if (typeof value === "string" && !skip.includes(key)) fields[key] = value;
  refuseSecrets(fields);
}

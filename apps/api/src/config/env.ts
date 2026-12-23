import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

// Load a .env file for local development. In Docker the variables come from
// docker-compose, so a missing file is fine.
for (const candidate of [resolve(process.cwd(), ".env"), resolve(process.cwd(), "../../.env")]) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  /** Comma-separated origins allowed to call the API from a browser. */
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  SESSION_COOKIE_NAME: z.string().default("cph_session"),
  /** Idle session lifetime in hours. Each authenticated request extends it. */
  SESSION_TTL_HOURS: z.coerce.number().positive().default(12),
  /** Set to "true" when the app is served over HTTPS. */
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** Number of reverse proxies in front of the API (nginx = 1), for client IPs. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  /** Where uploaded files are kept. Docker mounts a volume at /app/storage. */
  STORAGE_DIR: z
    .string()
    .optional()
    .transform((value) => resolve(value || resolve(process.cwd(), "storage"))),
  /** Largest accepted upload, in megabytes. */
  MAX_UPLOAD_MB: z.coerce.number().positive().max(200).default(20),
  /**
   * Link to a vault item from its ID, e.g. https://vault.example.com/#/vault?itemId={id}.
   * Optional: references that are already https links work without it.
   */
  VAULT_ITEM_URL_TEMPLATE: z
    .string()
    .optional()
    .refine((value) => !value || (/^https?:\/\//.test(value) && value.includes("{id}")), "must be an http(s) URL containing {id}"),

  // --- Backups (PRD §3.17, §9.3) ---------------------------------------------
  /** Where encrypted backup archives are written. Docker mounts a volume at /app/backups. */
  BACKUP_DIR: z
    .string()
    .optional()
    .transform((value) => resolve(value || resolve(process.cwd(), "backups"))),
  /**
   * 32-byte key, as 64 hex characters or base64, that encrypts every archive
   * (AES-256-GCM). Keep a copy outside the server: without it no backup can be
   * restored. Backups are refused until it is set.
   */
  BACKUP_ENCRYPTION_KEY: z
    .string()
    .optional()
    .refine((value) => !value || decodeKey(value) !== null, "must be 32 bytes as 64 hex characters or base64"),
  /** Optional second location (NAS, USB disk, synced folder) that receives a copy of each verified archive. */
  BACKUP_OFFSITE_DIR: z
    .string()
    .optional()
    .transform((value) => (value ? resolve(value) : undefined)),
  /** Daily automatic backup time as HH:MM in the server's time zone. Empty turns the schedule off. */
  BACKUP_DAILY_AT: z
    .string()
    .optional()
    .refine((value) => !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value), "must be HH:MM"),
  /** Command that runs pg_dump. Extra words are allowed, e.g. "docker exec -i -e PGPASSWORD <container> pg_dump". */
  PG_DUMP_COMMAND: z.string().default("pg_dump"),
  /** Command that runs psql (used to restore and to test restores), in the same form as PG_DUMP_COMMAND. */
  PSQL_COMMAND: z.string().default("psql"),
  /** Host and port pg_dump/psql connect to, when they differ from DATABASE_URL (e.g. inside a container). */
  PG_TOOLS_HOST: z.string().optional(),
  PG_TOOLS_PORT: z.coerce.number().int().positive().optional(),
  /**
   * Optional GitHub token for importing projects: lets the import list private
   * repositories and raises the API rate limit (60 → 5,000 requests an hour).
   * A fine-grained, read-only token is enough. Kept in the environment only,
   * never in the database.
   */
  GITHUB_TOKEN: z
    .string()
    .optional()
    .transform((value) => (value?.trim() ? value.trim() : undefined)),
  /**
   * Hostinger API token (hPanel → Profile → API) for "Sync from Hostinger".
   * The hub only ever sends GET requests with it. Environment only, never stored.
   */
  HOSTINGER_API_TOKEN: z
    .string()
    .optional()
    .transform((value) => (value?.trim() ? value.trim() : undefined)),
});

/** Decodes a backup key given as hex or base64; null unless it is exactly 32 bytes. */
export function decodeKey(value: string): Buffer | null {
  const trimmed = value.trim();
  const bytes = /^[0-9a-fA-F]{64}$/.test(trimmed) ? Buffer.from(trimmed, "hex") : Buffer.from(trimmed, "base64");
  return bytes.length === 32 ? bytes : null;
}

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    // Report which variables are wrong, never their values.
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n  ${problems.join("\n  ")}`);
  }
  return parsed.data;
}

export const env = loadEnv();

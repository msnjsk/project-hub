import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { decodeKey, env } from "../config/env";
import type { BackupConfig } from "./backup-engine";

/** The app version from apps/api/package.json (same relative path from src/ and dist/). */
export function appVersion(): string {
  try {
    return (JSON.parse(readFileSync(resolve(__dirname, "../../package.json"), "utf8")) as { version?: string }).version ?? "unknown";
  } catch {
    return "unknown";
  }
}

/** Backup settings from the environment. The key itself never leaves this object. */
export function backupConfigFromEnv(): BackupConfig {
  return {
    databaseUrl: env.DATABASE_URL,
    storageDir: env.STORAGE_DIR,
    backupDir: env.BACKUP_DIR,
    offsiteDir: env.BACKUP_OFFSITE_DIR,
    key: env.BACKUP_ENCRYPTION_KEY ? decodeKey(env.BACKUP_ENCRYPTION_KEY) : null,
    pgDumpCommand: env.PG_DUMP_COMMAND,
    psqlCommand: env.PSQL_COMMAND,
    toolsHost: env.PG_TOOLS_HOST,
    toolsPort: env.PG_TOOLS_PORT,
    appVersion: appVersion(),
  };
}

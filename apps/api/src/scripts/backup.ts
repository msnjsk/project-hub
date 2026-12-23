/**
 * Backup command line (PRD §3.17). Runs the same engine as the API.
 *
 *   Development:  npm run backup -w @cph/api -- <command>
 *   Docker:       docker compose exec api node dist/scripts/backup.js <command>
 *
 * Commands:
 *   create [--type full|database|files]   Back up, verify and restore-test now.
 *   list                                  Show backup history.
 *   verify <id>                           Decrypt and check an archive again.
 *   test-restore <id>                     Restore into a scratch database and compare row counts.
 *   prune                                 Apply the 14-day / 8-week / 12-month retention policy.
 *   tools                                 Check that pg_dump and psql can be started.
 *   new-key                               Print a fresh random encryption key.
 *   restore <id> --confirm                Replace the live database and files with a backup.
 *   restore --file <path> --confirm       The same, from an archive file (e.g. a copy from offsite).
 *       --database-only | --files-only    Restore only one part.
 *       --no-safety-backup                Skip the backup of the current state taken first.
 *
 * Exit code 0 on success, 1 on failure. Never prints the encryption key except for new-key.
 */
import { randomBytes } from "node:crypto";

import { PrismaClient, type BackupType } from "@prisma/client";

import { BackupEngine } from "../backups/backup-engine";
import { backupConfigFromEnv } from "../backups/backup.config";

const args = process.argv.slice(2);
const command = args[0];
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
const positional = args.slice(1).find((value, index, all) => !value.startsWith("--") && !(index > 0 && ["--type", "--file"].includes(all[index - 1]!)));

const size = (bytes: bigint | number | null) => (bytes === null ? "—" : `${(Number(bytes) / 1_048_576).toFixed(2)} MB`);

async function main() {
  if (command === "new-key") {
    console.log(randomBytes(32).toString("base64"));
    console.error("Store this as BACKUP_ENCRYPTION_KEY and keep a copy in your password vault. Without it, backups cannot be restored.");
    return 0;
  }

  const prisma = new PrismaClient({ log: ["error"] });
  const engine = new BackupEngine(prisma, backupConfigFromEnv(), async (entry) =>
    prisma.activityLog.create({
      data: { userId: entry.userId, entityType: "BACKUP", entityId: entry.entityId ?? null, action: entry.action, description: `${entry.description} (command line)`, metadata: (entry.metadata ?? {}) as never },
    }),
  );

  try {
    switch (command) {
      case "create": {
        const type = (option("--type") ?? "full").toUpperCase() as BackupType;
        if (!["FULL", "DATABASE", "FILES"].includes(type)) throw new Error("--type must be full, database or files");
        console.log(`Creating a ${type.toLowerCase()} backup…`);
        const result = await engine.create(type, "MANUAL", null);
        console.log(`${result.status}  ${result.id}  ${result.filePath ?? ""}  ${size(result.sizeBytes)}`);
        if (result.error) console.log(result.error);
        return result.status === "VERIFIED" ? 0 : 1;
      }
      case "list": {
        const rows = await prisma.backup.findMany({ orderBy: { startedAt: "desc" }, take: 50 });
        for (const row of rows) {
          const check = row.restoreCheck as { ok?: boolean } | null;
          console.log(
            [row.startedAt.toISOString().slice(0, 16), row.backupType.padEnd(8), row.status.padEnd(8), size(row.sizeBytes).padStart(10), check ? (check.ok ? "restore-tested" : "restore-FAILED") : "", row.offsiteCopiedAt ? "offsite" : "", row.id].join("  "),
          );
        }
        if (!rows.length) console.log("No backups yet.");
        return 0;
      }
      case "verify": {
        if (!positional) throw new Error("Usage: verify <id>");
        const result = await engine.verify(positional, null);
        console.log(result.ok ? `OK: ${result.entries} entries, ${result.files} files` : `FAILED: ${result.error}`);
        return result.ok ? 0 : 1;
      }
      case "test-restore": {
        if (!positional) throw new Error("Usage: test-restore <id>");
        const check = await engine.restoreCheck(positional, null);
        console.log(check.ok ? `OK: ${check.tables} tables, ${check.rows} rows restored in ${check.durationMs} ms` : `FAILED: ${check.error}`);
        if ("differences" in check && check.differences?.length) console.log("Row count differences:", JSON.stringify(check.differences));
        return check.ok ? 0 : 1;
      }
      case "prune": {
        const result = await engine.prune(null);
        console.log(`Pruned ${result.pruned}, kept ${result.kept}.`);
        return 0;
      }
      case "tools": {
        const tools = await engine.toolVersions();
        console.log(`pg_dump: ${tools.pgDump.ok ? tools.pgDump.version : `NOT AVAILABLE (${tools.pgDump.error})`}`);
        console.log(`psql:    ${tools.psql.ok ? tools.psql.version : `NOT AVAILABLE (${tools.psql.error})`}`);
        return tools.pgDump.ok && tools.psql.ok ? 0 : 1;
      }
      case "restore": {
        const file = option("--file");
        if (!file && !positional) throw new Error("Usage: restore <id> --confirm   or   restore --file <path> --confirm");
        if (!flag("--confirm")) {
          console.error("Restore replaces the live database and/or stored files. Re-run with --confirm to go ahead.");
          return 1;
        }
        const result = await engine.restore(file ? { file } : { id: positional! }, {
          database: !flag("--files-only"),
          files: !flag("--database-only"),
          safetyBackup: !flag("--no-safety-backup"),
          log: (line) => console.log(line),
        });
        console.log(`Restored from the ${result.manifest.backupType.toLowerCase()} backup of ${result.manifest.createdAt} (app ${result.manifest.appVersion}).`);
        console.log(`Database: ${result.database ? "restored" : "unchanged"}. Files: ${result.files}.`);
        if (result.replacedFilesKeptAt) console.log(`The files that were replaced are kept at ${result.replacedFilesKeptAt}. Delete that folder once you have checked the restore.`);
        console.log("Restart the API (docker compose restart api) so every connection sees the restored data.");
        return 0;
      }
      default:
        console.log("Commands: create, list, verify <id>, test-restore <id>, prune, tools, new-key, restore <id>|--file <path> --confirm");
        return command ? 1 : 0;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(`Error: ${(error as Error).message}`);
    process.exit(1);
  });

# Backup and restore

Covers PRD §3.17 (CPH-017) and §9.3. A backup counts as successful only after
it has been read back, checked and restored into a scratch database.

## What a backup contains

| Part | Source | Backup types |
| --- | --- | --- |
| Database | `pg_dump` plain SQL of every table (the backup history table is restored separately) | Full, Database |
| Files | Everything under `STORAGE_DIR`: documents, document versions, invoices, receipts | Full, Files |
| Manifest | App version, applied migrations, row count of every table, file count, the names (never values) of the settings a recovery needs | All |

Not included, by design:

- **Secrets.** The hub stores none. Back up your password vault with the
  vault's own recovery process (PRD §3.17 "vault backup references").
- **`.env`.** Keep a copy of it, including `BACKUP_ENCRYPTION_KEY`, in your
  password vault. Without the key no archive can be opened.

## How an archive is protected

- One file per backup: `cph-<type>-<UTC time>-<id>.cphbak`.
- AES-256-GCM encryption with `BACKUP_ENCRYPTION_KEY`. The key is read from the
  environment and never written to the database or logs. Each backup records a
  short key fingerprint, so you can tell which key made it.
- A SHA-256 checksum for every entry inside, and for the archive file itself.
- Tampering anywhere in the file, or the wrong key, makes verification fail.
- Downloads from the Backups page stay encrypted.

## How a backup is verified

Each run goes through these steps. If any of them fails, the backup is marked
**Failed** and its partial file is deleted.

1. Record row counts and migrations, dump the database, list the files.
2. Write the encrypted archive under a temporary name, then rename it.
3. **Verify:** compare the archive checksum, decrypt everything, check every
   entry's checksum, and check that the dump is complete and the file count
   matches.
4. **Restore test** (backups with a database): create a temporary database,
   restore the dump into it with `psql` in one transaction, compare every
   table's row count with step 1, then drop the temporary database. The live
   database is never touched.
5. Mark the backup **Verified**, then copy it to the offsite folder and check
   the copy's checksum.

You can re-run **Verify** and **Test restore** on any kept backup from the
Backups page or the command line. If a re-verification fails, the backup is
marked Failed because it can no longer be relied on.

## Schedule and retention

- `BACKUP_DAILY_AT` (Docker default `02:30`, server time `TZ`) runs a full
  backup once a day, then applies retention. If the API was not running at
  that time, the day's backup runs when it starts again, until midnight.
- Retention keeps, for each backup type:
  - the newest backup of each day for **14 days**,
  - the newest of each ISO week for **8 weeks**,
  - the newest of each month for **12 months**,
  - and always the newest backup, however old.

  Pruned backups keep their history row (status **Pruned**). Their archive
  and offsite copy are deleted.
- To use host cron instead of the built-in schedule, leave `BACKUP_DAILY_AT`
  empty and add:

  ```cron
  30 2 * * * cd /srv/company-project-hub && docker compose exec -T api node dist/scripts/backup.js create && docker compose exec -T api node dist/scripts/backup.js prune
  ```

## Offsite copy

The PRD asks for a separate physical or offsite destination. Mount one on the
host, for example a NAS share or an external disk at `/mnt/backup/cph`, then
set:

```ini
BACKUP_OFFSITE_HOST_DIR=/mnt/backup/cph
BACKUP_OFFSITE_DIR=/app/offsite
```

The API runs as uid 1000, so make the folder writable for it:
`sudo chown 1000:1000 /mnt/backup/cph`. After `docker compose up -d`, every
verified archive is copied there and checked. A failed copy shows on the
backup row; the local backup stays valid.

To also send backups to cloud storage, sync that folder with a tool such as
`rclone sync /mnt/backup/cph remote:cph-backups`. The archives are already
encrypted.

## Command line

| Development | Docker |
| --- | --- |
| `npm run backup -w @cph/api -- <command>` | `docker compose exec api node dist/scripts/backup.js <command>` |

| Command | What it does |
| --- | --- |
| `create [--type full\|database\|files]` | Back up, verify and restore-test now. Exit code 1 if it failed. |
| `list` | The last 50 backups. |
| `verify <id>` | Decrypt and check an archive again. |
| `test-restore <id>` | Restore into a scratch database and compare row counts. |
| `prune` | Apply the retention policy. |
| `tools` | Check that `pg_dump` and `psql` start, and print their versions. |
| `new-key` | Print a new random encryption key. |
| `restore <id> --confirm` | Restore a backup over the live data (below). |
| `restore --file <path> --confirm` | The same, from an archive file. |

## Restoring

Restoring replaces live data, so the browser cannot do it. Run it on the server:

```sh
docker compose exec api node dist/scripts/backup.js list
docker compose exec api node dist/scripts/backup.js restore <backup-id> --confirm
docker compose restart api
```

What the restore does:

1. Verifies the archive completely before changing anything.
2. Takes a **safety backup** of the current state. If that fails, nothing is
   restored. Skip it only with `--no-safety-backup`.
3. Extracts the files to a staging folder.
4. Restores the database with `psql --single-transaction`. Any error rolls
   everything back.
5. Puts the backup history back: restoring an old backup does not lose the
   record of later backups.
6. Moves the current files into `.replaced-files-<time>` in the backup folder,
   then moves the restored files into place. Delete that folder once you have
   checked the restore.

Options: `--database-only`, `--files-only`.

Sessions are restored together with the database. Anyone signed in after the
backup was taken has to sign in again.

### Disaster recovery on a new server

1. Install the hub (docs/deployment.md, steps 1–3) with the **same**
   `BACKUP_ENCRYPTION_KEY`. Get it from your password vault.
2. Copy the archive into the backups volume:

   ```sh
   docker compose cp ./cph-full-….cphbak api:/app/backups/
   ```

3. Restore it from the file. A new server has nothing worth a safety backup:

   ```sh
   docker compose exec api node dist/scripts/backup.js restore --file /app/backups/cph-full-….cphbak --confirm --no-safety-backup
   docker compose restart api
   ```

4. Sign in with the owner account from the backup, then check **Settings →
   System health**.

## Restore drill

A backup is only trusted once a restore has worked (PRD §9.3). Every
scheduled backup is restore-tested automatically. In addition, once a quarter:

1. Pick a full backup that is at least a week old.
2. Restore it on a spare machine or VM with the disaster recovery steps above.
3. Sign in. Open a few projects, documents (including an uploaded PDF), an
   invoice and a receipt.
4. Record the date and result as a task or note in the hub.

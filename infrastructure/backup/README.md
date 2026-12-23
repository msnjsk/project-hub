# Backups

Backups are built into the API (`apps/api/src/backups`). There is no separate
backup container. The full guide is [docs/backup-restore.md](../../docs/backup-restore.md).

In short:

- `BACKUP_ENCRYPTION_KEY` must be set. Generate it with
  `docker compose run --rm --no-deps api node dist/scripts/backup.js new-key`
  and keep a copy in your password vault.
- A full backup (database dump and every stored file) runs daily at
  `BACKUP_DAILY_AT` (default 02:30). It is encrypted with AES-256-GCM,
  verified, restore-tested in a scratch database and copied to
  `BACKUP_OFFSITE_DIR`.
- Retention keeps daily backups for 14 days, weekly for 8 weeks and monthly
  for 12 months.
- History, downloads, re-verification and restore tests are on the
  **Backups** page.
- Restore from the command line:

  ```sh
  docker compose exec api node dist/scripts/backup.js restore <backup-id> --confirm
  docker compose restart api
  ```

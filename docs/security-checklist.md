# Security checklist

Work through this before go-live and again every quarter (PRD §4.2, §9.2,
Phase 8 deliverable). Several items can be checked live in **Settings →
System health**.

## What the application already enforces

| Control | How |
| --- | --- |
| Password hashing | Argon2id (19 MiB memory, 2 iterations). Plaintext is never stored or logged. |
| Password policy | At least 12 characters. A password change signs out every other session. |
| Sessions | Random 256-bit token in an HTTP-only, `SameSite=Lax` cookie. Only its hash is stored. Idle timeout `SESSION_TTL_HOURS`. `Secure` flag with `COOKIE_SECURE=true`. |
| Sign-in rate limit | 5 attempts per minute per client IP. Also applies to password changes. Other routes: 300 per minute. |
| Timing-safe sign-in | Unknown emails take as long as wrong passwords, so emails cannot be probed. |
| CSRF | Every state-changing request needs the `x-cph-csrf: 1` header and, when the browser sends one, an allowed `Origin`. |
| Authorisation | A session is required on every route except sign-in and `/api/health`. |
| Input validation | Zod schemas on every body and query. UUID path parameters. |
| Secret refusal | Hosting, credential, finance and delivery fields reject values that look like passwords, keys or tokens. Documents warn before saving such text. |
| Credentials | Stored only as vault item references, never as secret values. |
| Uploads | Size limit (`MAX_UPLOAD_MB`). File type checked by content (magic bytes), not by name. Random storage names. Served with `nosniff` and a sandbox CSP. |
| Exports | CSV cells that a spreadsheet would run as formulas are neutralised. |
| Activity log | Records who did what, never secret values. |
| Backups | AES-256-GCM encrypted, checksummed, verified and restore-tested. The key lives only in the environment. |
| Headers | nginx sends `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy`, plus HSTS in the HTTPS config. `server_tokens off`. |
| Network | Only nginx publishes a port. PostgreSQL is reachable only on the Docker network. |
| API docs | Swagger is off when `NODE_ENV=production`. |

## Before go-live

- [ ] `.env` is `chmod 600`, is not in Git, and a copy is in the password vault.
- [ ] `POSTGRES_PASSWORD` is long and random, and not used anywhere else.
- [ ] `OWNER_PASSWORD` has been removed from `.env` after seeding the owner.
- [ ] HTTPS is on (docs/deployment.md §4), with `COOKIE_SECURE=true` and
      `APP_ORIGIN` set to the `https://` address.
- [ ] The hub is reachable only from the office network or VPN. No port
      forwarding from the internet.
- [ ] The server firewall allows only 80/443 (and SSH from admin addresses).
- [ ] `BACKUP_ENCRYPTION_KEY` is set and stored in the password vault.
- [ ] The first backup shows **Verified** with a passed restore test.
- [ ] An offsite location is configured, and the latest backup shows **Copied**.
- [ ] A full restore drill has been done (docs/backup-restore.md).
- [ ] Settings → System health shows every item green.
- [ ] Monitoring is set up (docs/monitoring.md).
- [ ] No real credentials appear in documents. Search documents for words such
      as `password`, `secret` and `token`.
- [ ] If `HOSTINGER_API_TOKEN` or `GITHUB_TOKEN` is set, it lives only in `.env`
      (never in the database or documents), has an expiry date, and is listed
      in the password vault. A Hostinger token can change the whole account,
      although the hub only reads with it; a GitHub token should be
      fine-grained and read-only.
- [ ] MCP access tokens (Settings → Access tokens & MCP): each has an expiry,
      unused or unknown tokens are revoked, write access is given only where an
      assistant needs it, and no token is committed (a shared `.mcp.json` uses
      `${CPH_TOKEN}`). Behind nginx, `/api/mcp` is reachable only over HTTPS.

## Every quarter

- [ ] Update the base images and dependencies, then rebuild:
      `docker compose pull && docker compose up -d --build`.
      Run `npm audit --omit=dev` and review high or critical findings.
- [ ] Do a restore drill from an offsite copy.
- [ ] Review the activity log for unexpected sign-ins (`LOGIN_FAILED`,
      unknown IP addresses).
- [ ] Open Credentials and verify references flagged as not checked in 180 days.
- [ ] Check certificate and domain expiry dates on the Renewals page.
- [ ] Rotate the owner password if anyone else has used it.

## If something leaks

- **A password or key was saved in a document.** Rotate the secret in its own
  system first. Then edit the document. Old versions still contain the text,
  so delete the document, or restore an older backup, and re-create it.
- **The backup key leaked.** Generate a new key, set it, restart the API and
  take a new full backup at once. Archives made with the old key can still be
  opened by whoever has it: delete them, including offsite copies, once the
  new backups are verified.
- **The owner password leaked.** Change it in Settings, which signs out every
  other session. Or run `seed-owner` with a new password, which signs out all
  sessions.

# Production deployment

This guide puts Company Project Hub on a single server with Docker Compose:
PostgreSQL, the API, the web app and nginx (PRD §9). Only nginx publishes a
port. The database and the app containers stay on the private Docker network.

Deploying on Ubuntu? Follow [deploy-ubuntu.md](deploy-ubuntu.md): it walks through every
step with a checklist, moving existing data across, and a post-deploy check script
(`infrastructure/scripts/smoke-test.sh`).

## 1. Server prerequisites

- Linux host (or a VM) with Docker Engine 24+ and the Compose plugin.
- 2 CPU, 4 GB RAM and 20 GB free disk for a small team. Backups need room for
  about two weeks of archives plus the database and uploads.
- A host name the team uses, e.g. `projects.example.internal`, resolving to
  the server.
- For remote access, a VPN (WireGuard, Tailscale). Do not expose the hub
  directly to the internet.

## 2. Configure

```sh
git clone <your repository> company-project-hub
cd company-project-hub
cp .env.example .env
chmod 600 .env
```

Edit `.env`:

| Setting | Value |
| --- | --- |
| `POSTGRES_PASSWORD` | Long random value (letters and digits). Also used inside `DATABASE_URL` by Compose. |
| `APP_ORIGIN` | The address people open, e.g. `https://projects.example.internal`. |
| `COOKIE_SECURE` | `true` once HTTPS is on (section 4). |
| `BACKUP_ENCRYPTION_KEY` | Output of the `new-key` command below. Store a copy in your password vault. |
| `BACKUP_DAILY_AT` | Daily backup time, default `02:30`. |
| `TZ` | Server time zone for the schedule, e.g. `Asia/Kolkata`. |
| `BACKUP_OFFSITE_HOST_DIR`, `BACKUP_OFFSITE_DIR` | Second backup location (see docs/backup-restore.md). |
| `VAULT_ITEM_URL_TEMPLATE` | Optional link template for vault items. |

Generate the backup key before the first start:

```sh
docker compose run --rm --no-deps api node dist/scripts/backup.js new-key
```

`.env` never goes into Git (it is in `.gitignore`), and secrets never go into
the database. Credentials in the hub are vault references only.

## 3. Start

```sh
docker compose up -d --build
docker compose ps            # all services healthy
curl -fsS http://localhost/api/health
```

The API applies pending database migrations each time it starts
(`prisma migrate deploy` never resets data).

Create the owner account. Pass the password through your shell, not the
command line:

```sh
read -s OWNER_PASSWORD && export OWNER_PASSWORD
docker compose exec -e OWNER_EMAIL=you@example.com -e OWNER_NAME="Your Name" -e OWNER_PASSWORD api node dist/scripts/seed-owner.js
unset OWNER_PASSWORD
```

Sign in, open **Settings** and check that every system health item is green.
Then open **Backups**, select **Back up now** and wait for the row to show
**Verified** with a passed restore test.

## 4. HTTPS

Use HTTPS whenever the hub is reached over a network (PRD §9.2).

1. Get a certificate for the host name: from your internal CA, or from Let's
   Encrypt with a DNS challenge if the name is public.
2. Copy `fullchain.pem` and `privkey.pem` to `infrastructure/nginx/certs/`
   on the server (`chmod 600 privkey.pem`). Never commit them.
3. In `docker-compose.yml`, change the nginx service to:

   ```yaml
   nginx:
     ports:
       - "80:80"
       - "443:443"
     volumes:
       - ./infrastructure/nginx/nginx-https.conf.example:/etc/nginx/conf.d/default.conf:ro
       - ./infrastructure/nginx/certs:/etc/nginx/certs:ro
   ```

4. Set `APP_ORIGIN=https://…` and `COOKIE_SECURE=true` in `.env`, then
   `docker compose up -d`.
5. Check with `curl -I https://<host>/api/health`: you should see a
   `Strict-Transport-Security` header. Plain HTTP redirects to HTTPS.

Renew the certificate before it expires and run `docker compose restart nginx`.
Record the certificate in **Domains & SSL** so the hub reminds you.

## 5. Updating

```sh
docker compose exec api node dist/scripts/backup.js create   # a verified backup first
git pull
docker compose up -d --build
docker compose logs -f api   # watch the migrations apply
```

If an update goes wrong, restore the backup you just made (see
docs/backup-restore.md) and check out the previous version.

## 6. Where data lives

| Volume | Contents |
| --- | --- |
| `pgdata` | PostgreSQL data |
| `uploads` | Uploaded documents, invoices and receipts |
| `backups` | Encrypted backup archives |
| `BACKUP_OFFSITE_HOST_DIR` (bind mount) | Copies of verified archives |

`docker compose down` keeps volumes. Never run `docker compose down -v` on a
live server: it deletes them.

## 7. Development compared with production

| | Development | Production |
| --- | --- | --- |
| Start | `npm run dev` | `docker compose up -d` |
| Database port | `127.0.0.1:${POSTGRES_HOST_PORT}` (compose.dev.yml) | Not published |
| API docs | `/api/docs` | Off |
| Cookies | `COOKIE_SECURE=false` | `true` behind HTTPS |
| Backups | Optional; set `BACKUP_ENCRYPTION_KEY` | Daily at `BACKUP_DAILY_AT` |

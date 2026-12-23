# Deploy on an Ubuntu server (Docker already installed)

Step-by-step guide for putting Company Project Hub on your own Ubuntu server
with Docker Compose. Follow the sections in order. [deployment.md](deployment.md)
has the general reference, and [backup-restore.md](backup-restore.md) has the
details of backups.

The stack is four containers: `postgres`, `api` (NestJS), `web` (Next.js) and
`nginx`. Only nginx publishes a port. The database is never exposed.

---

## 0. Pre-flight checklist

Tick these before you start.

- [ ] Ubuntu 22.04 or 24.04, x86-64 or ARM64, with at least 2 CPU, 4 GB RAM and 20 GB free disk.
- [ ] `docker --version` reports 24 or newer, and `docker compose version` works (Compose v2 plugin).
- [ ] Your user can run Docker without sudo (`sudo usermod -aG docker $USER`, then log out and back in).
- [ ] Docker starts on boot: `sudo systemctl enable docker`.
- [ ] You have decided how people reach the hub:
  - **A. VPN only** (recommended): Tailscale or WireGuard.
  - **B. Public host name with HTTPS**, e.g. `hub.yourdomain.com`.
  - **C. Office LAN only**, by IP address.
- [ ] For B: a DNS `A` record that points the host name at the server's public IP.
- [ ] The server can reach the internet while you build. Images and npm packages are downloaded, and Next.js fetches its font at build time.
- [ ] A password vault entry ready for: the database password, the backup encryption key and the owner password.

## 1. Copy the code to the server

The project folder is not a Git repository yet. Pick one of the two ways below.

**Recommended: a private Git repository.** This makes later updates easy.
`.gitignore` already keeps `.env`, `node_modules` and build output out of Git.

```sh
# on your PC, in the project folder
git init && git add . && git commit -m "Company Project Hub"
git remote add origin git@github.com:<you>/company-project-hub.git
git push -u origin main
# on the server
git clone git@github.com:<you>/company-project-hub.git ~/company-project-hub
```

**Or copy an archive** (Git Bash on Windows, run from the project folder):

```sh
tar --exclude=node_modules --exclude=.next --exclude=dist --exclude=.env \
    --exclude=.cache --exclude=.archive --exclude=apps/api/storage \
    --exclude=apps/api/backups -czf ../cph.tgz .
scp ../cph.tgz <user>@<server>:~
ssh <user>@<server> 'mkdir -p ~/company-project-hub && tar -xzf ~/cph.tgz -C ~/company-project-hub'
```

Never copy your local `.env` to the server. Create a new one there (next step).

## 2. Configure `.env` on the server

```sh
cd ~/company-project-hub
cp .env.example .env
chmod 600 .env
openssl rand -hex 24      # use the output as POSTGRES_PASSWORD
nano .env
```

Settings that matter in production. You can leave the development-only ones
(`DATABASE_URL`, `WEB_ORIGIN`, `POSTGRES_HOST_PORT`, `API_PORT`) as they are:
Compose sets its own values.

| Setting | Value |
| --- | --- |
| `POSTGRES_PASSWORD` | The `openssl rand -hex 24` output. Use letters and digits only. |
| `APP_ORIGIN` | The exact address people open, with no trailing slash: `https://hub.yourdomain.com`, `http://100.64.0.10` (Tailscale) or `http://192.168.1.20`. Sign-in and the MCP endpoint check this value. |
| `COOKIE_SECURE` | `true` when `APP_ORIGIN` starts with `https://`, otherwise `false`. |
| `TZ` | `Asia/Kolkata` (or your zone). The daily backup time uses it. |
| `BACKUP_DAILY_AT` | `02:30` (default). |
| `BACKUP_ENCRYPTION_KEY` | Generated below. |
| `HTTP_BIND` | Optional. Your Tailscale/VPN IP to listen only there. Leave it unset for every interface. |
| `HTTP_PORT` | `80` (default). |
| `HOSTINGER_API_TOKEN` | Optional, for **Sync from Hostinger**. |
| `GITHUB_TOKEN` | Optional, for **Import projects → GitHub** (read-only, fine-grained). |
| `OWNER_*` | Leave these empty. The owner is created in step 4. |

Generate the backup key. This also builds the API image, which takes a few minutes the first time:

```sh
docker compose run --rm --no-deps api node dist/scripts/backup.js new-key
```

Paste the key into `BACKUP_ENCRYPTION_KEY` and save a copy in your password
vault. **Without the key, no backup can ever be restored.**

## 3. Build and start

```sh
docker compose up -d --build
docker compose ps                 # postgres and api "healthy", web and nginx "running"
docker compose logs api | tail    # "API listening on port 4000"; migrations applied
curl -fsS http://localhost/api/health
```

The API applies database migrations every time it starts. `prisma migrate
deploy` never deletes data.

## 4. Data: start fresh, or bring your existing data across

### Option A: fresh start

```sh
read -s OWNER_PASSWORD && export OWNER_PASSWORD
docker compose exec -e OWNER_EMAIL=you@example.com -e OWNER_NAME="Your Name" -e OWNER_PASSWORD api node dist/scripts/seed-owner.js
unset OWNER_PASSWORD
```

### Option B: move your local data to the server

This moves your local hub: projects, hosting, domains, subscriptions,
documents, tasks, users and access tokens.

On your PC, in Git Bash, with the local database container running:

```sh
docker exec projects_hub-postgres-1 pg_dump -U cph -d cph --no-owner --no-privileges --clean --if-exists > cph.sql
tar -czf cph-storage.tgz -C apps/api storage
scp cph.sql cph-storage.tgz <user>@<server>:~/company-project-hub/
```

On the server:

```sh
cd ~/company-project-hub
docker compose stop api web
docker compose exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < cph.sql
docker compose start api web
# uploaded files (documents, invoices, receipts)
tar -xzf cph-storage.tgz
docker compose cp storage/. api:/app/storage/
docker compose exec -u root api chown -R node:node /app/storage
rm -rf storage cph.sql cph-storage.tgz       # the dump contains your data: do not leave it lying around
```

Sign in with your existing account. Your MCP access tokens move with the data,
but the MCP URL changes (see step 7).

## 5. Firewall and exposure

Docker-published ports **bypass ufw**. Opening or closing a port in ufw does
not hide nginx. Control exposure with `HTTP_BIND`, or with your cloud
provider's firewall.

```sh
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp          # only for option B (HTTPS)
sudo ufw enable
```

- **A. VPN only:** install Tailscale (`curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up`), then set `HTTP_BIND=<tailscale IP>` and `APP_ORIGIN=http://<tailscale IP or MagicDNS name>`. Run `docker compose up -d`. For HTTPS on Tailscale, `sudo tailscale cert <machine>.<tailnet>.ts.net` issues a certificate you can use in step 6.
- **B. Public host name:** keep `HTTP_BIND` unset and do step 6. Never run a public hub without HTTPS.
- **C. LAN only:** set `HTTP_BIND=<server LAN IP>`.

## 6. HTTPS (required for option B)

Let's Encrypt with certbot, on the host:

```sh
sudo apt install -y certbot
HOST=hub.yourdomain.com
cd ~/company-project-hub
docker compose stop nginx
sudo certbot certonly --standalone -d $HOST --agree-tos -m you@example.com --non-interactive
mkdir -p infrastructure/nginx/certs
sudo cp -L /etc/letsencrypt/live/$HOST/fullchain.pem /etc/letsencrypt/live/$HOST/privkey.pem infrastructure/nginx/certs/
sudo chown $USER infrastructure/nginx/certs/*.pem && chmod 600 infrastructure/nginx/certs/privkey.pem
```

Create `docker-compose.override.yml`. Compose loads it automatically, so the
main file stays untouched:

```yaml
services:
  nginx:
    ports:
      - "443:443"
    volumes:
      - ./infrastructure/nginx/nginx-https.conf.example:/etc/nginx/conf.d/default.conf:ro
      - ./infrastructure/nginx/certs:/etc/nginx/certs:ro
```

Set `APP_ORIGIN=https://hub.yourdomain.com` and `COOKIE_SECURE=true` in
`.env`, then run `docker compose up -d`.

Automatic renewal. Certbot's timer runs these hooks:

```sh
sudo tee /etc/letsencrypt/renewal-hooks/pre/cph.sh >/dev/null <<EOF
#!/bin/sh
cd $HOME/company-project-hub && docker compose stop nginx
EOF
sudo tee /etc/letsencrypt/renewal-hooks/post/cph.sh >/dev/null <<EOF
#!/bin/sh
cp -L /etc/letsencrypt/live/$HOST/fullchain.pem /etc/letsencrypt/live/$HOST/privkey.pem $HOME/company-project-hub/infrastructure/nginx/certs/
chown $USER $HOME/company-project-hub/infrastructure/nginx/certs/*.pem
cd $HOME/company-project-hub && docker compose start nginx
EOF
sudo chmod +x /etc/letsencrypt/renewal-hooks/pre/cph.sh /etc/letsencrypt/renewal-hooks/post/cph.sh
sudo certbot renew --dry-run
```

Record the certificate in **Domains & SSL** so the hub reminds you before it expires.

## 7. Validate the deployment

### Automated checks

```sh
bash infrastructure/scripts/smoke-test.sh
# behind an internal CA, or if the host name does not resolve on the server itself:
INSECURE=1 bash infrastructure/scripts/smoke-test.sh https://hub.yourdomain.com
```

The script only reads. It checks:
- `.env` permissions, and that the required settings are set (it never prints their values);
- container health, the database tools and the migration state;
- that PostgreSQL and ports 3000/4000 are not published;
- health, sign-in page, 401 without a session or MCP token, API docs off;
- security headers, HSTS and the HTTPS redirect;
- that the backup folders are writable.

All checks must pass. Read each warning.

### Functional checklist in the browser

- [ ] Sign in. A wrong password is refused, and 6 fast wrong attempts are rate limited.
- [ ] **Settings → System health** is all green.
- [ ] **Backups → Back up now**: the row reaches **Verified** with a passed restore test.
- [ ] **Projects**: create a test project, edit it, archive it, then delete it.
- [ ] **Projects → Import**: a local folder scan works, and GitHub works if the token is set.
- [ ] **Tasks / Roadmap / Milestones** load.
- [ ] **Documents**: upload a PDF, open it in the viewer, delete it.
- [ ] **Hosting & Servers / Domains**: **Sync from Hostinger** works if the token is set.
- [ ] **Subscriptions** and **Expenses** show totals. Expenses lists your hosting, domains and subscriptions.
- [ ] **Renewals** and **Reports** load. A CSV export downloads.
- [ ] **Credentials Vault** shows references only, never secrets.
- [ ] **Settings → Access tokens & MCP**: create a token (see below).
- [ ] Sign out, then sign in from a second device on the VPN or LAN.
- [ ] Reboot the server (`sudo reboot`). Everything comes back on its own.

### Reconnect MCP clients (Claude Code)

The MCP URL is now `<APP_ORIGIN>/api/mcp`. The **Access tokens & MCP** panel
shows the exact command. On each machine that uses it:

```sh
claude mcp remove projects-hub
claude mcp add --transport http projects-hub https://hub.yourdomain.com/api/mcp --header "Authorization: Bearer <token>"
```

With option A, the machine running Claude Code must be on the same tailnet or VPN.

## 8. Backups

- Daily at `BACKUP_DAILY_AT` (server `TZ`). Each run is encrypted, verified and restore-tested.
- Archives stay inside the Docker volume `backups` **on the same disk**. Add a second copy:
  ```sh
  sudo mkdir -p /mnt/backup-disk/cph && sudo chown 1000:1000 /mnt/backup-disk/cph
  # .env
  BACKUP_OFFSITE_HOST_DIR=/mnt/backup-disk/cph
  BACKUP_OFFSITE_DIR=/app/offsite
  ```
  Then run `docker compose up -d`. The API runs as uid 1000, so the folder must be writable by it.
- Once a quarter, practise a restore ([backup-restore.md](backup-restore.md#restore-drill)).

## 9. Updating

```sh
cd ~/company-project-hub
docker compose exec api node dist/scripts/backup.js create   # verified backup first
git pull                                                     # or copy the new archive over
docker compose up -d --build
docker compose logs -f api                                   # watch the migrations apply
bash infrastructure/scripts/smoke-test.sh
docker image prune -f                                        # remove old dangling images
```

**Rollback:** check out the previous version, run `docker compose up -d --build`,
then restore the backup taken before the update:

```sh
docker compose exec api node dist/scripts/backup.js restore <backup-id> --confirm
```

## 10. Day-to-day operations

| Task | Command |
| --- | --- |
| Status | `docker compose ps` |
| Logs | `docker compose logs -f api` (or `web`, `nginx`, `postgres`) |
| Restart one service | `docker compose restart api` |
| Stop / start everything | `docker compose stop` / `docker compose start` |
| Disk use | `docker system df`, `df -h` |
| Database shell | `docker compose exec postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'` |

Never run `docker compose down -v` or `docker volume prune` on this server.
Both delete the database, the uploads and the backups.

## 11. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| **502 Bad Gateway** | nginx cannot reach the api or web container. Run `docker compose ps`: every service must be `running (healthy)`. If one is restarting or missing, read its log (`docker compose logs --tail=80 api` or `web`). The web container only starts after the api is healthy, so an api failure also takes the pages down. If everything is healthy, recreate nginx: `docker compose up -d --force-recreate nginx`. Builds before 23 Dec 2026 had an nginx config that kept a recreated container's old address; pull the current `infrastructure/nginx/nginx.conf`. |
| **403 "Origin not allowed." at sign-in** | `APP_ORIGIN` does not match the address in the browser bar (scheme, host and port). Fix `.env`, then `docker compose up -d api`; `restart` does not reload `.env`. |
| **Signed in but sent straight back to the login page** | `COOKIE_SECURE=true` on plain `http://`. Use `false` for HTTP, `true` only with HTTPS. |
| **Build fails with "Cannot find module ./backups/…"** | Source folders were missing from the copy. Pull the current `.gitignore`/`.dockerignore` and make sure `apps/api/src/backups` and `apps/web/features/backups` exist on the server. |

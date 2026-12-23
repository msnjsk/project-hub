# Company Project Hub

Self-hosted portal for managing a software company's projects, documentation,
infrastructure, credentials (as vault references), mobile releases and
subscriptions. The full specification is in
[company-project-hub-requirements-roadmap.md](company-project-hub-requirements-roadmap.md).

**Status:** version 1.0.0. All eight roadmap phases are done.

| Area | What you can do |
| --- | --- |
| Dashboard | Live figures from every module: projects, open and overdue tasks, milestones, subscription spend, renewals, deployments, activity, alerts and the last successful backup. The notification bell shows the same alerts. |
| Projects | Create, edit, search and filter projects. Import existing projects from a local folder or GitHub (stack, repository link and README detected). Status, health, priority, technology stacks, archive and restore, JSON export, activity history. |
| Work | Phases with progress, tasks (board and list, dependencies), milestones, roadmap timeline. |
| Documentation | Markdown documents with live preview, version history with compare and restore, README generation, Markdown and PDF uploads, search, completeness, zip export, warnings for text that looks like a secret. |
| Infrastructure | Hosting accounts and services, domains and SSL (with one-click sync of VPS servers, web hosting plans and domains from the Hostinger API), credential vault references (never secret values), renewals with reminder windows. |
| Delivery | Environments, build and deployment guides, deployment history with rollbacks, mobile apps and Google Play and App Store releases. |
| Finance | Subscriptions with project allocation and invoices, expenses with receipts, 13 reports exported as CSV, JSON or Markdown. |
| Operations | Encrypted, verified and restore-tested backups with a daily schedule, retention and an offsite copy. Settings with password change and system health. |
| AI assistants (MCP) | An MCP server at `/api/mcp` lets Claude Code and other MCP clients look up projects and update tasks, work logs, deployments and documents while you work. Personal access tokens (read only or read and write, revocable) in Settings. See [docs/mcp.md](docs/mcp.md). |

Uploaded files are kept in `STORAGE_DIR` (`apps/api/storage` in development, a
Docker volume in production).

## Stack

| Layer | Technology |
| --- | --- |
| Web | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui |
| API | NestJS 11, REST, Zod validation, OpenAPI at `/api/docs` (development only) |
| Database | PostgreSQL 17 with Prisma 6 |
| Auth | Argon2id passwords, database sessions in an HTTP-only cookie, login rate limiting, CSRF header check |
| Deployment | Docker Compose with nginx in front |

## Repository layout

```text
apps/
  web/              Next.js app (app/, components/, features/, hooks/, services/, styles/)
  api/              NestJS API (src/<module>/, prisma/schema.prisma, prisma/migrations/)
infrastructure/
  docker/           Dockerfiles and the development compose override
  nginx/            Reverse proxy config
  backup/           Pointer to the backup guide (backups are built into the API)
docs/               Deployment, backup and restore, security checklist, monitoring
docker-compose.yml  Production stack: postgres, api, web, nginx
.env.example        Every setting, with comments
```

## Local development

Needs Node.js 22 or newer and Docker.

```sh
cp .env.example .env        # set POSTGRES_PASSWORD and the same value in DATABASE_URL
npm install
npm run db:up               # PostgreSQL on 127.0.0.1:5432
npm run db:migrate          # apply migrations
# Set OWNER_EMAIL, OWNER_NAME and OWNER_PASSWORD (12+ characters) in .env, then:
npm run db:seed-owner       # create the owner account; then remove OWNER_PASSWORD from .env
npm run dev                 # API on :4000, web on http://localhost:3000
```

The web app forwards `/api/*` to the API, so the browser only ever talks to
`localhost:3000`. To reset a forgotten password, set a new `OWNER_PASSWORD`
and run `npm run db:seed-owner` again. This also signs out every session.

| Command | What it does |
| --- | --- |
| `npm run dev` | API and web with hot reload |
| `npm run build` | Production build of both apps |
| `npm run typecheck` | TypeScript checks for both apps |
| `npm test` | API unit tests |
| `npm run backup -w @cph/api -- <command>` | Backups from the command line (`create`, `list`, `verify`, `test-restore`, `prune`, `restore`, `new-key`) |
| `npm run lint` | ESLint for the web app |
| `npm run prisma:studio -w @cph/api` | Browse the database |

## Deploying with Docker

The full guide is [docs/deployment.md](docs/deployment.md); for a step-by-step Ubuntu walkthrough with a checklist, see [docs/deploy-ubuntu.md](docs/deploy-ubuntu.md). In short:

```sh
cp .env.example .env        # POSTGRES_PASSWORD, APP_ORIGIN, BACKUP_ENCRYPTION_KEY; COOKIE_SECURE=true behind HTTPS
docker compose up -d --build
read -s OWNER_PASSWORD && export OWNER_PASSWORD
docker compose exec -e OWNER_EMAIL=you@example.com -e OWNER_NAME="Your Name" -e OWNER_PASSWORD api node dist/scripts/seed-owner.js
```

Only nginx publishes a port (`HTTP_PORT`, default 80). PostgreSQL stays on the
private Docker network. Data lives in the `pgdata`, `uploads` and `backups`
volumes. The API applies pending migrations each time it starts.

| Guide | Covers |
| --- | --- |
| [docs/deployment.md](docs/deployment.md) | Server set-up, HTTPS with nginx, updates, where data lives |
| [docs/deploy-ubuntu.md](docs/deploy-ubuntu.md) | Ubuntu step by step: checklist, moving existing data, firewall, Let's Encrypt, validation |
| [docs/backup-restore.md](docs/backup-restore.md) | What is backed up, verification, schedule, retention, offsite copies, restore and disaster recovery |
| [docs/security-checklist.md](docs/security-checklist.md) | Built-in controls, go-live and quarterly checks, what to do after a leak |
| [docs/monitoring.md](docs/monitoring.md) | Health endpoints, Uptime Kuma, backup alerts, logs |

## Security rules

- Never put passwords, API keys, private keys or `.env` files in the database,
  documents, logs or Git. Credentials are stored as a vault item reference only.
- The API requires a session on every route except login and health.
- Backup archives are encrypted. Keep `BACKUP_ENCRYPTION_KEY` in your password
  vault: without it no backup can be restored.
- State-changing requests must send `x-cph-csrf: 1`. `services/api.ts` in the
  web app does this for you.

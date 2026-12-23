# Monitoring

PRD §4.3 asks for health checks and error logging without secret values.
PRD §9 suggests Uptime Kuma. This page lists what to watch and how.

## Health endpoints

| Endpoint | Access | Use |
| --- | --- | --- |
| `GET /api/health` | Public | Up or down. Checks the database with `SELECT 1`. Returns 200 `{"status":"ok"}` or 503. Used by the Docker health check. Point uptime monitors here. |
| `GET /api/system/health` | Signed in | The detail behind **Settings → System health**: database latency and migrations, whether storage and the backup folder are writable and their free space, backup freshness, backup tools, and the security settings. Never returns configuration values. |

`/api/system/health` reports `status`:

- `ok` when everything passes.
- `degraded` when the database is up but something needs attention: low disk
  space (under 1 GB or 5 % free), no verified backup in 36 hours, or missing
  backup tools.
- `error` when the database is down.

## Uptime Kuma

Run it on a different machine from the hub, so it still alerts when the hub's
server is down.

1. Add an **HTTP(s)** monitor for `https://<host>/api/health`, interval 60 s,
   expected status 200. For an internal CA certificate, add the CA to Uptime
   Kuma or tick "Ignore TLS errors".
2. Add an **HTTP(s) – Keyword** monitor for the same URL with keyword `"up"`.
   It fails when the API answers but the database does not.
3. Add a **TCP** or **Certificate expiry** check on port 443 to catch
   certificate expiry (Uptime Kuma warns 14 days ahead by default).
4. Connect a notification channel your team reads (email, Slack, Teams,
   Telegram).

The hub also tracks certificate, domain and hosting renewals on its
**Renewals** page.

## Backups

Backup failures show up in the hub itself:

- A dashboard alert and the notification bell, when the latest backup failed,
  when no verified backup is newer than 36 hours, or when backups are not set up.
- The **Backups** page and the `backups` report.

To get an alert outside the hub as well, use an Uptime Kuma **Push** monitor
with a heartbeat interval of 26 hours. Run this from host cron after the daily
backup window. It pings only when the newest backup is verified, so a failed or
missed backup lets the monitor time out and alert:

```sh
docker compose exec -T api node dist/scripts/backup.js list | awk 'NR==1' | grep -q VERIFIED \
  && curl -fsS "https://uptime.example.internal/api/push/<token>?status=up&msg=backup-ok" >/dev/null
```

Or let the push monitor ping only when `backup.js create` exits 0, if you run
backups from cron (docs/backup-restore.md).

## Logs

```sh
docker compose logs -f api      # requests that failed, migrations, backup runs
docker compose logs -f nginx    # access log
docker compose logs --since 24h api | grep -E "ERROR|WARN"
```

- The API logs warnings and errors with a request id. Error responses carry the
  same `requestId`, so a message a user reports can be found in the log.
- Query parameters, request bodies, passwords, tokens and backup keys are never
  logged. Database tool errors have connection passwords masked.
- Docker keeps container logs. To cap their size, add to each service:

  ```yaml
  logging:
    driver: json-file
    options: { max-size: "10m", max-file: "5" }
  ```

## Disk

Backups grow with the data. Check free space in **Settings → System health**
(the backup folder turns red below 1 GB or 5 % free), or on the host:

```sh
docker system df -v | grep -E "pgdata|uploads|backups"
df -h /var/lib/docker
```

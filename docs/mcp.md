# MCP server: let AI assistants keep the hub up to date

The hub has a built-in [Model Context Protocol](https://modelcontextprotocol.io) server. With it,
an assistant such as Claude Code can look up the project you are working on and keep the hub in step
as it works: it moves tasks along, logs what was done, records deployments and updates documents.
You no longer update the hub by hand.

- Endpoint: `POST /api/mcp` (Streamable HTTP, stateless, JSON responses).
- Development: `http://localhost:4000/api/mcp`. MCP clients talk to the API directly, not through
  the Next.js dev server.
- Production behind nginx: `https://<your hub>/api/mcp`.
- Authentication: a personal access token, sent as `Authorization: Bearer cph_pat_…`. The endpoint
  does not accept session cookies.

## 1. Create a token

In the hub, open **Settings → Access tokens & MCP** and create a token:

| Choice | Meaning |
| --- | --- |
| Name | Where the token is used, e.g. "Laptop – Claude Code". It appears in the activity log next to every change. |
| Read only | Look up projects, tasks, documents, deployments, renewals, subscription costs and backup status. |
| Read and write | Also create and update tasks, log work, record deployments, and create and edit documents. Viewers can only create read-only tokens. |
| Expires | 7, 30 or 90 days, 1 year, or never. Prefer an expiry. |

The token is shown **once**. The hub stores only its SHA-256 hash. If a token is lost or leaked,
revoke it in the same place; it stops working at once.

## 2. Connect Claude Code

Run this once. The Settings page shows the same command with your token and URL filled in:

```bash
claude mcp add --transport http projects-hub http://localhost:4000/api/mcp \
  --header "Authorization: Bearer cph_pat_…"
```

To share the set-up in a repository, commit a `.mcp.json` that reads the token from an
environment variable, and set `CPH_TOKEN` on each machine. Never commit the token itself.

```json
{
  "mcpServers": {
    "projects-hub": {
      "type": "http",
      "url": "http://localhost:4000/api/mcp",
      "headers": { "Authorization": "Bearer ${CPH_TOKEN}" }
    }
  }
}
```

Any other MCP client that supports Streamable HTTP with custom headers works the same way.

## 3. Tell the assistant to keep the hub updated

The server already sends the assistant short usage instructions. To make updates happen reliably,
add a section like this to each project's `CLAUDE.md`, with the project's own code:

```markdown
## Project Hub

This repository is project **CN-001** in the Company Project Hub (MCP server `projects-hub`).

- Before starting work, call `get_project_context` (project CN-001) to read the requirements,
  architecture, roadmap, open tasks and build and deployment guides.
- When you start a task, set it to IN_PROGRESS with `update_task`. When it is finished,
  set it to DONE with short `completionNotes`. Use BLOCKED with `notes` when stuck.
- New work that is not a task yet: add it with `create_task`.
- At the end of a session, call `log_work` with a 2–5 line summary and the latest commit hash.
- After deploying, call `record_deployment` (environment, version, commit).
- When the build or deployment changes, update them with `save_build_guide`,
  `save_deployment_guide` or `save_environment`. When the design changes, update the documents
  with `update_document`. Move phases and milestones on with `update_phase` and `update_milestone`.
- Never send secrets, keys, tokens or .env values to the hub.
```

If you leave out the project code, the assistant can find it: `find_project_for_repo` matches the
repository's git remote to the project's **Repository URL** in the hub, or failing that the folder
name. Set the Repository URL on each project so the match is exact.

## Tools

| Tool | Access | What it does |
| --- | --- | --- |
| `find_project_for_repo` | read | Matches a git remote URL (or folder name) to a hub project. |
| `list_projects` | read | Projects with status, health, priority, target date and URLs. |
| `get_project_context` | read | Everything in one call: the project record, the full text of the requirements and architecture documents, phases and milestones, open tasks, the build guide, deployment guides, environments, recent deployments, and a `missing` list of what still needs filling in. |
| `get_roadmap` | read | Phases (with progress and dates) and milestones (with acceptance criteria), with ids. |
| `get_build_and_deploy` | read | Build guide, deployment guide for each environment, and environments. |
| `get_project` | read | One project in detail: technologies, task counts, phases, open milestones, recent deployments, domains and recent activity. |
| `list_tasks`, `get_task` | read | A project's tasks (open ones by default) and one task in full. |
| `search_docs`, `get_document` | read | Full-text search over documents, and a document's Markdown and current version. |
| `list_deployments` | read | Recent deployments of a project. |
| `upcoming_renewals` | read | Domains, hosting, SSL and subscriptions renewing or expired. |
| `subscription_costs` | read | Monthly and yearly spend by currency and category. |
| `backup_status` | read | Backup health and the last verified backup. |
| `create_task`, `update_task` | write | Add a task; change status, priority, notes, due date or hours. |
| `log_work` | write | A work summary on the project's activity timeline, optionally linked to tasks and a commit. |
| `record_deployment` | write | Adds a deployment to the project's history. |
| `apply_standard_phases`, `create_phase`, `update_phase` | write | Roadmap phases: the seven standard ones, custom ones, and status, progress, dates, deliverables and blockers. |
| `create_milestone`, `update_milestone` | write | Milestones with acceptance criteria. Completing one needs every mandatory criterion done. |
| `save_build_guide`, `save_deployment_guide`, `save_environment` | write | Build guide, deployment guide for each environment, and environments. Only the fields sent change; an empty string clears a field. |
| `create_document`, `update_document` | write | New Markdown document, or a new version of one. The edit fails if someone changed the document since it was read. |

Projects are referred to by code (e.g. `CN-001`, any case) or id. `create_task` and `update_task` also accept
a `phaseId` and a `milestoneId`.

## Document a project from its repository

With a read-and-write token, the server offers a prompt called **`document_project`**. In Claude Code, open
the project's repository and run:

```
/mcp__projects-hub__document_project CN-001
```

Leave out the code and Claude finds the project from the git remote. Claude then:

1. Reads what the hub already has (`get_project_context`), including its `missing` list.
2. Studies the repository: README, manifests, source layout, data models, API routes, CI and deploy
   configuration, and recent commits. It does not open `.env` files, keystores or other secret files.
3. **Shows you a plan and waits for your approval.** The plan lists the documents, phases and milestones,
   10–25 tasks, the build and deployment guides, the environments, and questions only you can answer
   (business goal, client, dates).
4. After you approve, writes them to the hub. New documents start with a note that an AI drafted them
   from the repository and need review. Build, testing, deployment, rollback and environment details
   go into the structured guides rather than separate documents.
5. Checks the `missing` list again, logs the work, and tells you what still needs a person.

Existing content is treated as written by people: it is extended or corrected, not replaced.

## Safety

- **Credentials are never exposed.** No tool returns vault references, hosting credentials or
  secrets, and hosting, domains, subscriptions and backups are read only.
- **Secrets are refused.** All free text sent to the hub goes through the document secret scanner.
  This covers task titles, notes, work logs, deployment notes and documents. A match is refused,
  with the field and kind named but never the value. There is no override through MCP. Hub tokens
  pasted into documents are detected too.
- **Changes are visible.** Every change is in the activity log, under the token owner's name, with
  `via: "mcp"` and the token name.
- **The same rules as the web app apply.** Tools call the same services and validation as the web
  app, so archived projects stay read only, task dependencies are enforced, and so on.
- **Limits.**
  - Viewers' tokens are read only, and a user demoted to viewer loses write access at once.
  - Deactivated users' tokens stop working.
  - The endpoint is limited to 120 requests per minute per IP.
  - Requests with a foreign `Origin` header are refused.
- **Tokens cannot manage tokens.** Creating, listing and revoking tokens needs a signed-in browser
  session.

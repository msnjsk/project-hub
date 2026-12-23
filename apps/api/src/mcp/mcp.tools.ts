import { Logger } from "@nestjs/common";
import { DeploymentResult, DocumentCategory, EnvironmentKind, Priority, ProjectStatus, TaskStatus } from "@prisma/client";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { appVersion } from "../backups/backup.config";
import { createDeploymentSchema } from "../delivery/delivery.schemas";
import { createDocumentSchema, updateDocumentSchema } from "../documents/documents.schemas";
import { comparableUrl } from "../imports/imports.service";
import { listProjectsQuerySchema } from "../projects/projects.schemas";
import { createTaskSchema, listTasksQuerySchema, updateTaskSchema } from "../work/work.schemas";
import type { TokenPrincipal } from "./access-tokens.service";
import { registerContextTools } from "./mcp.context";
import { day, type HubServices, parse, projectRef, READ, refuseSecrets, resolveProject, taskSummary, ToolError, toolRunner, WRITE } from "./mcp.shared";

export { refuseSecrets, type HubServices } from "./mcp.shared";

const INSTRUCTIONS = `Company Project Hub: the team's record of projects, tasks, documents, deployments, hosting, domains and subscriptions.

When you work inside a code repository:
1. Call find_project_for_repo with the repository's git remote URL (git remote get-url origin) and folder name to learn which hub project it is. Use the projectCode it returns in later calls.
2. Before starting, call get_project_context once: it returns the requirements, architecture, roadmap (phases and milestones), open tasks and build and deployment guides, plus what is still missing. When you start a task, set it to IN_PROGRESS with update_task; when you finish, set it to DONE with completionNotes.
3. At the end of a working session, call log_work with a short summary of what changed.
4. After a deployment, call record_deployment. When the build, deployment or design changes, keep the build guide, deployment guides and documents current.
5. To document a repository that the hub knows little about, use the document_project prompt.

Never send passwords, API keys, tokens, private keys or .env values to any tool: the hub refuses text that looks like a secret.`;

const MAX_SUMMARY = 4000;

/** Builds the MCP server for one authenticated request. Write tools exist only for write tokens. */
export function buildHubServer(principal: TokenPrincipal, hub: HubServices): McpServer {
  const server = new McpServer({ name: "company-project-hub", version: appVersion() }, { instructions: INSTRUCTIONS });
  const { user } = principal;
  const logger = new Logger("McpTools");

  const run = toolRunner(logger);
  const read = READ;
  const write = WRITE;

  // ── Read tools ──────────────────────────────────────────────────────────

  server.registerTool(
    "find_project_for_repo",
    {
      title: "Find the hub project for a repository",
      description: "Matches a git remote URL (or, failing that, the folder name) to a hub project. Call this first when working in a repository.",
      inputSchema: {
        repositoryUrl: z.string().trim().max(500).optional().describe("Output of `git remote get-url origin`"),
        folderName: z.string().trim().max(200).optional().describe("Name of the repository folder"),
      },
      annotations: read,
    },
    (args) => run("find_project_for_repo", () => findProjectForRepo(hub, args.repositoryUrl, args.folderName))(),
  );

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      description: "Projects with their status, health, priority, target date and URLs.",
      inputSchema: {
        search: z.string().trim().max(200).optional().describe("Matches name, code, client or description"),
        status: z.array(z.enum(ProjectStatus)).max(10).optional(),
        includeArchived: z.boolean().default(false),
      },
      annotations: read,
    },
    (args) =>
      run("list_projects", async () => {
        const query = parse(listProjectsQuerySchema, { search: args.search, status: args.status?.join(","), archived: args.includeArchived ? "all" : "active", pageSize: 100 });
        const result = await hub.projects.list(query);
        return {
          total: result.total,
          projects: result.items.map((p) => ({
            projectCode: p.projectCode,
            name: p.name,
            status: p.status,
            health: p.health,
            priority: p.priority,
            targetDate: day(p.targetDate),
            repositoryUrl: p.repositoryUrl,
            productionUrl: p.productionUrl,
            archived: Boolean(p.archivedAt),
            counts: p._count,
          })),
        };
      })(),
  );

  server.registerTool(
    "get_project",
    {
      title: "Get a project overview",
      description: "One project in detail: record, technologies, task counts, phases, open milestones, recent deployments, domains and recent activity.",
      inputSchema: { project: projectRef },
      annotations: read,
    },
    (args) => run("get_project", () => projectOverview(hub, args.project))(),
  );

  server.registerTool(
    "list_tasks",
    {
      title: "List a project's tasks",
      description: "Tasks of one project, by default only open ones (not DONE or CANCELLED).",
      inputSchema: {
        project: projectRef,
        status: z.array(z.enum(TaskStatus)).max(7).optional().describe("Defaults to every open status"),
        search: z.string().trim().max(200).optional(),
      },
      annotations: read,
    },
    (args) =>
      run("list_tasks", async () => {
        const project = await resolveProject(hub, args.project);
        const statuses = args.status?.length ? args.status : (["BACKLOG", "TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] as TaskStatus[]);
        const query = parse(listTasksQuerySchema, { projectId: project.id, status: statuses.join(","), search: args.search, includeArchived: "true", pageSize: 200 });
        const result = await hub.tasks.list(query);
        return { project: project.projectCode, total: result.total, tasks: result.items.map(taskSummary) };
      })(),
  );

  server.registerTool(
    "get_task",
    {
      title: "Get a task",
      description: "A task with its description, notes, dependencies and dates.",
      inputSchema: { taskId: z.uuid() },
      annotations: read,
    },
    (args) =>
      run("get_task", async () => {
        const task = await hub.tasks.get(args.taskId);
        return { ...taskSummary(task), description: task.description, notes: task.notes, completionNotes: task.completionNotes, dependencies: task.dependencies, dependents: task.dependents, project: task.project.projectCode };
      })(),
  );

  server.registerTool(
    "search_docs",
    {
      title: "Search documents",
      description: "Full-text search over project documents (requirements, architecture, guides, READMEs). Returns ids and snippets; read one with get_document.",
      inputSchema: { query: z.string().trim().min(1).max(200), project: projectRef.optional() },
      annotations: read,
    },
    (args) =>
      run("search_docs", async () => {
        const project = args.project ? await resolveProject(hub, args.project) : null;
        const result = await hub.documents.list({ search: args.query, projectId: project?.id, category: [], format: [], deleted: "active", includeArchived: true, sort: "updated", page: 1, pageSize: 25 });
        return {
          total: result.total,
          documents: result.items.map((d) => ({ id: d.id, title: d.title, category: d.category, format: d.format, version: d.version, project: d.project.projectCode, updatedAt: d.updatedAt, snippet: d.snippet })),
        };
      })(),
  );

  server.registerTool(
    "get_document",
    {
      title: "Read a document",
      description: "A document's Markdown content and current version (needed as baseVersion to update it).",
      inputSchema: { documentId: z.uuid() },
      annotations: read,
    },
    (args) =>
      run("get_document", async () => {
        const doc = await hub.documents.get(args.documentId);
        if (doc.deletedAt) throw new ToolError("This document is deleted.");
        return { id: doc.id, title: doc.title, category: doc.category, format: doc.format, version: doc.version, project: doc.project.projectCode, updatedAt: doc.updatedAt, content: doc.format === "MARKDOWN" ? doc.content : "(PDF document: content is not available as text)" };
      })(),
  );

  server.registerTool(
    "list_deployments",
    {
      title: "List deployments",
      description: "Recent deployments of a project, newest first.",
      inputSchema: { project: projectRef, limit: z.number().int().min(1).max(100).default(20) },
      annotations: read,
    },
    (args) =>
      run("list_deployments", async () => {
        const project = await resolveProject(hub, args.project);
        const rows = await hub.prisma.deployment.findMany({
          where: { projectId: project.id },
          orderBy: { deployedAt: "desc" },
          take: args.limit,
          select: { id: true, environment: true, version: true, buildIdentifier: true, result: true, deployedAt: true, notes: true },
        });
        return { project: project.projectCode, deployments: rows };
      })(),
  );

  server.registerTool(
    "upcoming_renewals",
    {
      title: "Upcoming renewals",
      description: "Domains, hosting, SSL certificates and subscriptions that renew or expire soon, including already expired ones.",
      inputSchema: { days: z.number().int().min(1).max(365).default(60) },
      annotations: read,
    },
    (args) =>
      run("upcoming_renewals", async () => {
        const result = await hub.renewals.upcoming(args.days, true);
        return { days: args.days, counts: result.counts, renewals: result.items.map(({ href: _href, ...rest }) => ({ ...rest, date: day(rest.date) })) };
      })(),
  );

  server.registerTool(
    "subscription_costs",
    {
      title: "Subscription costs",
      description: "Monthly and yearly subscription spend by currency and category, with upcoming renewals.",
      inputSchema: {},
      annotations: read,
    },
    () => run("subscription_costs", () => hub.subscriptions.dashboard())(),
  );

  server.registerTool(
    "backup_status",
    {
      title: "Backup status",
      description: "Whether backups are configured and healthy, and when the last verified backup ran.",
      inputSchema: {},
      annotations: read,
    },
    () =>
      run("backup_status", async () => {
        const status = await hub.backups.status();
        return {
          health: status.health,
          configured: status.configured,
          problems: status.problems,
          schedule: status.schedule,
          lastVerified: status.lastVerified ? { startedAt: status.lastVerified.startedAt, type: status.lastVerified.backupType } : null,
          lastFailed: status.lastFailed ? { startedAt: status.lastFailed.startedAt, type: status.lastFailed.backupType } : null,
          verifiedCount: status.verifiedCount,
        };
      })(),
  );

  registerContextTools(server, principal, hub, run);

  if (principal.token.scope !== "WRITE") return server;

  // ── Write tools ─────────────────────────────────────────────────────────

  server.registerTool(
    "create_task",
    {
      title: "Create a task",
      description: "Adds a task to a project.",
      inputSchema: {
        project: projectRef,
        title: z.string().trim().min(1).max(250),
        description: z.string().max(10_000).optional(),
        status: z.enum(TaskStatus).default("TODO"),
        priority: z.enum(Priority).default("MEDIUM"),
        dueDate: z.iso.date().optional().describe("YYYY-MM-DD"),
        estimatedHours: z.number().min(0).max(99_999).optional(),
        tags: z.array(z.string().max(40)).max(20).optional(),
        phaseId: z.uuid().optional().describe("Phase id from get_project_context or get_roadmap"),
        milestoneId: z.uuid().optional().describe("Milestone id from get_project_context or get_roadmap"),
      },
      annotations: write,
    },
    (args) =>
      run("create_task", async () => {
        refuseSecrets({ title: args.title, description: args.description });
        const project = await resolveProject(hub, args.project);
        const input = parse(createTaskSchema, {
          projectId: project.id,
          title: args.title,
          description: args.description,
          status: args.status,
          priority: args.priority,
          dueDate: args.dueDate,
          estimatedHours: args.estimatedHours,
          tags: args.tags,
          phaseId: args.phaseId,
          milestoneId: args.milestoneId,
        });
        return taskSummary(await hub.tasks.create(input, user));
      })(),
  );

  server.registerTool(
    "update_task",
    {
      title: "Update a task",
      description: "Changes a task's status or details. Use status IN_PROGRESS when starting, DONE (with completionNotes) when finished, BLOCKED with notes when stuck.",
      inputSchema: {
        taskId: z.uuid(),
        status: z.enum(TaskStatus).optional(),
        priority: z.enum(Priority).optional(),
        title: z.string().trim().min(1).max(250).optional(),
        description: z.string().max(10_000).optional(),
        notes: z.string().max(10_000).optional(),
        completionNotes: z.string().max(5000).optional(),
        dueDate: z.iso.date().nullable().optional().describe("YYYY-MM-DD, or null to clear"),
        actualHours: z.number().min(0).max(99_999).optional(),
        phaseId: z.uuid().nullable().optional().describe("Phase id, or null to unlink"),
        milestoneId: z.uuid().nullable().optional().describe("Milestone id, or null to unlink"),
      },
      annotations: write,
    },
    (args) =>
      run("update_task", async () => {
        const { taskId, ...changes } = args;
        refuseSecrets({ title: changes.title, description: changes.description, notes: changes.notes, completionNotes: changes.completionNotes });
        const input = parse(updateTaskSchema, Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)));
        return taskSummary(await hub.tasks.update(taskId, input, user));
      })(),
  );

  server.registerTool(
    "log_work",
    {
      title: "Log work on a project",
      description: "Records a short summary of work done (shown on the project's activity timeline). Call at the end of a working session.",
      inputSchema: {
        project: projectRef,
        summary: z.string().trim().min(1).max(MAX_SUMMARY),
        taskIds: z.array(z.uuid()).max(20).optional().describe("Tasks this work relates to"),
        commit: z.string().trim().max(100).optional().describe("Latest commit hash, if any"),
      },
      annotations: write,
    },
    (args) =>
      run("log_work", async () => {
        refuseSecrets({ summary: args.summary });
        const project = await resolveProject(hub, args.project);
        if (project.archivedAt) throw new ToolError("The project is archived. Restore it before logging work.");
        const taskIds = [...new Set(args.taskIds ?? [])];
        if (taskIds.length) {
          const found = await hub.prisma.task.count({ where: { id: { in: taskIds }, projectId: project.id } });
          if (found !== taskIds.length) throw new ToolError("Some taskIds are not tasks of this project.");
        }
        await hub.activity.record({
          userId: user.id,
          projectId: project.id,
          entityType: "PROJECT",
          entityId: project.id,
          action: "WORK_LOGGED",
          description: args.summary,
          metadata: { taskIds, commit: args.commit ?? null },
        });
        return { logged: true, project: project.projectCode };
      })(),
  );

  server.registerTool(
    "record_deployment",
    {
      title: "Record a deployment",
      description: "Adds a deployment to a project's history.",
      inputSchema: {
        project: projectRef,
        environment: z.enum(EnvironmentKind),
        version: z.string().trim().min(1).max(100),
        result: z.enum(DeploymentResult).default("SUCCESS"),
        buildIdentifier: z.string().trim().max(200).optional().describe("Build number or commit hash"),
        notes: z.string().max(10_000).optional(),
        deployedAt: z.iso.datetime({ offset: true }).optional().describe("ISO date-time; defaults to now"),
      },
      annotations: write,
    },
    (args) =>
      run("record_deployment", async () => {
        refuseSecrets({ version: args.version, buildIdentifier: args.buildIdentifier, notes: args.notes });
        const project = await resolveProject(hub, args.project);
        const { project: _project, ...fields } = args;
        const input = parse(createDeploymentSchema, fields);
        const row = await hub.deployments.createDeployment(project.id, input, user);
        return { id: row.id, project: project.projectCode, environment: row.environment, version: row.version, result: row.result, deployedAt: row.deployedAt };
      })(),
  );

  server.registerTool(
    "create_document",
    {
      title: "Create a document",
      description: "Adds a Markdown document to a project.",
      inputSchema: {
        project: projectRef,
        title: z.string().trim().min(1).max(250),
        category: z.enum(DocumentCategory),
        content: z.string().min(1).max(200_000).describe("Markdown"),
      },
      annotations: write,
    },
    (args) =>
      run("create_document", async () => {
        const project = await resolveProject(hub, args.project);
        const input = parse(createDocumentSchema, { title: args.title, category: args.category, template: "blank", content: args.content, allowPossibleSecrets: false });
        const doc = await hub.documents.create(project.id, input, user);
        return { id: doc.id, title: doc.title, category: doc.category, version: doc.version, project: project.projectCode };
      })(),
  );

  server.registerTool(
    "update_document",
    {
      title: "Update a document",
      description: "Saves a new version of a Markdown document. Pass the version you read with get_document as baseVersion; it fails if someone changed it since.",
      inputSchema: {
        documentId: z.uuid(),
        baseVersion: z.number().int().positive(),
        content: z.string().min(1).max(200_000).optional().describe("The full new Markdown content"),
        title: z.string().trim().min(1).max(250).optional(),
        changeNote: z.string().trim().max(500).optional(),
      },
      annotations: write,
    },
    (args) =>
      run("update_document", async () => {
        const { documentId, ...changes } = args;
        const input = parse(updateDocumentSchema, { ...changes, allowPossibleSecrets: false });
        const doc = await hub.documents.update(documentId, input, user);
        return { id: doc.id, title: doc.title, version: doc.version, project: doc.project.projectCode };
      })(),
  );

  return server;
}

// ── Helpers ───────────────────────────────────────────────────────────────

const loose = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function findProjectForRepo(hub: Pick<HubServices, "prisma">, repositoryUrl?: string, folderName?: string) {
  if (!repositoryUrl && !folderName) throw new ToolError("Give repositoryUrl, folderName or both.");
  const projects = await hub.prisma.project.findMany({
    select: { id: true, projectCode: true, name: true, status: true, repositoryUrl: true, archivedAt: true },
  });
  const wanted = comparableUrl(repositoryUrl);
  const byUrl = wanted ? projects.filter((p) => comparableUrl(p.repositoryUrl) === wanted) : [];
  const folder = folderName ? loose(folderName) : "";
  const byName = byUrl.length || !folder ? [] : projects.filter((p) => loose(p.name) === folder || loose(p.projectCode) === folder);
  const matches = (byUrl.length ? byUrl : byName).map((p) => ({
    projectCode: p.projectCode,
    name: p.name,
    status: p.status,
    repositoryUrl: p.repositoryUrl,
    archived: Boolean(p.archivedAt),
    matchedBy: byUrl.length ? "repositoryUrl" : "folderName",
  }));
  return {
    matches,
    hint: matches.length
      ? undefined
      : "No hub project matches. Ask the user which project this is; they can set its repository URL in the hub so it matches next time.",
  };
}

async function projectOverview(hub: HubServices, ref: string) {
  const { id } = await resolveProject(hub, ref);
  const today = new Date(new Date().toISOString().slice(0, 10));
  const [project, taskCounts, phases, milestones, deployments, domains, activity] = await Promise.all([
    hub.projects.get(id),
    hub.tasks.summary(id),
    hub.prisma.projectPhase.findMany({ where: { projectId: id }, orderBy: { sequence: "asc" }, select: { id: true, name: true, status: true, progress: true, plannedEnd: true } }),
    hub.prisma.milestone.findMany({
      where: { projectId: id, status: { notIn: ["COMPLETED", "CANCELLED"] } },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }],
      select: { id: true, title: true, status: true, dueDate: true, isFinal: true },
    }),
    hub.prisma.deployment.findMany({ where: { projectId: id }, orderBy: { deployedAt: "desc" }, take: 5, select: { environment: true, version: true, result: true, deployedAt: true } }),
    hub.prisma.domain.findMany({ where: { projectId: id }, select: { name: true, expiryDate: true, autoRenew: true, sslExpiry: true } }),
    hub.projects.activityFor(id, 15),
  ]);
  return {
    projectCode: project.projectCode,
    name: project.name,
    description: project.description,
    type: project.projectType,
    status: project.status,
    health: project.health,
    priority: project.priority,
    client: project.clientName,
    owner: project.projectOwner,
    startDate: day(project.startDate),
    targetDate: day(project.targetDate),
    repositoryUrl: project.repositoryUrl,
    productionUrl: project.productionUrl,
    stagingUrl: project.stagingUrl,
    tags: project.tags,
    archived: Boolean(project.archivedAt),
    technologies: project.technologies.map((t) => (t.version ? `${t.technologyName} ${t.version}` : t.technologyName)),
    tasks: taskCounts,
    phases: phases.map((p) => ({ ...p, plannedEnd: day(p.plannedEnd) })),
    openMilestones: milestones.map((m) => ({ ...m, dueDate: day(m.dueDate), overdue: Boolean(m.dueDate && m.dueDate < today) })),
    recentDeployments: deployments,
    domains: domains.map((d) => ({ ...d, expiryDate: day(d.expiryDate), sslExpiry: day(d.sslExpiry) })),
    recentActivity: activity.map((a) => ({ at: a.createdAt, by: a.user?.name ?? null, what: a.description ?? `${a.entityType} ${a.action}` })),
  };
}


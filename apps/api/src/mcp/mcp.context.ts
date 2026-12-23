import { DocumentCategory, EnvironmentKind, MilestoneStatus, PhaseStatus, Priority } from "@prisma/client";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { buildGuideSchema, deploymentGuideSchema, environmentSchema } from "../delivery/delivery.schemas";
import { BUILD_GUIDE_FIELDS, DEPLOYMENT_GUIDE_FIELDS } from "../delivery/delivery.rules";
import { createMilestoneSchema, createPhaseSchema, listMilestonesQuerySchema, listTasksQuerySchema, updateMilestoneSchema, updatePhaseSchema } from "../work/work.schemas";
import type { TokenPrincipal } from "./access-tokens.service";
import { day, given, type HubServices, parse, projectRef, READ, refuseSecrets, resolveProject, type Runner, taskSummary, textFields, ToolError, WRITE } from "./mcp.shared";

/** Documents whose full text get_project_context returns; the rest are listed by title. */
const CONTEXT_CATEGORIES: DocumentCategory[] = [
  "README",
  "BUSINESS_REQUIREMENTS",
  "FUNCTIONAL_REQUIREMENTS",
  "TECHNICAL_ARCHITECTURE",
  "DATABASE_DESIGN",
  "API_DOCUMENTATION",
  "DEVELOPMENT_GUIDE",
  "CODING_STANDARDS",
];
/** Keeps one call's answer within a sensible size for the model's context. */
export const MAX_DOC_CHARS = 15_000;
export const MAX_CONTEXT_DOC_CHARS = 90_000;
const OPEN_STATUSES = ["BACKLOG", "TODO", "IN_PROGRESS", "REVIEW", "BLOCKED"] as const;

const date = z.iso.date().describe("YYYY-MM-DD");
const longText = z.string().max(20_000);
const criteria = z
  .array(z.object({ label: z.string().trim().min(1).max(300), mandatory: z.boolean().default(true), done: z.boolean().default(false) }))
  .max(100);

type Project = Awaited<ReturnType<typeof resolveProject>>;

/** Read tools for a project's whole picture, plus (for write tokens) roadmap, guide and environment tools and the document_project prompt. */
export function registerContextTools(server: McpServer, principal: TokenPrincipal, hub: HubServices, run: Runner) {
  const { user } = principal;

  // ── Read ────────────────────────────────────────────────────────────────

  server.registerTool(
    "get_project_context",
    {
      title: "Get everything about a project",
      description:
        "The full working context of one project in a single call: the project record, requirements and architecture documents (full text), roadmap (phases and milestones), open tasks, build guide, deployment guides, environments, recent deployments, and a list of what is still missing. Call this before starting work on a project.",
      inputSchema: {
        project: projectRef,
        documents: z.enum(["full", "list"]).default("full").describe("full: include the text of requirements, architecture and similar documents; list: titles only"),
      },
      annotations: READ,
    },
    (args) => run("get_project_context", () => projectContext(hub, args.project, args.documents))(),
  );

  server.registerTool(
    "get_roadmap",
    {
      title: "Get a project's roadmap",
      description: "Phases (in order, with progress and dates) and milestones (with acceptance criteria) of a project. Use the ids to link tasks or update them.",
      inputSchema: { project: projectRef },
      annotations: READ,
    },
    (args) => run("get_roadmap", async () => roadmap(hub, await resolveProject(hub, args.project)))(),
  );

  server.registerTool(
    "get_build_and_deploy",
    {
      title: "Get build and deployment guides",
      description: "The build guide, the deployment guide for each environment and the environments (URLs, branches, where variables live) of a project.",
      inputSchema: { project: projectRef },
      annotations: READ,
    },
    (args) => run("get_build_and_deploy", async () => buildAndDeploy(hub, await resolveProject(hub, args.project)))(),
  );

  if (principal.token.scope !== "WRITE") return;

  // ── Roadmap ─────────────────────────────────────────────────────────────

  server.registerTool(
    "apply_standard_phases",
    {
      title: "Add the standard phases",
      description:
        "Adds the seven standard phases (Requirement Analysis, UI/UX Design, Architecture and Setup, Development, Testing and QA, Deployment, Maintenance) to a project that has no phases yet. Then set each phase's status with update_phase.",
      inputSchema: { project: projectRef },
      annotations: WRITE,
    },
    (args) =>
      run("apply_standard_phases", async () => {
        const project = await resolveProject(hub, args.project);
        await hub.phases.applyTemplate(project.id, user);
        return roadmap(hub, project);
      })(),
  );

  const phaseFields = {
    description: z.string().max(5000).optional(),
    status: z.enum(PhaseStatus).optional(),
    progress: z.number().int().min(0).max(100).optional().describe("Manual progress, 0–100. Phases from the standard template calculate progress from their tasks instead."),
    plannedStart: date.nullable().optional(),
    plannedEnd: date.nullable().optional(),
    actualStart: date.nullable().optional(),
    actualEnd: date.nullable().optional(),
    deliverables: z.string().max(5000).optional(),
    acceptanceCriteria: z.string().max(5000).optional(),
    blockers: z.string().max(2000).optional(),
    notes: z.string().max(10_000).optional(),
  };

  server.registerTool(
    "create_phase",
    {
      title: "Add a phase",
      description: "Adds a phase at the end of a project's roadmap.",
      inputSchema: { project: projectRef, name: z.string().trim().min(1).max(150), ...phaseFields },
      annotations: WRITE,
    },
    (args) =>
      run("create_phase", async () => {
        const { project: ref, ...fields } = args;
        refuseSecrets(textFields(fields));
        const project = await resolveProject(hub, ref);
        const phase = await hub.phases.create(project.id, parse(createPhaseSchema, given(fields)), user);
        return phaseSummary(phase);
      })(),
  );

  server.registerTool(
    "update_phase",
    {
      title: "Update a phase",
      description: "Changes a phase's status, progress, dates, deliverables, acceptance criteria, blockers or notes.",
      inputSchema: { phaseId: z.uuid(), name: z.string().trim().min(1).max(150).optional(), ...phaseFields },
      annotations: WRITE,
    },
    (args) =>
      run("update_phase", async () => {
        const { phaseId, ...fields } = args;
        refuseSecrets(textFields(fields));
        const phase = await hub.phases.update(phaseId, parse(updatePhaseSchema, given(fields)), user);
        return phaseSummary(phase);
      })(),
  );

  const milestoneFields = {
    description: z.string().max(5000).optional(),
    dueDate: date.nullable().optional(),
    status: z.enum(MilestoneStatus).optional(),
    priority: z.enum(Priority).optional(),
    acceptanceCriteria: criteria.optional().describe("Checklist; mandatory items must be done before the milestone can be completed"),
    notes: z.string().max(10_000).optional(),
  };

  server.registerTool(
    "create_milestone",
    {
      title: "Add a milestone",
      description: "Adds a milestone (a dated checkpoint with acceptance criteria). A project has at most one final milestone (isFinal), which gets the standard delivery checklist when no criteria are given.",
      inputSchema: { project: projectRef, title: z.string().trim().min(1).max(200), isFinal: z.boolean().optional(), ...milestoneFields },
      annotations: WRITE,
    },
    (args) =>
      run("create_milestone", async () => {
        const { project: ref, ...fields } = args;
        refuseSecrets({ ...textFields(fields), criteria: fields.acceptanceCriteria?.map((item) => item.label).join("\n") });
        const project = await resolveProject(hub, ref);
        const milestone = await hub.milestones.create(project.id, parse(createMilestoneSchema, given(fields)), user);
        return milestoneSummary(milestone);
      })(),
  );

  server.registerTool(
    "update_milestone",
    {
      title: "Update a milestone",
      description: "Changes a milestone's status, due date, criteria (send the whole list) or notes. Completing it needs every mandatory criterion done.",
      inputSchema: { milestoneId: z.uuid(), title: z.string().trim().min(1).max(200).optional(), ...milestoneFields },
      annotations: WRITE,
    },
    (args) =>
      run("update_milestone", async () => {
        const { milestoneId, ...fields } = args;
        refuseSecrets({ ...textFields(fields), criteria: fields.acceptanceCriteria?.map((item) => item.label).join("\n") });
        const milestone = await hub.milestones.update(milestoneId, parse(updateMilestoneSchema, given(fields)), user);
        return milestoneSummary(milestone);
      })(),
  );

  // ── Build and deployment ────────────────────────────────────────────────

  const guideText = (what: string) => longText.optional().describe(what);

  server.registerTool(
    "save_build_guide",
    {
      title: "Save the build guide",
      description:
        "Creates or updates a project's build guide. Only the fields you send change; the others keep their current text. Send an empty string to clear a field. Commands and steps in Markdown. Never include secret values: name the vault item or environment variable instead.",
      inputSchema: {
        project: projectRef,
        runtime: z.string().max(200).optional().describe("e.g. Node.js 22, Java 21, Flutter 3.24"),
        prerequisites: guideText("Tools and accounts needed before building"),
        dependencyInstallation: guideText("How to install dependencies"),
        buildCommands: guideText("Commands to build"),
        buildOutput: guideText("What the build produces and where"),
        configurationRequirements: guideText("Configuration and environment variables needed (names only, never values)"),
        testingCommands: guideText("Commands to run the tests"),
        troubleshooting: guideText("Known build problems and fixes"),
        reviewed: z.boolean().default(true).describe("Mark the guide as reviewed today"),
      },
      annotations: WRITE,
    },
    (args) =>
      run("save_build_guide", async () => {
        const { project: ref, reviewed, ...fields } = args;
        refuseSecrets(textFields(fields));
        const project = await resolveProject(hub, ref);
        const current = await hub.prisma.buildGuide.findUnique({ where: { projectId: project.id } });
        const merged = { ...pick(current, BUILD_GUIDE_FIELDS), ...given(fields), lastReviewedAt: reviewed ? today() : day(current?.lastReviewedAt) };
        await hub.deployments.saveBuildGuide(project.id, parse(buildGuideSchema, merged), user);
        return (await buildAndDeploy(hub, project)).buildGuide;
      })(),
  );

  server.registerTool(
    "save_deployment_guide",
    {
      title: "Save a deployment guide",
      description:
        "Creates or updates the deployment guide for one environment. Only the fields you send change. Always include rollback steps for production. Never include secret values: name the vault item or environment variable instead.",
      inputSchema: {
        project: projectRef,
        environment: z.enum(EnvironmentKind),
        deploymentMethod: z.string().max(200).optional().describe("e.g. Docker Compose on VPS, Vercel, Hostinger shared hosting via Git, Play Console"),
        configurationReferences: guideText("Where configuration lives (vault items, variable names), never values"),
        deploymentSteps: guideText("Step-by-step deployment"),
        verificationSteps: guideText("How to check the deployment worked"),
        rollbackSteps: guideText("How to roll back"),
        monitoringChecks: guideText("What to watch after deploying"),
        reviewed: z.boolean().default(true).describe("Mark the guide as reviewed today"),
      },
      annotations: WRITE,
    },
    (args) =>
      run("save_deployment_guide", async () => {
        const { project: ref, environment, reviewed, ...fields } = args;
        refuseSecrets(textFields(fields));
        const project = await resolveProject(hub, ref);
        const current = await hub.prisma.deploymentGuide.findUnique({ where: { projectId_environment: { projectId: project.id, environment } } });
        const merged = {
          ...pick(current, DEPLOYMENT_GUIDE_FIELDS),
          hostingServiceId: current?.hostingServiceId ?? null,
          ...given(fields),
          lastReviewedAt: reviewed ? today() : day(current?.lastReviewedAt),
        };
        await hub.deployments.saveDeploymentGuide(project.id, environment, parse(deploymentGuideSchema, merged), user);
        return (await buildAndDeploy(hub, project)).deploymentGuides.find((guide) => guide.environment === environment);
      })(),
  );

  server.registerTool(
    "save_environment",
    {
      title: "Save an environment",
      description: "Creates or updates one of a project's environments (local, development, staging, production). Only the fields you send change.",
      inputSchema: {
        project: projectRef,
        kind: z.enum(EnvironmentKind),
        baseUrl: z.string().max(2048).optional().describe("http(s) URL, or empty to clear"),
        branch: z.string().max(100).optional().describe("Git branch deployed here"),
        variablesReference: z.string().max(500).optional().describe("Where this environment's variables live, e.g. a vault item name. Never the values."),
        notes: z.string().max(5000).optional(),
      },
      annotations: WRITE,
    },
    (args) =>
      run("save_environment", async () => {
        const { project: ref, kind, ...fields } = args;
        refuseSecrets(textFields(fields));
        const project = await resolveProject(hub, ref);
        const current = await hub.prisma.projectEnvironment.findUnique({ where: { projectId_kind: { projectId: project.id, kind } } });
        const merged = {
          baseUrl: current?.baseUrl ?? null,
          variablesReference: current?.variablesReference ?? null,
          hostingServiceId: current?.hostingServiceId ?? null,
          branch: current?.branch ?? null,
          notes: current?.notes ?? null,
          ...given(fields),
        };
        await hub.deployments.saveEnvironment(project.id, kind, parse(environmentSchema, merged), user);
        return (await buildAndDeploy(hub, project)).environments.find((env) => env.kind === kind);
      })(),
  );

  // ── Prompt ──────────────────────────────────────────────────────────────

  server.registerPrompt(
    "document_project",
    {
      title: "Document this project in the hub",
      description:
        "Reads the current repository and fills the hub with the project's requirements, architecture, roadmap, tasks, build guide and deployment guides. Shows a plan and waits for your approval before writing.",
      argsSchema: {
        project: z.string().max(60).optional().describe("Project code, e.g. CN-001. Leave empty to detect it from the repository."),
      },
    },
    (args) => ({
      description: "Document the current repository in the Company Project Hub",
      messages: [{ role: "user", content: { type: "text", text: documentProjectPrompt(args.project?.trim() || undefined) } }],
    }),
  );
}

// ── Data ──────────────────────────────────────────────────────────────────

async function projectContext(hub: HubServices, ref: string, documentMode: "full" | "list") {
  const project = await resolveProject(hub, ref);
  const [record, completeness, documents, plan, tasks, delivery, deployments] = await Promise.all([
    hub.projects.get(project.id),
    hub.documents.completeness(project.id),
    hub.prisma.document.findMany({
      where: { projectId: project.id, deletedAt: null },
      orderBy: [{ category: "asc" }, { updatedAt: "desc" }],
      select: { id: true, title: true, category: true, format: true, version: true, content: true, updatedAt: true },
    }),
    roadmap(hub, project),
    hub.tasks.list(parse(listTasksQuerySchema, { projectId: project.id, status: OPEN_STATUSES.join(","), includeArchived: "true", pageSize: 100 })),
    buildAndDeploy(hub, project),
    hub.prisma.deployment.findMany({ where: { projectId: project.id }, orderBy: { deployedAt: "desc" }, take: 5, select: { environment: true, version: true, result: true, deployedAt: true } }),
  ]);

  const covered = coveredByGuides(delivery);
  let budget = MAX_CONTEXT_DOC_CHARS;
  const docs = documents.map(({ content, ...doc }) => {
    const wanted = documentMode === "full" && doc.format === "MARKDOWN" && CONTEXT_CATEGORIES.includes(doc.category) && content;
    if (!wanted || budget <= 0) return { ...doc, content: undefined, contentIncluded: false };
    const limit = Math.min(MAX_DOC_CHARS, budget);
    const text = content.length > limit ? content.slice(0, limit) : content;
    budget -= text.length;
    return { ...doc, content: text, contentIncluded: true, truncated: text.length < content.length ? "Read the rest with get_document." : undefined };
  });

  return {
    project: {
      projectCode: record.projectCode,
      name: record.name,
      type: record.projectType,
      description: record.description,
      businessObjective: record.businessObjective,
      status: record.status,
      health: record.health,
      priority: record.priority,
      client: record.clientName,
      owner: record.projectOwner,
      startDate: day(record.startDate),
      targetDate: day(record.targetDate),
      repositoryUrl: record.repositoryUrl,
      productionUrl: record.productionUrl,
      stagingUrl: record.stagingUrl,
      technologies: record.technologies.map((t) => (t.version ? `${t.technologyName} ${t.version}` : t.technologyName)),
      tags: record.tags,
      archived: Boolean(record.archivedAt),
    },
    documentation: {
      score: completeness.score,
      items: completeness.items.map((item) => ({
        label: item.label,
        status: item.status !== "complete" && covered.has(item.key) ? "covered by the structured guide" : item.status,
        documentId: item.documentId,
      })),
    },
    documents: docs,
    roadmap: plan,
    openTasks: { total: tasks.total, tasks: tasks.items.map(taskSummary) },
    ...delivery,
    recentDeployments: deployments,
    missing: gaps({ record, completeness, plan, taskTotal: tasks.total, delivery }),
  };
}

async function roadmap(hub: HubServices, project: Project) {
  const [phases, milestones] = await Promise.all([
    hub.phases.list(project.id),
    hub.milestones.list(parse(listMilestonesQuerySchema, { projectId: project.id, includeArchived: "true" })),
  ]);
  return { project: project.projectCode, phases: phases.map(phaseSummary), milestones: milestones.map(milestoneSummary) };
}

async function buildAndDeploy(hub: HubServices, project: Project) {
  const [build, guides, environments] = await Promise.all([
    hub.deployments.buildGuide(project.id),
    hub.deployments.deploymentGuides(project.id),
    hub.deployments.environments(project.id),
  ]);
  return {
    buildGuide: build.guide
      ? { ...pick(build.guide, BUILD_GUIDE_FIELDS), lastReviewedAt: day(build.guide.lastReviewedAt), completeness: build.completeness, needsReview: build.needsReview }
      : null,
    deploymentGuides: guides.map((guide) => ({
      environment: guide.environment,
      ...pick(guide, DEPLOYMENT_GUIDE_FIELDS),
      hostingService: guide.service?.name ?? null,
      lastReviewedAt: day(guide.lastReviewedAt),
      completeness: guide.completeness,
      needsReview: guide.needsReview,
      hasRollback: guide.hasRollback,
    })),
    environments: environments.map((env) => ({
      kind: env.kind,
      baseUrl: env.baseUrl,
      branch: env.branch,
      variablesReference: env.variablesReference,
      hostingService: env.service?.name ?? null,
      notes: env.notes,
    })),
  };
}

type Phase = Awaited<ReturnType<HubServices["phases"]["list"]>>[number];
type Milestone = Awaited<ReturnType<HubServices["milestones"]["list"]>>[number];

function phaseSummary(phase: Phase) {
  return {
    id: phase.id,
    sequence: phase.sequence,
    name: phase.name,
    status: phase.status,
    progress: phase.progress,
    progressFromTasks: phase.progressCalculated,
    plannedStart: day(phase.plannedStart),
    plannedEnd: day(phase.plannedEnd),
    actualStart: day(phase.actualStart),
    actualEnd: day(phase.actualEnd),
    deliverables: phase.deliverables,
    acceptanceCriteria: phase.acceptanceCriteria,
    blockers: phase.blockers,
    taskCounts: phase.taskCounts,
    risk: phase.risk,
  };
}

function milestoneSummary(milestone: Milestone) {
  return {
    id: milestone.id,
    title: milestone.title,
    status: milestone.status,
    priority: milestone.priority,
    dueDate: day(milestone.dueDate),
    isFinal: milestone.isFinal,
    acceptanceCriteria: milestone.acceptanceCriteria,
    outstandingCriteria: milestone.outstandingCriteria,
    taskCounts: milestone.taskCounts,
    risk: milestone.risk,
  };
}

type GapInput = {
  record: { description: string | null; businessObjective: string | null; repositoryUrl: string | null; targetDate: Date | null; technologies: unknown[] };
  completeness: { items: { key: string; label: string; status: string }[] };
  plan: { phases: unknown[]; milestones: unknown[] };
  taskTotal: number;
  delivery: Awaited<ReturnType<typeof buildAndDeploy>>;
};

/** What the hub still lacks for this project, in plain words, with the tool that fills each gap. */
export function gaps({ record, completeness, plan, taskTotal, delivery }: GapInput): string[] {
  const out: string[] = [];
  if (!record.description) out.push("Project description (ask the user, or summarise the README)");
  if (!record.businessObjective) out.push("Business objective (ask the user)");
  if (!record.repositoryUrl) out.push("Repository URL (ask the user to set it in the hub so find_project_for_repo matches)");
  if (!record.targetDate) out.push("Target date (ask the user)");
  if (!record.technologies.length) out.push("Technology stack (set it in the hub's project form)");
  const covered = coveredByGuides(delivery);
  for (const item of completeness.items) {
    if (item.status !== "complete" && !covered.has(item.key)) out.push(`Document: ${item.label} (${item.status === "started" ? "started but empty" : "missing"}; create_document or update_document)`);
  }
  if (!plan.phases.length) out.push("Roadmap phases (apply_standard_phases, then update_phase)");
  if (!plan.milestones.length) out.push("Milestones (create_milestone)");
  if (!taskTotal) out.push("Open tasks (create_task)");
  if (!delivery.buildGuide) out.push("Build guide (save_build_guide)");
  else if (delivery.buildGuide.completeness < 100) out.push(`Build guide is ${delivery.buildGuide.completeness}% complete (save_build_guide)`);
  const production = delivery.deploymentGuides.find((guide) => guide.environment === "PRODUCTION");
  if (!production) out.push("Production deployment guide (save_deployment_guide)");
  for (const guide of delivery.deploymentGuides) {
    if (!guide.hasRollback) out.push(`${guide.environment} deployment guide has no rollback steps`);
  }
  if (!delivery.environments.length) out.push("Environments (save_environment)");
  return out;
}

/**
 * Document types that the structured build and deployment guides already cover,
 * so the assistant is not asked to write the same thing twice.
 */
export function coveredByGuides(delivery: Pick<Awaited<ReturnType<typeof buildAndDeploy>>, "buildGuide" | "deploymentGuides" | "environments">): Set<string> {
  const covered = new Set<string>();
  const filled = (value: string | null | undefined) => Boolean(value?.trim());
  if (filled(delivery.buildGuide?.buildCommands)) covered.add("BUILD_GUIDE");
  if (filled(delivery.buildGuide?.testingCommands)) covered.add("TESTING_GUIDE");
  if (delivery.deploymentGuides.some((guide) => filled(guide.deploymentSteps))) covered.add("DEPLOYMENT_GUIDE");
  if (delivery.deploymentGuides.some((guide) => guide.hasRollback)) covered.add("ROLLBACK_GUIDE");
  if (delivery.environments.length && filled(delivery.buildGuide?.configurationRequirements)) covered.add("ENVIRONMENT_SETUP");
  return covered;
}

function pick<K extends string>(row: Partial<Record<K, unknown>> | null | undefined, keys: readonly K[]): Record<K, string | null> {
  return Object.fromEntries(keys.map((key) => [key, row && typeof row[key] === "string" ? (row[key] as string) : null])) as Record<K, string | null>;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function documentProjectPrompt(project?: string): string {
  const which = project
    ? `The hub project is **${project}**.`
    : "First identify the hub project: run `git remote get-url origin` and call `find_project_for_repo` with that URL and the folder name. If nothing matches, ask me which project it is and stop until I answer.";
  return `Document this repository in the Company Project Hub (MCP server tools), so the hub holds an accurate picture of the project: requirements, architecture, roadmap, tasks, build and deployment.

${which}

## Step 1: Read what the hub already has
Call \`get_project_context\` for the project. Note its \`missing\` list, and treat existing documents, phases, milestones, tasks and guides as written by people: extend or correct them, never replace good content wholesale.

## Step 2: Study the repository
Read what explains the project: README and docs folders, package manifests (package.json, pubspec.yaml, build.gradle, requirements.txt, composer.json, etc.), the source layout and main entry points, routing and pages, data models, migrations and schemas, API routes, configuration files, Dockerfiles, CI workflows, deploy scripts, and hosting configs (vercel.json, netlify.toml, capacitor.config, nginx, .htaccess). Use \`git log --oneline -30\` for recent work, and search for TODO and FIXME.

Do NOT open .env files, keystores, credentials, private keys or any file holding secrets. Do not copy secret values anywhere. Name environment variables and vault items instead. The hub refuses text that looks like a secret.

## Step 3: Propose a plan and wait
Before writing anything, show me a short plan:
- each document you will create or update (title, category, one-line outline),
- phases and their statuses, milestones with dates if the repo or I can justify them,
- the tasks you will add (aim for the 10–25 most useful; no duplicates of existing tasks),
- build guide, deployment guide per environment, and environments,
- questions about things the code cannot tell you (business objective, client, target dates, who uses it).
Then STOP and wait for my approval or changes.

## Step 4: Write to the hub (after I approve)
- Documents: \`create_document\` (or \`update_document\` with baseVersion from \`get_document\`). Write real content from the code, not template placeholders. Cover as applicable: Business Requirements (problem, users, goals, scope), Functional Requirements (features as user-facing behaviour, grouped by area), Technical Architecture (components, data flow, integrations, hosting), Database Design (entities and relations), API Documentation (endpoints), Development Guide (local setup, conventions). Start each new document with the line: \`> Drafted from the repository by an AI assistant on <today's date>. Review before relying on it.\`
- Roadmap: if the project has no phases, \`apply_standard_phases\`, then \`update_phase\` each one with a status that matches the evidence (e.g. Development IN_PROGRESS if the app is partly built, Deployment COMPLETED if it is live). Add milestones with \`create_milestone\` only where meaningful.
- Tasks: \`create_task\` with a clear title, a description of what done means, a priority, and phaseId or milestoneId where they fit. Use the ids from \`get_roadmap\`.
- Build and deployment: use the structured tools rather than documents. Call \`save_build_guide\` for the runtime, prerequisites, installation, build, tests, output and configuration names. Call \`save_deployment_guide\` once for each real environment, covering method, steps, verification, rollback and monitoring. Call \`save_environment\` for the URL, the branch and where the variables live. These cover the build, testing, deployment, rollback and environment-setup documents, so do not write those as separate documents.

## Step 5: Finish
Call \`get_project_context\` again and check the \`missing\` list. Then call \`log_work\` with a summary of what you documented. Finally, tell me what you created, what still needs a human (the open questions), and anything in the code that looked risky or unfinished.`;
}

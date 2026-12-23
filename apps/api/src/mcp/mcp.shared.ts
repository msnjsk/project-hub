import { HttpException, type Logger } from "@nestjs/common";
import type { Priority, TaskStatus } from "@prisma/client";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import type { ActivityService } from "../activity/activity.service";
import type { BackupsService } from "../backups/backups.module";
import type { DeploymentService } from "../delivery/deployment.service";
import type { DocumentsService } from "../documents/documents.service";
import { scanForSecrets } from "../documents/secret-scan";
import type { SubscriptionsService } from "../finance/subscriptions.service";
import type { RenewalsService } from "../infrastructure/renewals.service";
import type { PrismaService } from "../prisma/prisma.service";
import type { ProjectsService } from "../projects/projects.service";
import type { MilestonesService } from "../work/milestones.service";
import type { PhasesService } from "../work/phases.service";
import type { TasksService } from "../work/tasks.service";

/** The hub services the MCP tools call. Tools go through them, never around them. */
export type HubServices = {
  prisma: PrismaService;
  activity: ActivityService;
  projects: ProjectsService;
  tasks: TasksService;
  phases: PhasesService;
  milestones: MilestonesService;
  deployments: DeploymentService;
  documents: DocumentsService;
  renewals: RenewalsService;
  subscriptions: SubscriptionsService;
  backups: BackupsService;
};

/** A refusal the model should read and can act on. */
export class ToolError extends Error {}

export const projectRef = z.string().trim().min(1).max(60).describe("Project code (e.g. CN-001) or project id");
export const READ = { readOnlyHint: true, openWorldHint: false } as const;
export const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

/** Wraps a handler: its result becomes JSON text, and any failure becomes a readable tool error. */
export function toolRunner(logger: Logger) {
  return (name: string, handler: () => Promise<unknown>) => async (): Promise<CallToolResult> => {
    try {
      const data = await handler();
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: messageOf(error, name, logger) }] };
    }
  };
}
export type Runner = ReturnType<typeof toolRunner>;

export async function resolveProject(hub: Pick<HubServices, "prisma">, ref: string) {
  const select = { id: true, projectCode: true, name: true, projectType: true, archivedAt: true } as const;
  const isId = z.uuid().safeParse(ref).success;
  const project = isId
    ? await hub.prisma.project.findUnique({ where: { id: ref }, select })
    : await hub.prisma.project.findFirst({ where: { projectCode: { equals: ref, mode: "insensitive" } }, select });
  if (!project) throw new ToolError(`No project "${ref}". Use list_projects or find_project_for_repo to find its code.`);
  return project;
}

export function day(value: Date | null | undefined) {
  return value ? value.toISOString().slice(0, 10) : null;
}

/** Validates with the same schema the REST API uses, so both paths accept exactly the same input. */
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ToolError(result.error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join("; "));
  return result.data;
}

/** Drops keys the caller left out, so "not given" never reaches a schema as "clear it". */
export function given<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

/** Refuses free text that looks like a credential. Names the field and kind, never the value. */
export function refuseSecrets(fields: Record<string, string | null | undefined>) {
  const found = Object.entries(fields).flatMap(([field, text]) => (text ? scanForSecrets(text).map((hit) => `${field} (${hit.kind}, line ${hit.line})`) : []));
  if (found.length) {
    throw new ToolError(`Refused: this looks like it contains a secret in ${found.join(", ")}. Remove it; the hub stores credentials only as vault references.`);
  }
}

/** Every string value of an object, keyed by field, for refuseSecrets. */
export function textFields(value: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

export type TaskLike = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: Priority;
  dueDate: Date | null;
  overdue: boolean;
  phase: { name: string } | null;
  milestone: { title: string } | null;
  tags: string[];
  blockedBy: string[];
  estimatedHours: number | null;
  actualHours: number | null;
};

export function taskSummary(task: TaskLike) {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: day(task.dueDate),
    overdue: task.overdue,
    phase: task.phase?.name ?? null,
    milestone: task.milestone?.title ?? null,
    tags: task.tags,
    blockedBy: task.blockedBy,
    estimatedHours: task.estimatedHours,
    actualHours: task.actualHours,
  };
}

function messageOf(error: unknown, tool: string, logger: Logger): string {
  if (error instanceof ToolError) return error.message;
  if (error instanceof HttpException) {
    const body = error.getResponse();
    const message = typeof body === "object" && body && "message" in body ? (body as { message: unknown }).message : body;
    if (Array.isArray(message)) return message.join("; ");
    if (typeof message === "string") return message;
    return error.message;
  }
  logger.warn(`Tool ${tool} failed: ${(error as Error).message}`);
  return "The hub could not complete this request. Try again, or check the API log.";
}

import { MilestoneStatus, PhaseStatus, Priority, TaskStatus } from "@prisma/client";
import { z } from "zod";

import { csvEnum, optionalDate, optionalText, tagsSchema } from "../projects/projects.schemas";

const name = (max: number) => z.string().trim().min(1, "is required").max(max);
const hours = z
  .union([z.number(), z.string().trim()])
  .nullish()
  .transform((value) => (value === "" || value === null || value === undefined ? null : Number(value)))
  .refine((value) => value === null || (Number.isFinite(value) && value >= 0 && value <= 99_999), "must be between 0 and 99,999 hours");

/** True unless both dates are set and the second is before the first. */
const ordered = (a: string, b: string) => (value: Record<string, unknown>) =>
  !(value[a] instanceof Date && value[b] instanceof Date) || (value[b] as Date) >= (value[a] as Date);

// ── Phases ────────────────────────────────────────────────────────────────

const phaseFields = {
  name: name(150),
  description: optionalText(5000),
  status: z.enum(PhaseStatus).default("PENDING"),
  progress: z.coerce.number().int().min(0).max(100).default(0),
  progressCalculated: z.boolean().default(false),
  plannedStart: optionalDate,
  plannedEnd: optionalDate,
  actualStart: optionalDate,
  actualEnd: optionalDate,
  deliverables: optionalText(5000),
  acceptanceCriteria: optionalText(5000),
  dependencies: optionalText(2000),
  blockers: optionalText(2000),
  notes: optionalText(10_000),
};

export const createPhaseSchema = z
  .object(phaseFields)
  .refine(ordered("plannedStart", "plannedEnd"), { message: "planned finish cannot be before the planned start", path: ["plannedEnd"] })
  .refine(ordered("actualStart", "actualEnd"), { message: "actual finish cannot be before the actual start", path: ["actualEnd"] });
export type CreatePhaseInput = z.infer<typeof createPhaseSchema>;

export const updatePhaseSchema = z
  .object({
    name: phaseFields.name.optional(),
    description: phaseFields.description.optional(),
    status: z.enum(PhaseStatus).optional(),
    progress: z.coerce.number().int().min(0).max(100).optional(),
    progressCalculated: z.boolean().optional(),
    plannedStart: phaseFields.plannedStart.optional(),
    plannedEnd: phaseFields.plannedEnd.optional(),
    actualStart: phaseFields.actualStart.optional(),
    actualEnd: phaseFields.actualEnd.optional(),
    deliverables: phaseFields.deliverables.optional(),
    acceptanceCriteria: phaseFields.acceptanceCriteria.optional(),
    dependencies: phaseFields.dependencies.optional(),
    blockers: phaseFields.blockers.optional(),
    notes: phaseFields.notes.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Nothing to update.");
export type UpdatePhaseInput = z.infer<typeof updatePhaseSchema>;

export const reorderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100) });

// ── Milestones ────────────────────────────────────────────────────────────

export const criterionSchema = z.object({
  label: z.string().trim().min(1).max(300),
  mandatory: z.boolean().default(true),
  done: z.boolean().default(false),
});

const milestoneFields = {
  title: name(200),
  description: optionalText(5000),
  dueDate: optionalDate,
  status: z.enum(MilestoneStatus).default("PENDING"),
  priority: z.enum(Priority).default("MEDIUM"),
  isFinal: z.boolean().default(false),
  acceptanceCriteria: z.array(criterionSchema).max(100).optional(),
  notes: optionalText(10_000),
};

export const createMilestoneSchema = z.object({
  ...milestoneFields,
  /** Completing with open mandatory criteria needs a reason (owner only). */
  overrideReason: optionalText(1000),
});
export type CreateMilestoneInput = z.infer<typeof createMilestoneSchema>;

export const updateMilestoneSchema = z
  .object({
    title: milestoneFields.title.optional(),
    description: milestoneFields.description.optional(),
    dueDate: milestoneFields.dueDate.optional(),
    status: z.enum(MilestoneStatus).optional(),
    priority: z.enum(Priority).optional(),
    isFinal: z.boolean().optional(),
    acceptanceCriteria: z.array(criterionSchema).max(100).optional(),
    notes: milestoneFields.notes.optional(),
    overrideReason: optionalText(1000),
  })
  .refine((value) => Object.keys(value).some((key) => key !== "overrideReason"), "Nothing to update.");
export type UpdateMilestoneInput = z.infer<typeof updateMilestoneSchema>;

// ── Tasks ─────────────────────────────────────────────────────────────────

const taskFields = {
  phaseId: z.uuid().nullish().transform((value) => value ?? null),
  milestoneId: z.uuid().nullish().transform((value) => value ?? null),
  title: name(250),
  description: optionalText(10_000),
  status: z.enum(TaskStatus).default("TODO"),
  priority: z.enum(Priority).default("MEDIUM"),
  plannedStart: optionalDate,
  dueDate: optionalDate,
  estimatedHours: hours,
  actualHours: hours,
  tags: tagsSchema,
  notes: optionalText(10_000),
  completionNotes: optionalText(5000),
};

export const createTaskSchema = z
  .object({ projectId: z.uuid(), ...taskFields, dependsOn: z.array(z.uuid()).max(50).default([]) })
  .refine(ordered("plannedStart", "dueDate"), { message: "due date cannot be before the planned start", path: ["dueDate"] });
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z
  .object({
    phaseId: taskFields.phaseId.optional(),
    milestoneId: taskFields.milestoneId.optional(),
    title: taskFields.title.optional(),
    description: taskFields.description.optional(),
    status: z.enum(TaskStatus).optional(),
    priority: z.enum(Priority).optional(),
    plannedStart: taskFields.plannedStart.optional(),
    dueDate: taskFields.dueDate.optional(),
    estimatedHours: taskFields.estimatedHours.optional(),
    actualHours: taskFields.actualHours.optional(),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20).transform((tags) => [...new Set(tags)]).optional(),
    notes: taskFields.notes.optional(),
    completionNotes: taskFields.completionNotes.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "Nothing to update.");
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const dependenciesSchema = z.object({ dependsOn: z.array(z.uuid()).max(50) });

export const listTasksQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  projectId: z.uuid().optional(),
  phaseId: z.uuid().optional(),
  milestoneId: z.uuid().optional(),
  status: csvEnum(TaskStatus),
  priority: csvEnum(Priority),
  /** overdue: open and past due; upcoming: open and due in the next 14 days; completed: done. */
  due: z.enum(["overdue", "upcoming", "completed", "open"]).optional(),
  /** Inclusive due-date window, for the calendar. */
  from: optionalDate,
  to: optionalDate,
  includeArchived: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  sort: z.enum(["due", "priority", "updated", "created", "title"]).default("due"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(100),
});
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const listMilestonesQuerySchema = z.object({
  projectId: z.uuid().optional(),
  status: csvEnum(MilestoneStatus),
  finalOnly: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  from: optionalDate,
  to: optionalDate,
  includeArchived: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
});
export type ListMilestonesQuery = z.infer<typeof listMilestonesQuerySchema>;

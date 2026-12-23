import { randomUUID } from "node:crypto";

import { DocumentCategory, MilestoneStatus, PhaseStatus, Priority, ProjectHealth, ProjectStatus, ProjectType, TaskStatus } from "@prisma/client";
import { z } from "zod";

import { scanForSecrets } from "../documents/secret-scan";
import { optionalText, optionalUrl, projectCodeSchema, tagsSchema } from "../projects/projects.schemas";

/**
 * Reads a file made by "Export project (JSON)" (format company-project-hub/project@1)
 * so it can be brought back in, on this hub or another one. Unknown fields are
 * ignored and every id in the file is replaced: nothing from the file can point
 * at, or overwrite, a row that already exists.
 */
export const PROJECT_FILE_FORMAT = "company-project-hub/project@1";

const id = z.string().trim().min(1).max(100);
const refId = id.nullish().transform((value) => value ?? null);
const text = (max: number) => optionalText(max);
const when = z
  .string()
  .trim()
  .max(40)
  .nullish()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || !Number.isNaN(Date.parse(value)), "must be a date")
  .transform((value) => (value ? new Date(value) : null));
const hours = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((value) => (value === null || value === undefined || value === "" ? null : Number(value)))
  .refine((value) => value === null || (Number.isFinite(value) && value >= 0 && value < 1_000_000), "must be a number of hours");
const priority = z.enum(Priority).catch("MEDIUM");

const technology = z.object({
  category: z.string().trim().min(1).max(50),
  technologyName: z.string().trim().min(1).max(100),
  version: text(50),
});

const phase = z.object({
  id,
  name: z.string().trim().min(1).max(150),
  description: text(20000),
  sequence: z.number().int().min(0).max(10_000).catch(0),
  status: z.enum(PhaseStatus).catch("PENDING"),
  progress: z.number().int().min(0).max(100).catch(0),
  progressCalculated: z.boolean().catch(false),
  plannedStart: when,
  plannedEnd: when,
  actualStart: when,
  actualEnd: when,
  deliverables: text(20000),
  acceptanceCriteria: text(20000),
  dependencies: text(20000),
  blockers: text(20000),
  notes: text(20000),
});

const criterion = z.object({
  label: z.string().trim().min(1).max(300),
  mandatory: z.boolean().default(true),
  done: z.boolean().default(false),
});

const milestone = z.object({
  id,
  title: z.string().trim().min(1).max(200),
  description: text(20000),
  dueDate: when,
  completedAt: when,
  status: z.enum(MilestoneStatus).catch("PENDING"),
  priority,
  isFinal: z.boolean().catch(false),
  acceptanceCriteria: z.array(criterion).max(100).catch([]),
  overrideReason: text(2000),
  notes: text(20000),
});

const task = z.object({
  id,
  phaseId: refId,
  milestoneId: refId,
  title: z.string().trim().min(1).max(250),
  description: text(20000),
  status: z.enum(TaskStatus).catch("TODO"),
  priority,
  plannedStart: when,
  dueDate: when,
  completedAt: when,
  estimatedHours: hours,
  actualHours: hours,
  tags: tagsSchema.catch([]),
  notes: text(20000),
  completionNotes: text(20000),
});

const document = z.object({
  title: z.string().trim().min(1).max(250),
  category: z.enum(DocumentCategory).catch("OTHER"),
  format: z.enum(["MARKDOWN", "PDF"]).catch("MARKDOWN"),
  content: z.string().max(1_000_000).nullish().transform((value) => value ?? null),
  isPublished: z.boolean().catch(false),
});

export const projectFileSchema = z.object({
  format: z.literal(PROJECT_FILE_FORMAT, { error: "is not a Company Project Hub project export" }),
  exportedAt: z.string().max(40).nullish(),
  project: z.object({
    projectCode: projectCodeSchema,
    name: z.string().trim().min(1).max(200),
    description: text(5000),
    businessObjective: text(5000),
    projectType: z.enum(ProjectType).catch("OTHER"),
    clientName: text(200),
    status: z.enum(ProjectStatus).catch("DRAFT"),
    statusBeforeArchive: z.enum(ProjectStatus).nullish().catch(null),
    health: z.enum(ProjectHealth).catch("GREEN"),
    priority,
    startDate: when,
    targetDate: when,
    completedAt: when,
    repositoryUrl: optionalUrl.catch(null),
    productionUrl: optionalUrl.catch(null),
    stagingUrl: optionalUrl.catch(null),
    projectOwner: text(150),
    notes: text(20000),
    tags: tagsSchema.catch([]),
    technologies: z.array(technology).max(50).default([]),
    phases: z.array(phase).max(200).default([]),
    milestones: z.array(milestone).max(500).default([]),
    tasks: z.array(task).max(5000).default([]),
    documents: z.array(document).max(300).default([]),
  }),
});
export type ProjectFile = z.infer<typeof projectFileSchema>;

export const projectFilePreviewSchema = z.object({ file: z.unknown() });

export const projectFileImportSchema = z.object({
  file: z.unknown(),
  projectCode: projectCodeSchema,
  name: z.string().trim().min(1).max(200),
});
export type ProjectFileImportInput = z.infer<typeof projectFileImportSchema>;

export type ProjectFileSummary = {
  projectCode: string;
  name: string;
  projectType: ProjectType;
  status: ProjectStatus;
  exportedAt: string | null;
  counts: { technologies: number; phases: number; milestones: number; tasks: number; documents: number };
  warnings: string[];
};

/** Turns schema errors into one readable line, such as "project.tasks.3.title: is required". */
export function describeFileError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "The file is not a valid project export.";
  const where = issue.path.join(".");
  return where ? `${where}: ${issue.message}` : issue.message;
}

/** The status the imported project starts in: an archived project comes back active. */
export function importedStatus(project: ProjectFile["project"]): Exclude<ProjectStatus, "ARCHIVED"> {
  if (project.status !== "ARCHIVED") return project.status;
  const before = project.statusBeforeArchive;
  return before && before !== "ARCHIVED" ? before : "DRAFT";
}

/** Technologies with duplicates (same category and name, any case) removed. */
function uniqueTechnologies(items: ProjectFile["project"]["technologies"]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.category.toLowerCase()}::${item.technologyName.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export type ProjectFilePlan = {
  technologies: ReturnType<typeof uniqueTechnologies>;
  phases: (Omit<ProjectFile["project"]["phases"][number], "id"> & { id: string })[];
  milestones: (Omit<ProjectFile["project"]["milestones"][number], "id"> & { id: string })[];
  tasks: (Omit<ProjectFile["project"]["tasks"][number], "id"> & { id: string })[];
  documents: { title: string; category: DocumentCategory; content: string; isPublished: boolean }[];
  warnings: string[];
};

/**
 * Works out what will be created: fresh ids for phases, milestones and tasks
 * (with task links re-pointed), the Markdown documents that are safe to bring
 * in, and a warning for everything left out.
 */
export function planProjectFile(project: ProjectFile["project"], newId: () => string = randomUUID): ProjectFilePlan {
  const warnings: string[] = [];
  const phaseIds = new Map<string, string>();
  const milestoneIds = new Map<string, string>();

  const phases = project.phases.map((item) => {
    const fresh = newId();
    phaseIds.set(item.id, fresh);
    return { ...item, id: fresh };
  });
  const milestones = project.milestones.map((item) => {
    const fresh = newId();
    milestoneIds.set(item.id, fresh);
    return { ...item, id: fresh };
  });
  let unlinked = 0;
  const tasks = project.tasks.map((item) => {
    const phaseId = item.phaseId ? (phaseIds.get(item.phaseId) ?? null) : null;
    const milestoneId = item.milestoneId ? (milestoneIds.get(item.milestoneId) ?? null) : null;
    if ((item.phaseId && !phaseId) || (item.milestoneId && !milestoneId)) unlinked += 1;
    return { ...item, id: newId(), phaseId, milestoneId };
  });
  if (unlinked) warnings.push(`${unlinked} task${unlinked === 1 ? "" : "s"} pointed at a phase or milestone that is not in the file and ${unlinked === 1 ? "was" : "were"} imported without that link.`);

  const documents: ProjectFilePlan["documents"] = [];
  let pdfs = 0;
  for (const doc of project.documents) {
    if (doc.format === "PDF" || doc.content === null) {
      pdfs += 1;
      continue;
    }
    const findings = scanForSecrets(doc.content);
    if (findings.length) {
      const kinds = [...new Set(findings.map((finding) => finding.kind))].join(", ");
      warnings.push(`"${doc.title}" not imported: it may contain secrets (${kinds}). Move them to the password vault, then add the document again.`);
      continue;
    }
    documents.push({ title: doc.title, category: doc.category, content: doc.content, isPublished: doc.isPublished });
  }
  if (pdfs) warnings.push(`${pdfs} PDF document${pdfs === 1 ? " is" : "s are"} not in the export file (only Markdown is). Upload ${pdfs === 1 ? "it" : "them"} again from the Documents tab.`);

  if (project.status === "ARCHIVED") warnings.push(`The project was archived; it is imported as ${importedStatus(project).replace(/_/g, " ").toLowerCase()}.`);

  const technologies = uniqueTechnologies(project.technologies);
  return { technologies, phases, milestones, tasks, documents, warnings };
}

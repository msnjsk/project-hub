import { Priority, ProjectHealth, ProjectStatus, ProjectType } from "@prisma/client";
import { z } from "zod";

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

export const optionalUrl = z
  .string()
  .trim()
  .max(2048)
  .nullish()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || /^https?:\/\/\S+$/i.test(value), "must be an http(s) URL");

/** A calendar date as YYYY-MM-DD, stored as a DATE column. */
export const optionalDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "must be a date (YYYY-MM-DD)")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    // Round-trip so impossible days such as 2026-02-31 are rejected rather than rolled over.
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "must be a real date")
  .nullish()
  .transform((value) => (value ? new Date(`${value}T00:00:00Z`) : null));

/** Human-readable unique code, e.g. "CPH-001". Stored upper-case. */
export const projectCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9-]{1,29}$/, "use 2–30 letters, digits or hyphens, starting with a letter or digit");

export const tagsSchema = z
  .array(z.string().trim().toLowerCase().min(1).max(40))
  .max(20)
  .default([])
  .transform((tags) => [...new Set(tags)]);

export const technologySchema = z.object({
  category: z.string().trim().min(1).max(50),
  technologyName: z.string().trim().min(1).max(100),
  version: optionalText(50),
});

export const technologiesSchema = z
  .array(technologySchema)
  .max(50)
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      const key = `${item.category.toLowerCase()}::${item.technologyName.toLowerCase()}`;
      if (seen.has(key)) {
        ctx.addIssue({ code: "custom", path: [index, "technologyName"], message: "is listed twice in this category" });
      }
      seen.add(key);
    });
  });

/** Statuses a user may set directly. Archiving has its own endpoint so it can be restored. */
const editableStatus = z.enum(ProjectStatus).refine((status) => status !== "ARCHIVED", {
  message: "use the archive action to archive a project",
});

const projectFields = {
  projectCode: projectCodeSchema,
  name: z.string().trim().min(1).max(200),
  description: optionalText(5000),
  businessObjective: optionalText(5000),
  projectType: z.enum(ProjectType),
  clientName: optionalText(200),
  status: editableStatus.default("DRAFT"),
  health: z.enum(ProjectHealth).default("GREEN"),
  priority: z.enum(Priority).default("MEDIUM"),
  startDate: optionalDate,
  targetDate: optionalDate,
  repositoryUrl: optionalUrl,
  productionUrl: optionalUrl,
  stagingUrl: optionalUrl,
  projectOwner: optionalText(150),
  notes: optionalText(20000),
  tags: tagsSchema,
};

const datesInOrder = (value: { startDate?: Date | null; targetDate?: Date | null }) =>
  !value.startDate || !value.targetDate || value.targetDate >= value.startDate;
const datesMessage = { message: "target date cannot be before the start date", path: ["targetDate"] };

export const createProjectSchema = z
  .object({ ...projectFields, technologies: technologiesSchema.default([]) })
  .refine(datesInOrder, datesMessage);
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    projectCode: projectFields.projectCode.optional(),
    name: projectFields.name.optional(),
    description: projectFields.description.optional(),
    businessObjective: projectFields.businessObjective.optional(),
    projectType: projectFields.projectType.optional(),
    clientName: projectFields.clientName.optional(),
    status: editableStatus.optional(),
    health: z.enum(ProjectHealth).optional(),
    priority: z.enum(Priority).optional(),
    startDate: projectFields.startDate.optional(),
    targetDate: projectFields.targetDate.optional(),
    repositoryUrl: projectFields.repositoryUrl.optional(),
    productionUrl: projectFields.productionUrl.optional(),
    stagingUrl: projectFields.stagingUrl.optional(),
    projectOwner: projectFields.projectOwner.optional(),
    notes: projectFields.notes.optional(),
    tags: z
      .array(z.string().trim().toLowerCase().min(1).max(40))
      .max(20)
      .transform((tags) => [...new Set(tags)])
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "nothing to update" });
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const archiveScopes = ["active", "archived", "all"] as const;
export const projectSorts = ["updated", "name", "code", "target", "created"] as const;

export const csvEnum = <T extends Record<string, string>>(values: T) =>
  z
    .string()
    .optional()
    .transform((value) => (value ? value.split(",").map((part) => part.trim()).filter(Boolean) : []))
    .pipe(z.array(z.enum(values)));

export const listProjectsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  status: csvEnum(ProjectStatus),
  health: csvEnum(ProjectHealth),
  type: csvEnum(ProjectType),
  priority: csvEnum(Priority),
  archived: z.enum(archiveScopes).default("active"),
  sort: z.enum(projectSorts).default("updated"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListProjectsQuery = z.infer<typeof listProjectsQuerySchema>;

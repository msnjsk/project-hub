import { ProjectStatus, ProjectType } from "@prisma/client";
import { z } from "zod";

import { optionalText, optionalUrl, projectCodeSchema, tagsSchema, technologiesSchema } from "../projects/projects.schemas";
import { MAX_METADATA_FILE, MAX_README, METADATA_FILES, README_NAMES } from "./import.rules";

const key = z.string().trim().min(1).max(200);
const NESTED_METADATA = /^(?:app|android|android\/app)\/build\.gradle(?:\.kts)?$/;
const metadataPath = z
  .string()
  .refine((path) => (METADATA_FILES as readonly string[]).includes(path) || NESTED_METADATA.test(path), "is not a metadata file the import reads");

const readme = z
  .object({
    name: z.string().trim().refine((name) => README_NAMES.test(name), "must be a README (.md, .markdown or .txt)"),
    content: z.string().max(MAX_README + 1),
  })
  .nullish()
  .transform((value) => value ?? null);

export const githubReposQuerySchema = z.object({ source: z.string().trim().min(1, "is required").max(300) });
export type GithubReposQuery = z.infer<typeof githubReposQuerySchema>;

export const githubAnalyseSchema = z.object({
  repos: z
    .array(z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/, "must be owner/repository").refine((name) => !name.split("/")[1]!.startsWith(".."), "must be owner/repository")).min(1, "choose at least one repository").max(30, "analyse at most 30 repositories at a time"),
});
export type GithubAnalyseInput = z.infer<typeof githubAnalyseSchema>;

export const localAnalyseSchema = z.object({
  folders: z
    .array(
      z.object({
        key,
        name: z.string().trim().min(1).max(200),
        files: z.record(metadataPath, z.string().max(MAX_METADATA_FILE)).default({}),
        rootEntries: z.array(z.string().max(255)).max(1000).default([]),
        readme,
        /** Only the remote URL from .git/config; the scanner never sends the file. */
        remoteUrl: z.string().trim().max(2048).nullish().transform((value) => value || null),
      }),
    )
    .min(1, "choose at least one folder")
    .max(50, "analyse at most 50 folders at a time"),
});
export type LocalAnalyseInput = z.infer<typeof localAnalyseSchema>;

export const importSources = ["local", "github"] as const;

const importItem = z.object({
  key,
  projectCode: projectCodeSchema,
  name: z.string().trim().min(1).max(200),
  description: optionalText(5000),
  projectType: z.enum(ProjectType),
  status: z
    .enum(ProjectStatus)
    .refine((status) => status !== "ARCHIVED", "imported projects cannot start archived")
    .default("DRAFT"),
  repositoryUrl: optionalUrl,
  productionUrl: optionalUrl,
  tags: tagsSchema,
  technologies: technologiesSchema.default([]),
  readme,
  /** Where the project came from, for the notes ("folder name" or "owner/repo"). */
  origin: optionalText(300),
});
export type ImportItem = z.infer<typeof importItem>;

export const importProjectsSchema = z.object({
  source: z.enum(importSources),
  items: z
    .array(importItem)
    .min(1, "choose at least one project")
    .max(50, "import at most 50 projects at a time")
    .superRefine((items, ctx) => {
      const seen = new Map<string, number>();
      items.forEach((item, index) => {
        const first = seen.get(item.projectCode);
        if (first !== undefined) ctx.addIssue({ code: "custom", path: [index, "projectCode"], message: `is also used by "${items[first]!.name}"` });
        else seen.set(item.projectCode, index);
      });
    }),
});
export type ImportProjectsInput = z.infer<typeof importProjectsSchema>;

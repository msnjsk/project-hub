import { DocumentCategory, DocumentFormat } from "@prisma/client";
import { z } from "zod";

import { MAX_MARKDOWN_LENGTH } from "./documents.constants";

const title = z.string().trim().min(1, "is required").max(250);
const content = z.string().max(MAX_MARKDOWN_LENGTH, "is too long (1,000,000 characters at most)");
const changeNote = z
  .string()
  .trim()
  .max(500)
  .nullish()
  .transform((value) => (value ? value : null));

export const createDocumentSchema = z.object({
  title,
  category: z.enum(DocumentCategory),
  /** "blank" starts empty; "standard" uses the category's headings (or the generated README). */
  template: z.enum(["standard", "blank"]).default("standard"),
  content: content.optional(),
  allowPossibleSecrets: z.boolean().default(false),
});
export type CreateDocumentInput = z.infer<typeof createDocumentSchema>;

export const updateDocumentSchema = z
  .object({
    /** The version the editor started from. A different live version is a conflict. */
    baseVersion: z.number().int().positive(),
    title: title.optional(),
    category: z.enum(DocumentCategory).optional(),
    content: content.optional(),
    isPublished: z.boolean().optional(),
    changeNote,
    allowPossibleSecrets: z.boolean().default(false),
  })
  .refine(
    (input) => input.title !== undefined || input.category !== undefined || input.content !== undefined || input.isPublished !== undefined,
    "Nothing to update.",
  );
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;

export const restoreVersionSchema = z.object({ changeNote });

export const generateReadmeSchema = z.object({
  /** When a README exists, replace its content with a freshly generated one (as a new version). */
  replace: z.boolean().default(false),
});

const csv = <T extends string>(values: z.ZodType<T, string>) =>
  z
    .string()
    .optional()
    .transform((value) => (value ? value.split(",").map((item) => item.trim()).filter(Boolean) : []))
    .pipe(z.array(values));

export const listDocumentsQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  projectId: z.uuid().optional(),
  category: csv(z.enum(DocumentCategory)),
  format: csv(z.enum(DocumentFormat)),
  deleted: z.enum(["active", "deleted"]).default("active"),
  /** Include documents of archived projects. */
  includeArchived: z.enum(["true", "false"]).default("true").transform((value) => value === "true"),
  sort: z.enum(["updated", "title", "project", "category"]).default("updated"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;

export const fileQuerySchema = z.object({
  disposition: z.enum(["inline", "attachment"]).default("inline"),
});

export const uploadBodySchema = z.object({
  title: z.string().trim().max(250).optional(),
  category: z.enum(DocumentCategory).default("OTHER"),
  allowPossibleSecrets: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});
export type UploadBody = z.infer<typeof uploadBodySchema>;

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { Prisma, type DocumentCategory } from "@prisma/client";
import JSZip from "jszip";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { documentationCompleteness, readmeCoverage } from "./completeness";
import { decodeUploadName, exportLayout, inspectUpload, safeFileName, snippetAround, titleFromFileName, UploadRejected } from "./document-files";
import { CATEGORY_INFO } from "./documents.constants";
import type { CreateDocumentInput, ListDocumentsQuery, UpdateDocumentInput, UploadBody } from "./documents.schemas";
import { scanForSecrets } from "./secret-scan";
import { StorageService } from "./storage.service";
import { categoryTemplate, readmeTemplate } from "./templates";

const PROJECT_REF = { select: { id: true, name: true, projectCode: true, projectType: true, archivedAt: true } } as const;
const USER_REF = { select: { id: true, name: true } } as const;

/** Everything about a document except its body, for lists. */
const LIST_SELECT = {
  id: true,
  projectId: true,
  title: true,
  category: true,
  format: true,
  version: true,
  isPublished: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  project: PROJECT_REF,
  updatedBy: USER_REF,
  attachment: { select: { fileName: true, sizeBytes: true } },
} satisfies Prisma.DocumentSelect;

const ORDER_BY: Record<ListDocumentsQuery["sort"], Prisma.DocumentOrderByWithRelationInput[]> = {
  updated: [{ updatedAt: "desc" }],
  title: [{ title: "asc" }],
  project: [{ project: { name: "asc" } }, { title: "asc" }],
  category: [{ category: "asc" }, { title: "asc" }],
};

/** The parts of a multer file the service uses. */
export type UploadedFileData = { originalname: string; buffer: Buffer; size: number };

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly storage: StorageService,
  ) {}

  // ── Reading ────────────────────────────────────────────────────────────

  async list(query: ListDocumentsQuery) {
    const where = this.buildWhere(query);
    const search = query.search?.trim();
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.document.findMany({
        where,
        orderBy: ORDER_BY[query.sort],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        // The body is read only to build a search snippet, and is not returned.
        select: { ...LIST_SELECT, content: Boolean(search) },
      }),
      this.prisma.document.count({ where }),
    ]);
    const items = rows.map(({ content, ...doc }) => ({
      ...doc,
      snippet: search && typeof content === "string" ? snippetAround(content, search) : null,
    }));
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  /** README status of every project, for the README repository page. */
  async readmeOverview() {
    const projects = await this.prisma.project.findMany({
      orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        projectCode: true,
        projectType: true,
        status: true,
        archivedAt: true,
        documents: {
          where: { category: "README", deletedAt: null },
          orderBy: { updatedAt: "desc" },
          take: 1,
          select: { id: true, format: true, content: true, version: true, updatedAt: true, updatedBy: USER_REF },
        },
      },
    });
    return projects.map(({ documents, ...project }) => {
      const readme = documents[0];
      if (!readme) return { project, readme: null };
      const coverage = readme.format === "MARKDOWN" ? readmeCoverage(readme.content ?? "") : null;
      return {
        project,
        readme: {
          id: readme.id,
          format: readme.format,
          version: readme.version,
          updatedAt: readme.updatedAt,
          updatedBy: readme.updatedBy,
          sectionsFilled: coverage?.filled.length ?? null,
          sectionsTotal: coverage?.total ?? null,
          missingSections: coverage?.missing ?? [],
        },
      };
    });
  }

  async get(id: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id },
      include: {
        project: PROJECT_REF,
        createdBy: USER_REF,
        updatedBy: USER_REF,
        attachment: { select: { fileName: true, mimeType: true, sizeBytes: true, sha256: true, createdAt: true } },
      },
    });
    if (!doc) throw new NotFoundException("Document not found.");
    return doc;
  }

  async versions(id: string) {
    await this.findOrThrow(id);
    return this.prisma.documentVersion.findMany({
      where: { documentId: id },
      orderBy: { versionNumber: "desc" },
      select: { id: true, versionNumber: true, title: true, category: true, changeNote: true, createdAt: true, createdBy: USER_REF },
    });
  }

  async version(id: string, versionNumber: number) {
    const version = await this.prisma.documentVersion.findUnique({
      where: { documentId_versionNumber: { documentId: id, versionNumber } },
      include: { createdBy: USER_REF },
    });
    if (!version) throw new NotFoundException("That version does not exist.");
    return version;
  }

  async completeness(projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId }, select: { projectType: true } });
    if (!project) throw new NotFoundException("Project not found.");
    const documents = await this.prisma.document.findMany({
      where: { projectId, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      select: { id: true, title: true, category: true, format: true, content: true },
    });
    return documentationCompleteness(project.projectType, documents);
  }

  // ── Creating ───────────────────────────────────────────────────────────

  async create(projectId: string, input: CreateDocumentInput, user: AuthUser) {
    const project = await this.editableProject(projectId);
    let content = input.content;
    if (content === undefined) {
      if (input.template === "blank") content = `# ${input.title}\n`;
      else if (input.category === "README") content = readmeTemplate(project);
      else content = categoryTemplate(input.category, input.title);
    }
    this.checkSecrets(content, input.allowPossibleSecrets);

    const doc = await this.prisma.document.create({
      data: {
        projectId,
        title: input.title,
        category: input.category,
        format: "MARKDOWN",
        content,
        createdById: user.id,
        updatedById: user.id,
        versions: {
          create: { versionNumber: 1, title: input.title, category: input.category, content, changeNote: "Created", createdById: user.id },
        },
      },
    });
    await this.log(user, doc, "CREATED", `Created ${CATEGORY_INFO[doc.category].label.toLowerCase()} "${doc.title}"`);
    return this.get(doc.id);
  }

  /** Creates the project's README from its record, or replaces an existing README's content (as a new version). */
  async generateReadme(projectId: string, replace: boolean, user: AuthUser) {
    const project = await this.editableProject(projectId);
    const content = readmeTemplate(project);
    const existing = await this.prisma.document.findFirst({
      where: { projectId, category: "README", format: "MARKDOWN", deletedAt: null },
      orderBy: { updatedAt: "desc" },
    });
    if (!existing) {
      return this.create(projectId, { title: "README", category: "README", template: "standard", content, allowPossibleSecrets: false }, user);
    }
    if (!replace) throw new ConflictException("This project already has a README. Choose replace to regenerate it as a new version.");
    return this.update(
      existing.id,
      { baseVersion: existing.version, content, changeNote: "Regenerated from the project record", allowPossibleSecrets: false },
      user,
    );
  }

  async upload(projectId: string, file: UploadedFileData | undefined, body: UploadBody, user: AuthUser) {
    if (!file) throw new BadRequestException("Choose a file to upload.");
    file = { ...file, originalname: decodeUploadName(file.originalname) };
    await this.editableProject(projectId);
    if (file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw new BadRequestException(`The file is larger than ${env.MAX_UPLOAD_MB} MB.`);

    let inspected;
    try {
      inspected = inspectUpload(file.originalname, file.buffer);
    } catch (error) {
      if (error instanceof UploadRejected) throw new BadRequestException(error.message);
      throw error;
    }
    const title = body.title || titleFromFileName(file.originalname);

    if (inspected.format === "MARKDOWN") {
      this.checkSecrets(inspected.text, body.allowPossibleSecrets);
      const doc = await this.prisma.document.create({
        data: {
          projectId,
          title,
          category: body.category,
          format: "MARKDOWN",
          content: inspected.text,
          createdById: user.id,
          updatedById: user.id,
          versions: {
            create: { versionNumber: 1, title, category: body.category, content: inspected.text, changeNote: "Uploaded", createdById: user.id },
          },
        },
      });
      await this.log(user, doc, "UPLOADED", `Uploaded Markdown document "${doc.title}"`);
      return this.get(doc.id);
    }

    // PDFs are stored on disk under a generated name; their text is not scanned or searched.
    const { storagePath, sha256 } = await this.storage.save(projectId, "pdf", file.buffer);
    try {
      const doc = await this.prisma.$transaction(async (tx) => {
        const attachment = await tx.attachment.create({
          data: {
            projectId,
            entityType: "DOCUMENT",
            fileName: safeFileName(file.originalname.replace(/\.[^.]+$/, ""), "pdf"),
            mimeType: "application/pdf",
            sizeBytes: file.size,
            sha256,
            storagePath,
            createdById: user.id,
          },
        });
        const created = await tx.document.create({
          data: {
            projectId,
            title,
            category: body.category,
            format: "PDF",
            attachmentId: attachment.id,
            createdById: user.id,
            updatedById: user.id,
            versions: { create: { versionNumber: 1, title, category: body.category, content: null, changeNote: "Uploaded", createdById: user.id } },
          },
        });
        await tx.attachment.update({ where: { id: attachment.id }, data: { entityId: created.id } });
        return created;
      });
      await this.log(user, doc, "UPLOADED", `Uploaded PDF document "${doc.title}"`);
      return this.get(doc.id);
    } catch (error) {
      await this.storage.remove(storagePath);
      throw error;
    }
  }

  // ── Changing ───────────────────────────────────────────────────────────

  async update(id: string, input: UpdateDocumentInput, user: AuthUser) {
    const current = await this.findOrThrow(id);
    if (current.deletedAt) throw new ConflictException("Restore the document before editing it.");
    await this.editableProject(current.projectId);
    if (current.version !== input.baseVersion) {
      throw new ConflictException(
        `This document was changed by someone else (now version ${current.version}, you started from version ${input.baseVersion}). Reload it and apply your changes again.`,
      );
    }
    if (input.content !== undefined && current.format === "PDF") {
      throw new BadRequestException("PDF documents cannot be edited. Upload a new file instead.");
    }
    if (input.content !== undefined) this.checkSecrets(input.content, input.allowPossibleSecrets);

    const title = input.title ?? current.title;
    const category = input.category ?? current.category;
    const content = input.content ?? current.content;
    const revised = title !== current.title || category !== current.category || content !== current.content;
    const publishChanged = input.isPublished !== undefined && input.isPublished !== current.isPublished;
    if (!revised && !publishChanged) return this.get(id);

    const nextVersion = revised ? current.version + 1 : current.version;
    await this.prisma.$transaction(async (tx) => {
      // Conditional on the version, so two saves racing past the check above cannot both win.
      const { count } = await tx.document.updateMany({
        where: { id, version: current.version },
        data: { title, category, content, version: nextVersion, isPublished: input.isPublished ?? current.isPublished, updatedById: user.id },
      });
      if (count !== 1) throw new ConflictException("This document was changed by someone else. Reload it and apply your changes again.");
      if (revised) {
        await tx.documentVersion.create({
          data: { documentId: id, versionNumber: nextVersion, title, category, content, changeNote: input.changeNote ?? null, createdById: user.id },
        });
      }
    });

    if (revised) {
      const parts = [title !== current.title && "title", category !== current.category && "category", content !== current.content && "content"].filter(Boolean);
      await this.log(user, current, "UPDATED", `Updated "${title}" to version ${nextVersion} (${parts.join(", ")})`, {
        version: nextVersion,
      });
    }
    if (publishChanged) {
      await this.log(user, current, input.isPublished ? "PUBLISHED" : "UNPUBLISHED", `${input.isPublished ? "Published" : "Unpublished"} "${title}"`);
    }
    return this.get(id);
  }

  /** Copies an old version forward as a new version; history is never rewritten. */
  async restoreVersion(id: string, versionNumber: number, changeNote: string | null, user: AuthUser) {
    const current = await this.findOrThrow(id);
    if (current.format === "PDF") throw new BadRequestException("PDF documents have no earlier content to restore.");
    const old = await this.version(id, versionNumber);
    return this.update(
      id,
      {
        baseVersion: current.version,
        title: old.title,
        category: old.category,
        content: old.content ?? "",
        changeNote: changeNote ?? `Restored version ${versionNumber}`,
        // The old content was already accepted once; private keys stay blocked.
        allowPossibleSecrets: true,
      },
      user,
    );
  }

  async softDelete(id: string, user: AuthUser) {
    const current = await this.findOrThrow(id);
    if (current.deletedAt) throw new ConflictException("The document is already deleted.");
    await this.editableProject(current.projectId);
    await this.prisma.document.update({ where: { id }, data: { deletedAt: new Date(), updatedById: user.id } });
    await this.log(user, current, "DELETED", `Deleted "${current.title}"`);
  }

  async restore(id: string, user: AuthUser) {
    const current = await this.findOrThrow(id);
    if (!current.deletedAt) throw new ConflictException("The document is not deleted.");
    await this.editableProject(current.projectId);
    await this.prisma.document.update({ where: { id }, data: { deletedAt: null, updatedById: user.id } });
    await this.log(user, current, "RESTORED", `Restored "${current.title}"`);
    return this.get(id);
  }

  // ── Files ──────────────────────────────────────────────────────────────

  async markdownFile(id: string) {
    const doc = await this.findOrThrow(id);
    if (doc.format !== "MARKDOWN") throw new BadRequestException("This document is a PDF. Use the file download.");
    return { fileName: safeFileName(doc.title, "md"), content: doc.content ?? "" };
  }

  async pdfFile(id: string) {
    const doc = await this.prisma.document.findUnique({ where: { id }, include: { attachment: true } });
    if (!doc) throw new NotFoundException("Document not found.");
    if (doc.format !== "PDF" || !doc.attachment) throw new BadRequestException("This document has no file.");
    const bytes = await this.storage.read(doc.attachment.storagePath).catch(() => {
      throw new NotFoundException("The stored file is missing.");
    });
    return { fileName: safeFileName(doc.title, "pdf"), bytes };
  }

  /** A zip mirroring the repository layout in PRD §3.3, with a manifest. */
  async exportZip(projectId: string, user: AuthUser) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true, name: true, projectCode: true } });
    if (!project) throw new NotFoundException("Project not found.");
    const docs = await this.prisma.document.findMany({
      where: { projectId, deletedAt: null },
      orderBy: [{ category: "asc" }, { createdAt: "asc" }],
      include: { attachment: true },
    });
    const layout = exportLayout(docs);
    const zip = new JSZip();
    const manifest: { path: string; title: string; category: DocumentCategory; version: number; updatedAt: string; missing?: true }[] = [];
    for (const doc of docs) {
      const path = layout.get(doc.id)!;
      const entry = { path, title: doc.title, category: doc.category, version: doc.version, updatedAt: doc.updatedAt.toISOString() };
      if (doc.format === "PDF") {
        const bytes = doc.attachment ? await this.storage.read(doc.attachment.storagePath).catch(() => null) : null;
        if (!bytes) {
          manifest.push({ ...entry, missing: true });
          continue;
        }
        zip.file(path, bytes);
      } else {
        zip.file(path, doc.content ?? "");
      }
      manifest.push(entry);
    }
    zip.file(
      "manifest.json",
      JSON.stringify({ format: "company-project-hub/documentation@1", exportedAt: new Date().toISOString(), project, documents: manifest }, null, 2),
    );
    const bytes = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    await this.activity.record({
      userId: user.id,
      projectId,
      entityType: "PROJECT",
      entityId: projectId,
      action: "DOCUMENTATION_EXPORTED",
      description: `Exported documentation for ${project.projectCode} (${manifest.length} file${manifest.length === 1 ? "" : "s"})`,
    });
    return { fileName: safeFileName(`${project.projectCode}-documentation`, "zip"), bytes };
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private async findOrThrow(id: string) {
    const doc = await this.prisma.document.findUnique({ where: { id } });
    if (!doc) throw new NotFoundException("Document not found.");
    return doc;
  }

  /** The project, with what the README template needs. Archived projects are read-only. */
  private async editableProject(projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: { technologies: { select: { category: true, technologyName: true, version: true } } },
    });
    if (!project) throw new NotFoundException("Project not found.");
    if (project.archivedAt) throw new ConflictException("The project is archived. Restore it before changing its documents.");
    return project;
  }

  /**
   * Possible secrets are a 422 with their kind and line (never the value). The
   * writer may confirm a false positive; private keys are always refused.
   */
  private checkSecrets(text: string, allowPossibleSecrets: boolean) {
    const findings = scanForSecrets(text);
    if (!findings.length) return;
    const blocking = findings.some((finding) => finding.blocking);
    if (blocking || !allowPossibleSecrets) {
      throw new UnprocessableEntityException({
        message: blocking
          ? "The document contains a private key. Store it in the password vault and refer to the vault item instead."
          : "The document may contain passwords or keys. Store them in the password vault and refer to the vault item instead.",
        details: { secretFindings: findings, blocking },
      });
    }
  }

  private log(
    user: AuthUser,
    doc: { id: string; projectId: string },
    action: string,
    description: string,
    metadata?: Prisma.InputJsonObject,
  ) {
    return this.activity.record({ userId: user.id, projectId: doc.projectId, entityType: "DOCUMENT", entityId: doc.id, action, description, metadata });
  }

  private buildWhere(query: ListDocumentsQuery): Prisma.DocumentWhereInput {
    const and: Prisma.DocumentWhereInput[] = [{ deletedAt: query.deleted === "deleted" ? { not: null } : null }];
    if (query.projectId) and.push({ projectId: query.projectId });
    if (query.category.length) and.push({ category: { in: query.category } });
    if (query.format.length) and.push({ format: { in: query.format } });
    if (!query.includeArchived) and.push({ project: { archivedAt: null } });
    const search = query.search?.trim();
    if (search) {
      const contains = { contains: search, mode: "insensitive" as const };
      and.push({ OR: [{ title: contains }, { content: contains }, { project: { name: contains } }, { project: { projectCode: contains } }] });
    }
    return { AND: and };
  }
}

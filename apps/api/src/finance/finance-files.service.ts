import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";

import type { AuthUser } from "../auth/auth.types";
import { env } from "../config/env";
import type { UploadedFileData } from "../documents/documents.service";
import { decodeUploadName } from "../documents/document-files";
import { StorageService } from "../documents/storage.service";
import { PrismaService } from "../prisma/prisma.service";
import { inspectReceipt } from "./finance.rules";

/** Invoice and receipt files (PDF, PNG, JPEG) kept under STORAGE_DIR/finance. */
@Injectable()
export class FinanceFilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  /** Validates and stores the file, returning a new attachment row's id. */
  async store(file: UploadedFileData | undefined, entityType: "SUBSCRIPTION_INVOICE" | "EXPENSE", projectId: string | null, user: AuthUser) {
    if (!file) throw new BadRequestException("Choose a file to upload.");
    if (file.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw new BadRequestException(`The file is larger than ${env.MAX_UPLOAD_MB} MB.`);
    const kind = inspectReceipt(file.buffer);
    if (!kind) throw new BadRequestException("Upload a PDF, PNG or JPEG file.");
    const folder = entityType === "EXPENSE" ? ["finance", "receipts"] : ["finance", "invoices"];
    const { storagePath, sha256 } = await this.storage.saveIn(folder, kind.extension, file.buffer);
    try {
      const attachment = await this.prisma.attachment.create({
        data: {
          projectId,
          entityType,
          fileName: safeName(decodeUploadName(file.originalname), kind.extension),
          mimeType: kind.mimeType,
          sizeBytes: file.size,
          sha256,
          storagePath,
          createdById: user.id,
        },
      });
      return attachment.id;
    } catch (error) {
      await this.storage.remove(storagePath);
      throw error;
    }
  }

  async read(attachmentId: string | null) {
    if (!attachmentId) throw new NotFoundException("No file attached.");
    const attachment = await this.prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!attachment) throw new NotFoundException("No file attached.");
    return { bytes: await this.storage.read(attachment.storagePath), fileName: attachment.fileName, mimeType: attachment.mimeType };
  }

  /** Deletes the attachment row and its file. */
  async remove(attachmentId: string | null) {
    if (!attachmentId) return;
    const attachment = await this.prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!attachment) return;
    await this.prisma.attachment.delete({ where: { id: attachmentId } });
    await this.storage.remove(attachment.storagePath);
  }

  async link(attachmentId: string, entityId: string) {
    await this.prisma.attachment.update({ where: { id: attachmentId }, data: { entityId } });
  }
}

/** A download name from the uploaded one: ASCII letters, digits, dots and hyphens only. */
function safeName(original: string, extension: string) {
  const base = original
    .replace(/^.*[\\/]/, "")
    .replace(/\.[^.]+$/, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return `${base || "file"}.${extension}`;
}

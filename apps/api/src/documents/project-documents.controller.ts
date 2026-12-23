import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { z } from "zod";

import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { env } from "../config/env";
import { fileHeaders } from "./documents.controller";
import {
  createDocumentSchema,
  generateReadmeSchema,
  listDocumentsQuerySchema,
  uploadBodySchema,
  type CreateDocumentInput,
  type ListDocumentsQuery,
  type UploadBody,
} from "./documents.schemas";
import { DocumentsService, type UploadedFileData } from "./documents.service";

const uuid = new ParseUUIDPipe({ version: "4" });
const projectListQuerySchema = listDocumentsQuerySchema.omit({ projectId: true });

@ApiTags("documents")
@Controller("projects/:projectId/documents")
export class ProjectDocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get()
  list(
    @Param("projectId", uuid) projectId: string,
    @Query(new ZodValidationPipe(projectListQuerySchema)) query: Omit<ListDocumentsQuery, "projectId">,
  ) {
    return this.documents.list({ ...query, projectId });
  }

  @Post()
  create(
    @Param("projectId", uuid) projectId: string,
    @Body(new ZodValidationPipe(createDocumentSchema)) body: CreateDocumentInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.create(projectId, body, user);
  }

  /** Multipart: file (.md, .markdown or .pdf), title?, category?, allowPossibleSecrets? */
  @Post("upload")
  // Without a destination multer keeps the file in memory, bounded by the size limit.
  @UseInterceptors(
    FileInterceptor("file", { limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 10 } }),
  )
  upload(
    @Param("projectId", uuid) projectId: string,
    @UploadedFile() file: UploadedFileData | undefined,
    @Body(new ZodValidationPipe(uploadBodySchema)) body: UploadBody,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.upload(projectId, file, body, user);
  }

  @Post("readme")
  generateReadme(
    @Param("projectId", uuid) projectId: string,
    @Body(new ZodValidationPipe(generateReadmeSchema)) body: z.infer<typeof generateReadmeSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.generateReadme(projectId, body.replace, user);
  }

  @Get("completeness")
  completeness(@Param("projectId", uuid) projectId: string) {
    return this.documents.completeness(projectId);
  }

  /** A zip of the project's documents in the PRD §3.3 repository layout. */
  @Get("export")
  async export(@Param("projectId", uuid) projectId: string, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    const file = await this.documents.exportZip(projectId, user);
    fileHeaders(res, "application/zip", "attachment", file.fileName);
    return new StreamableFile(file.bytes);
  }
}

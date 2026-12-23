import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Query, Res, StreamableFile } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { z } from "zod";

import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import {
  fileQuerySchema,
  listDocumentsQuerySchema,
  restoreVersionSchema,
  updateDocumentSchema,
  type ListDocumentsQuery,
  type UpdateDocumentInput,
} from "./documents.schemas";
import { DocumentsService } from "./documents.service";

const uuid = new ParseUUIDPipe({ version: "4" });
const versionNumber = new ParseIntPipe();

/** Headers for files served from the hub: never sniffed, never run as a page. */
export function fileHeaders(res: Response, contentType: string, disposition: "inline" | "attachment", fileName: string) {
  res.setHeader("content-type", contentType);
  res.setHeader("content-disposition", `${disposition}; filename="${fileName}"`);
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("content-security-policy", "sandbox; default-src 'none'");
  res.setHeader("cache-control", "private, no-store");
}

@ApiTags("documents")
@Controller("documents")
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  /** GET /api/documents?search=&projectId=&category=README,BUILD_GUIDE&format=&deleted=active|deleted&sort=&page=&pageSize= */
  @Get()
  list(@Query(new ZodValidationPipe(listDocumentsQuerySchema)) query: ListDocumentsQuery) {
    return this.documents.list(query);
  }

  @Get("readme-overview")
  readmeOverview() {
    return this.documents.readmeOverview();
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.documents.get(id);
  }

  @Patch(":id")
  update(
    @Param("id", uuid) id: string,
    @Body(new ZodValidationPipe(updateDocumentSchema)) body: UpdateDocumentInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.update(id, body, user);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.documents.softDelete(id, user);
  }

  @Post(":id/restore")
  restore(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.documents.restore(id, user);
  }

  @Get(":id/versions")
  versions(@Param("id", uuid) id: string) {
    return this.documents.versions(id);
  }

  @Get(":id/versions/:n")
  version(@Param("id", uuid) id: string, @Param("n", versionNumber) n: number) {
    return this.documents.version(id, n);
  }

  @Post(":id/versions/:n/restore")
  restoreVersion(
    @Param("id", uuid) id: string,
    @Param("n", versionNumber) n: number,
    @Body(new ZodValidationPipe(restoreVersionSchema)) body: z.infer<typeof restoreVersionSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.documents.restoreVersion(id, n, body.changeNote, user);
  }

  /** Markdown source as a .md download. */
  @Get(":id/download")
  async download(@Param("id", uuid) id: string, @Res({ passthrough: true }) res: Response) {
    const file = await this.documents.markdownFile(id);
    fileHeaders(res, "text/markdown; charset=utf-8", "attachment", file.fileName);
    return new StreamableFile(Buffer.from(file.content, "utf8"));
  }

  /** The uploaded PDF, inline for the viewer or as a download. */
  @Get(":id/file")
  async file(
    @Param("id", uuid) id: string,
    @Query(new ZodValidationPipe(fileQuerySchema)) query: z.infer<typeof fileQuerySchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.documents.pdfFile(id);
    fileHeaders(res, "application/pdf", query.disposition, file.fileName);
    // Browsers' PDF viewers do not run under a sandbox CSP; drop it for inline viewing only.
    if (query.disposition === "inline") res.removeHeader("content-security-policy");
    return new StreamableFile(file.bytes);
  }
}

import { Module } from "@nestjs/common";

import { DocumentsController } from "./documents.controller";
import { DocumentsService } from "./documents.service";
import { ProjectDocumentsController } from "./project-documents.controller";
import { StorageService } from "./storage.service";

@Module({
  controllers: [DocumentsController, ProjectDocumentsController],
  providers: [DocumentsService, StorageService],
  exports: [StorageService, DocumentsService],
})
export class DocumentsModule {}

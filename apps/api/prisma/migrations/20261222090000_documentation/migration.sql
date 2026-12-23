-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('README', 'BUSINESS_REQUIREMENTS', 'FUNCTIONAL_REQUIREMENTS', 'TECHNICAL_ARCHITECTURE', 'DATABASE_DESIGN', 'API_DOCUMENTATION', 'DEVELOPMENT_GUIDE', 'CODING_STANDARDS', 'BUILD_GUIDE', 'DEPLOYMENT_GUIDE', 'ROLLBACK_GUIDE', 'HOSTING_DETAILS', 'ENVIRONMENT_SETUP', 'TESTING_GUIDE', 'MOBILE_PUBLISHING_GUIDE', 'OPERATIONS_MAINTENANCE', 'RELEASE_NOTES', 'TROUBLESHOOTING', 'OTHER');

-- AlterTable
ALTER TABLE "documents" DROP COLUMN "file_path",
ADD COLUMN     "attachment_id" UUID,
ADD COLUMN     "created_by" UUID,
ADD COLUMN     "deleted_at" TIMESTAMPTZ,
ADD COLUMN     "updated_by" UUID,
DROP COLUMN "category",
ADD COLUMN     "category" "DocumentCategory" NOT NULL;

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "title" VARCHAR(250) NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "content_snapshot" TEXT,
    "change_note" VARCHAR(500),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "project_id" UUID,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" UUID,
    "file_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_path" TEXT NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_document_id_version_number_key" ON "document_versions"("document_id", "version_number");

-- CreateIndex
CREATE INDEX "attachments_project_id_idx" ON "attachments"("project_id");

-- CreateIndex
CREATE INDEX "attachments_entity_type_entity_id_idx" ON "attachments"("entity_type", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "documents_attachment_id_key" ON "documents"("attachment_id");

-- CreateIndex
CREATE INDEX "documents_category_idx" ON "documents"("category");

-- CreateIndex
CREATE INDEX "documents_deleted_at_idx" ON "documents"("deleted_at");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_attachment_id_fkey" FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Validation rules (PRD §6.5). The category column is recreated above because
-- the documents table was empty when this migration was written.
-- ---------------------------------------------------------------------------
ALTER TABLE "documents" ADD CONSTRAINT "documents_version_positive" CHECK ("version" >= 1);
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_number_positive" CHECK ("version_number" >= 1);
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_non_negative" CHECK ("size_bytes" >= 0);
-- A Markdown document has content; a PDF document points at its uploaded file.
ALTER TABLE "documents" ADD CONSTRAINT "documents_format_payload" CHECK (
  ("format" = 'MARKDOWN' AND "content" IS NOT NULL) OR ("format" = 'PDF' AND "attachment_id" IS NOT NULL) OR "deleted_at" IS NOT NULL
);

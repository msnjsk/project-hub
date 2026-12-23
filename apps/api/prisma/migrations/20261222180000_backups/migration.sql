-- CreateEnum
CREATE TYPE "BackupType" AS ENUM ('FULL', 'DATABASE', 'FILES');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('RUNNING', 'VERIFIED', 'FAILED', 'PRUNED');

-- CreateEnum
CREATE TYPE "BackupTrigger" AS ENUM ('MANUAL', 'SCHEDULED', 'PRE_RESTORE');

-- CreateTable
CREATE TABLE "backups" (
    "id" UUID NOT NULL,
    "backup_type" "BackupType" NOT NULL,
    "status" "BackupStatus" NOT NULL DEFAULT 'RUNNING',
    "trigger" "BackupTrigger" NOT NULL DEFAULT 'MANUAL',
    "file_path" VARCHAR(255),
    "size_bytes" BIGINT,
    "checksum" VARCHAR(64),
    "key_id" VARCHAR(16),
    "manifest" JSONB,
    "error" TEXT,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ,
    "verified_at" TIMESTAMPTZ,
    "restore_checked_at" TIMESTAMPTZ,
    "restore_check" JSONB,
    "offsite_copied_at" TIMESTAMPTZ,
    "pruned_at" TIMESTAMPTZ,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "backups_status_idx" ON "backups"("status");

-- CreateIndex
CREATE INDEX "backups_started_at_idx" ON "backups"("started_at");

-- AddForeignKey
ALTER TABLE "backups" ADD CONSTRAINT "backups_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


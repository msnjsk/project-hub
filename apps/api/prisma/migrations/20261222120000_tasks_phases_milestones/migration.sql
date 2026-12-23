-- AlterTable
ALTER TABLE "milestones" ADD COLUMN     "overridden_at" TIMESTAMPTZ,
ADD COLUMN     "overridden_by" UUID;

-- AlterTable
ALTER TABLE "project_phases" ADD COLUMN     "dependencies" TEXT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "completion_notes" TEXT,
ADD COLUMN     "created_by" UUID;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_overridden_by_fkey" FOREIGN KEY ("overridden_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Date order checks (PRD §6.5 validation rules).
ALTER TABLE "project_phases" ADD CONSTRAINT "project_phases_planned_order" CHECK (planned_end IS NULL OR planned_start IS NULL OR planned_end >= planned_start);
ALTER TABLE "project_phases" ADD CONSTRAINT "project_phases_actual_order" CHECK (actual_end IS NULL OR actual_start IS NULL OR actual_end >= actual_start);
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_planned_order" CHECK (due_date IS NULL OR planned_start IS NULL OR due_date >= planned_start);

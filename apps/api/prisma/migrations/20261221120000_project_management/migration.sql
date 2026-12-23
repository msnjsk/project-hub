-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "status_before_archive" "ProjectStatus";

-- CreateIndex
CREATE UNIQUE INDEX "project_technologies_project_id_category_technology_name_key" ON "project_technologies"("project_id", "category", "technology_name");


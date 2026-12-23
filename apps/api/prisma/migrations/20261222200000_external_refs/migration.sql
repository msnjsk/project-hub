-- AlterTable
ALTER TABLE "hosting_accounts" ADD COLUMN     "external_ref" VARCHAR(120);

-- AlterTable
ALTER TABLE "hosting_services" ADD COLUMN     "external_ref" VARCHAR(120);

-- CreateIndex
CREATE UNIQUE INDEX "hosting_accounts_external_ref_key" ON "hosting_accounts"("external_ref");

-- CreateIndex
CREATE UNIQUE INDEX "hosting_services_external_ref_key" ON "hosting_services"("external_ref");


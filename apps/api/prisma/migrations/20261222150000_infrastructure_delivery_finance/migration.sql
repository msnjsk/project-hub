-- CreateEnum
CREATE TYPE "HostingServiceStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'DECOMMISSIONED');

-- CreateEnum
CREATE TYPE "CredentialCategory" AS ENUM ('HOSTING', 'DOMAIN_REGISTRAR', 'SERVER_SSH', 'DATABASE', 'SOURCE_CONTROL', 'FIREBASE', 'GOOGLE_PLAY', 'APPLE_DEVELOPER', 'EMAIL', 'API_KEY', 'PAYMENT_GATEWAY', 'LLM_PROVIDER', 'OTHER');

-- CreateEnum
CREATE TYPE "EnvironmentKind" AS ENUM ('LOCAL', 'DEVELOPMENT', 'STAGING', 'PRODUCTION');

-- CreateEnum
CREATE TYPE "DeploymentResult" AS ENUM ('IN_PROGRESS', 'SUCCESS', 'PARTIAL', 'FAILED', 'ROLLED_BACK');

-- CreateEnum
CREATE TYPE "MobilePlatform" AS ENUM ('ANDROID', 'IOS');

-- CreateEnum
CREATE TYPE "ReleaseStage" AS ENUM ('DEVELOPMENT_BUILD', 'SIGNED_BUILD', 'INTERNAL_TESTING', 'CLOSED_TESTING', 'OPEN_TESTING', 'STORE_REVIEW', 'PRODUCTION', 'PUBLISHED', 'REJECTED', 'HALTED');

-- CreateEnum
CREATE TYPE "SubscriptionCategory" AS ENUM ('LLM_AI', 'DEVELOPER_TOOLS', 'DESIGN_TOOLS', 'HOSTING', 'DATABASE', 'PRODUCTIVITY', 'MONITORING', 'OTHER');

-- CreateEnum
CREATE TYPE "BillingCycle" AS ENUM ('MONTHLY', 'QUARTERLY', 'SEMI_ANNUAL', 'ANNUAL', 'ONE_TIME', 'USAGE_BASED');

-- CreateEnum
CREATE TYPE "ExpenseRecurrence" AS ENUM ('NONE', 'MONTHLY', 'QUARTERLY', 'ANNUAL');

-- AlterTable
ALTER TABLE "credentials" DROP COLUMN "category",
ADD COLUMN     "category" "CredentialCategory" NOT NULL;

-- AlterTable
ALTER TABLE "hosting_accounts" ADD COLUMN     "account_identifier" VARCHAR(200),
ADD COLUMN     "cost" DECIMAL(12,2),
ADD COLUMN     "currency" VARCHAR(3) NOT NULL DEFAULT 'INR';

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "cancelled_at" TIMESTAMPTZ,
ADD COLUMN     "owner_name" VARCHAR(150),
DROP COLUMN "category",
ADD COLUMN     "category" "SubscriptionCategory" NOT NULL DEFAULT 'OTHER',
DROP COLUMN "billing_cycle",
ADD COLUMN     "billing_cycle" "BillingCycle" NOT NULL DEFAULT 'MONTHLY';

-- CreateTable
CREATE TABLE "hosting_services" (
    "id" UUID NOT NULL,
    "hosting_account_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "service_type" VARCHAR(50) NOT NULL,
    "domain" VARCHAR(253),
    "server_ip" VARCHAR(45),
    "operating_system" VARCHAR(100),
    "cpu" VARCHAR(50),
    "ram" VARCHAR(50),
    "storage" VARCHAR(50),
    "database_service" VARCHAR(100),
    "dns_provider" VARCHAR(100),
    "ssl_provider" VARCHAR(100),
    "ssl_expiry" DATE,
    "backup_strategy" TEXT,
    "monitoring_url" TEXT,
    "status" "HostingServiceStatus" NOT NULL DEFAULT 'ACTIVE',
    "renewal_date" DATE,
    "cost" DECIMAL(12,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "billing_cycle" VARCHAR(30),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "hosting_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_hosting" (
    "project_id" UUID NOT NULL,
    "hosting_service_id" UUID NOT NULL,
    "purpose" VARCHAR(200),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_hosting_pkey" PRIMARY KEY ("project_id","hosting_service_id")
);

-- CreateTable
CREATE TABLE "domains" (
    "id" UUID NOT NULL,
    "name" VARCHAR(253) NOT NULL,
    "registrar" VARCHAR(100),
    "hosting_account_id" UUID,
    "hosting_service_id" UUID,
    "project_id" UUID,
    "registered_on" DATE,
    "expiry_date" DATE,
    "auto_renew" BOOLEAN NOT NULL DEFAULT false,
    "dns_provider" VARCHAR(100),
    "ssl_provider" VARCHAR(100),
    "ssl_expiry" DATE,
    "renewal_cost" DECIMAL(12,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "domains_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_credentials" (
    "project_id" UUID NOT NULL,
    "credential_id" UUID NOT NULL,
    "purpose" VARCHAR(200),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_credentials_pkey" PRIMARY KEY ("project_id","credential_id")
);

-- CreateTable
CREATE TABLE "project_environments" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "kind" "EnvironmentKind" NOT NULL,
    "base_url" TEXT,
    "variables_reference" TEXT,
    "hosting_service_id" UUID,
    "branch" VARCHAR(100),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "project_environments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "build_guides" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "runtime" VARCHAR(200),
    "prerequisites" TEXT,
    "dependency_installation" TEXT,
    "build_commands" TEXT,
    "build_output" TEXT,
    "configuration_requirements" TEXT,
    "testing_commands" TEXT,
    "troubleshooting" TEXT,
    "last_reviewed_at" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "build_guides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deployment_guides" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "environment" "EnvironmentKind" NOT NULL,
    "hosting_service_id" UUID,
    "deployment_method" VARCHAR(200),
    "configuration_references" TEXT,
    "deployment_steps" TEXT,
    "verification_steps" TEXT,
    "rollback_steps" TEXT,
    "monitoring_checks" TEXT,
    "last_reviewed_at" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "deployment_guides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deployments" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "environment" "EnvironmentKind" NOT NULL,
    "version" VARCHAR(100) NOT NULL,
    "build_identifier" VARCHAR(200),
    "deployed_at" TIMESTAMPTZ NOT NULL,
    "result" "DeploymentResult" NOT NULL,
    "deployed_by" UUID,
    "notes" TEXT,
    "mobile_release_id" UUID,
    "rollback_of_id" UUID,
    "rollback_reference" VARCHAR(300),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "deployments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mobile_apps" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "platform" "MobilePlatform" NOT NULL,
    "app_name" VARCHAR(200) NOT NULL,
    "package_id" VARCHAR(255) NOT NULL,
    "store_app_id" VARCHAR(100),
    "developer_account_reference" TEXT,
    "account_email" VARCHAR(255),
    "signing_config_reference" TEXT,
    "upload_key_reference" TEXT,
    "keystore_backup_reference" TEXT,
    "certificate_reference" TEXT,
    "provisioning_profile_reference" TEXT,
    "testflight_notes" TEXT,
    "privacy_policy_url" TEXT,
    "store_listing_url" TEXT,
    "screenshots_location" TEXT,
    "data_safety_status" VARCHAR(100),
    "review_status" VARCHAR(100),
    "production_status" VARCHAR(100),
    "build_location" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "mobile_apps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mobile_releases" (
    "id" UUID NOT NULL,
    "mobile_app_id" UUID NOT NULL,
    "version_name" VARCHAR(50) NOT NULL,
    "version_code" INTEGER NOT NULL,
    "build_url" TEXT,
    "stage" "ReleaseStage" NOT NULL DEFAULT 'DEVELOPMENT_BUILD',
    "release_notes" TEXT,
    "submitted_at" TIMESTAMPTZ,
    "released_at" TIMESTAMPTZ,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "mobile_releases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_projects" (
    "subscription_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "allocation_amount" DECIMAL(12,2),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_projects_pkey" PRIMARY KEY ("subscription_id","project_id")
);

-- CreateTable
CREATE TABLE "subscription_invoices" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "invoice_number" VARCHAR(100),
    "invoice_date" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "attachment_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "expense_date" DATE NOT NULL,
    "provider" VARCHAR(150),
    "project_id" UUID,
    "recurrence" "ExpenseRecurrence" NOT NULL DEFAULT 'NONE',
    "attachment_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "key" VARCHAR(100) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "hosting_services_hosting_account_id_idx" ON "hosting_services"("hosting_account_id");

-- CreateIndex
CREATE INDEX "hosting_services_status_idx" ON "hosting_services"("status");

-- CreateIndex
CREATE INDEX "hosting_services_renewal_date_idx" ON "hosting_services"("renewal_date");

-- CreateIndex
CREATE INDEX "hosting_services_ssl_expiry_idx" ON "hosting_services"("ssl_expiry");

-- CreateIndex
CREATE INDEX "project_hosting_hosting_service_id_idx" ON "project_hosting"("hosting_service_id");

-- CreateIndex
CREATE UNIQUE INDEX "domains_name_key" ON "domains"("name");

-- CreateIndex
CREATE INDEX "domains_expiry_date_idx" ON "domains"("expiry_date");

-- CreateIndex
CREATE INDEX "domains_ssl_expiry_idx" ON "domains"("ssl_expiry");

-- CreateIndex
CREATE INDEX "domains_project_id_idx" ON "domains"("project_id");

-- CreateIndex
CREATE INDEX "project_credentials_credential_id_idx" ON "project_credentials"("credential_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_environments_project_id_kind_key" ON "project_environments"("project_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "build_guides_project_id_key" ON "build_guides"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "deployment_guides_project_id_environment_key" ON "deployment_guides"("project_id", "environment");

-- CreateIndex
CREATE INDEX "deployments_project_id_deployed_at_idx" ON "deployments"("project_id", "deployed_at");

-- CreateIndex
CREATE INDEX "deployments_result_idx" ON "deployments"("result");

-- CreateIndex
CREATE INDEX "mobile_apps_project_id_idx" ON "mobile_apps"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_apps_platform_package_id_key" ON "mobile_apps"("platform", "package_id");

-- CreateIndex
CREATE INDEX "mobile_releases_stage_idx" ON "mobile_releases"("stage");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_releases_mobile_app_id_version_code_key" ON "mobile_releases"("mobile_app_id", "version_code");

-- CreateIndex
CREATE INDEX "subscription_projects_project_id_idx" ON "subscription_projects"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_invoices_attachment_id_key" ON "subscription_invoices"("attachment_id");

-- CreateIndex
CREATE INDEX "subscription_invoices_subscription_id_invoice_date_idx" ON "subscription_invoices"("subscription_id", "invoice_date");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_attachment_id_key" ON "expenses"("attachment_id");

-- CreateIndex
CREATE INDEX "expenses_expense_date_idx" ON "expenses"("expense_date");

-- CreateIndex
CREATE INDEX "expenses_project_id_idx" ON "expenses"("project_id");

-- CreateIndex
CREATE INDEX "expenses_category_idx" ON "expenses"("category");

-- CreateIndex
CREATE INDEX "credentials_category_idx" ON "credentials"("category");

-- CreateIndex
CREATE INDEX "hosting_accounts_provider_idx" ON "hosting_accounts"("provider");

-- CreateIndex
CREATE INDEX "subscriptions_category_idx" ON "subscriptions"("category");

-- AddForeignKey
ALTER TABLE "hosting_services" ADD CONSTRAINT "hosting_services_hosting_account_id_fkey" FOREIGN KEY ("hosting_account_id") REFERENCES "hosting_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_hosting" ADD CONSTRAINT "project_hosting_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_hosting" ADD CONSTRAINT "project_hosting_hosting_service_id_fkey" FOREIGN KEY ("hosting_service_id") REFERENCES "hosting_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domains" ADD CONSTRAINT "domains_hosting_account_id_fkey" FOREIGN KEY ("hosting_account_id") REFERENCES "hosting_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domains" ADD CONSTRAINT "domains_hosting_service_id_fkey" FOREIGN KEY ("hosting_service_id") REFERENCES "hosting_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domains" ADD CONSTRAINT "domains_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_credentials" ADD CONSTRAINT "project_credentials_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_credentials" ADD CONSTRAINT "project_credentials_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "credentials"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_environments" ADD CONSTRAINT "project_environments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_environments" ADD CONSTRAINT "project_environments_hosting_service_id_fkey" FOREIGN KEY ("hosting_service_id") REFERENCES "hosting_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "build_guides" ADD CONSTRAINT "build_guides_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployment_guides" ADD CONSTRAINT "deployment_guides_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployment_guides" ADD CONSTRAINT "deployment_guides_hosting_service_id_fkey" FOREIGN KEY ("hosting_service_id") REFERENCES "hosting_services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_deployed_by_fkey" FOREIGN KEY ("deployed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_mobile_release_id_fkey" FOREIGN KEY ("mobile_release_id") REFERENCES "mobile_releases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_rollback_of_id_fkey" FOREIGN KEY ("rollback_of_id") REFERENCES "deployments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_apps" ADD CONSTRAINT "mobile_apps_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_releases" ADD CONSTRAINT "mobile_releases_mobile_app_id_fkey" FOREIGN KEY ("mobile_app_id") REFERENCES "mobile_apps"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_projects" ADD CONSTRAINT "subscription_projects_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_projects" ADD CONSTRAINT "subscription_projects_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_attachment_id_fkey" FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_attachment_id_fkey" FOREIGN KEY ("attachment_id") REFERENCES "attachments"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- No negative money (PRD §6.5 validation rules) and positive version codes.
ALTER TABLE "hosting_accounts" ADD CONSTRAINT "hosting_accounts_cost_non_negative" CHECK (cost IS NULL OR cost >= 0);
ALTER TABLE "hosting_services" ADD CONSTRAINT "hosting_services_cost_non_negative" CHECK (cost IS NULL OR cost >= 0);
ALTER TABLE "domains" ADD CONSTRAINT "domains_renewal_cost_non_negative" CHECK (renewal_cost IS NULL OR renewal_cost >= 0);
ALTER TABLE "subscription_projects" ADD CONSTRAINT "subscription_projects_allocation_non_negative" CHECK (allocation_amount IS NULL OR allocation_amount >= 0);
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_amount_non_negative" CHECK (amount >= 0);
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_amount_non_negative" CHECK (amount >= 0);
ALTER TABLE "mobile_releases" ADD CONSTRAINT "mobile_releases_version_code_positive" CHECK (version_code > 0);
ALTER TABLE "deployments" ADD CONSTRAINT "deployments_not_own_rollback" CHECK (rollback_of_id IS NULL OR rollback_of_id <> id);
-- Domains are unique regardless of case.
CREATE UNIQUE INDEX "domains_name_lower_key" ON "domains" (LOWER(name));

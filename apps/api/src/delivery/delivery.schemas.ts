import { DeploymentResult, EnvironmentKind, MobilePlatform, ReleaseStage } from "@prisma/client";
import { z } from "zod";

import { optionalEmail } from "../common/money";
import { csvEnum, optionalDate, optionalText, optionalUrl } from "../projects/projects.schemas";

const longText = optionalText(20_000);
const reference = optionalText(500);

export const environmentKind = z.enum(EnvironmentKind);

export const environmentSchema = z.object({
  baseUrl: optionalUrl,
  variablesReference: reference,
  hostingServiceId: z.uuid().nullish().transform((value) => value ?? null),
  branch: optionalText(100),
  notes: optionalText(5000),
});
export type EnvironmentInput = z.infer<typeof environmentSchema>;

export const buildGuideSchema = z.object({
  runtime: optionalText(200),
  prerequisites: longText,
  dependencyInstallation: longText,
  buildCommands: longText,
  buildOutput: longText,
  configurationRequirements: longText,
  testingCommands: longText,
  troubleshooting: longText,
  lastReviewedAt: optionalDate,
});
export type BuildGuideInput = z.infer<typeof buildGuideSchema>;

export const deploymentGuideSchema = z.object({
  hostingServiceId: z.uuid().nullish().transform((value) => value ?? null),
  deploymentMethod: optionalText(200),
  configurationReferences: longText,
  deploymentSteps: longText,
  verificationSteps: longText,
  rollbackSteps: longText,
  monitoringChecks: longText,
  lastReviewedAt: optionalDate,
});
export type DeploymentGuideInput = z.infer<typeof deploymentGuideSchema>;

const deployedAt = z.coerce.date().refine((value) => value.getTime() <= Date.now() + 5 * 60_000, "cannot be in the future");

const deploymentShape = {
  environment: environmentKind,
  version: z.string().trim().min(1, "is required").max(100),
  buildIdentifier: optionalText(200),
  deployedAt,
  result: z.enum(DeploymentResult),
  notes: optionalText(10_000),
  mobileReleaseId: z.uuid().nullish().transform((value) => value ?? null),
  rollbackOfId: z.uuid().nullish().transform((value) => value ?? null),
  rollbackReference: optionalText(300),
};
export const createDeploymentSchema = z.object({ ...deploymentShape, deployedAt: deployedAt.default(() => new Date()), result: z.enum(DeploymentResult).default("SUCCESS") });
export type CreateDeploymentInput = z.infer<typeof createDeploymentSchema>;
export const updateDeploymentSchema = z
  .object(Object.fromEntries(Object.entries(deploymentShape).map(([key, schema]) => [key, (schema as z.ZodType).optional()])) as unknown as { [K in keyof typeof deploymentShape]: z.ZodOptional<(typeof deploymentShape)[K]> })
  .refine((value) => Object.values(value).some((item) => item !== undefined), "Nothing to update.");
export type UpdateDeploymentInput = z.infer<typeof updateDeploymentSchema>;

export const listDeploymentsQuerySchema = z.object({
  projectId: z.uuid().optional(),
  environment: csvEnum(EnvironmentKind),
  result: csvEnum(DeploymentResult),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});
export type ListDeploymentsQuery = z.infer<typeof listDeploymentsQuerySchema>;

const appShape = {
  platform: z.enum(MobilePlatform),
  appName: z.string().trim().min(1, "is required").max(200),
  packageId: z.string().trim().min(1, "is required").max(255),
  storeAppId: optionalText(100),
  developerAccountReference: reference,
  accountEmail: optionalEmail,
  signingConfigReference: reference,
  uploadKeyReference: reference,
  keystoreBackupReference: reference,
  certificateReference: reference,
  provisioningProfileReference: reference,
  testflightNotes: optionalText(5000),
  privacyPolicyUrl: optionalUrl,
  storeListingUrl: optionalUrl,
  screenshotsLocation: reference,
  dataSafetyStatus: optionalText(100),
  reviewStatus: optionalText(100),
  productionStatus: optionalText(100),
  buildLocation: reference,
  notes: optionalText(10_000),
};
export const createAppSchema = z.object(appShape);
export type CreateAppInput = z.infer<typeof createAppSchema>;
export const updateAppSchema = z
  .object(Object.fromEntries(Object.entries(appShape).map(([key, schema]) => [key, (schema as z.ZodType).optional()])) as unknown as { [K in keyof typeof appShape]: z.ZodOptional<(typeof appShape)[K]> })
  .refine((value) => Object.values(value).some((item) => item !== undefined), "Nothing to update.");
export type UpdateAppInput = z.infer<typeof updateAppSchema>;

export const listAppsQuerySchema = z.object({
  platform: csvEnum(MobilePlatform),
  projectId: z.uuid().optional(),
  search: z.string().trim().max(200).optional(),
});
export type ListAppsQuery = z.infer<typeof listAppsQuerySchema>;

const releaseShape = {
  versionName: z.string().trim().min(1, "is required").max(50).regex(/^[0-9A-Za-z.+_-]+$/, "use a version such as 1.4.0 or 1.4.0-beta.1"),
  versionCode: z.coerce.number().int().min(1, "must be at least 1").max(2_100_000_000),
  buildUrl: optionalUrl,
  stage: z.enum(ReleaseStage),
  releaseNotes: optionalText(10_000),
  submittedAt: z.coerce.date().nullish().transform((value) => value ?? null),
  releasedAt: z.coerce.date().nullish().transform((value) => value ?? null),
  notes: optionalText(10_000),
};
export const createReleaseSchema = z.object({ ...releaseShape, stage: z.enum(ReleaseStage).default("DEVELOPMENT_BUILD") });
export type CreateReleaseInput = z.infer<typeof createReleaseSchema>;
export const updateReleaseSchema = z
  .object(Object.fromEntries(Object.entries(releaseShape).map(([key, schema]) => [key, (schema as z.ZodType).optional()])) as unknown as { [K in keyof typeof releaseShape]: z.ZodOptional<(typeof releaseShape)[K]> })
  .refine((value) => Object.values(value).some((item) => item !== undefined), "Nothing to update.");
export type UpdateReleaseInput = z.infer<typeof updateReleaseSchema>;

export const listReleasesQuerySchema = z.object({
  platform: csvEnum(MobilePlatform),
  stage: csvEnum(ReleaseStage),
  projectId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});
export type ListReleasesQuery = z.infer<typeof listReleasesQuerySchema>;

import { apiFetch } from "@/services/api";

import type { DeploymentResult, EnvironmentKind, MobilePlatform, ReleaseStage } from "./constants";

type ProjectRef = { id: string; name: string; projectCode: string; archivedAt: string | null };
type ServiceRef = { id: string; name: string; status: string; domain: string | null } | null;

export type Environment = {
  id: string;
  projectId: string;
  kind: EnvironmentKind;
  baseUrl: string | null;
  variablesReference: string | null;
  hostingServiceId: string | null;
  branch: string | null;
  notes: string | null;
  service: ServiceRef;
  updatedAt: string;
};
export type EnvironmentInput = Pick<Environment, "baseUrl" | "variablesReference" | "hostingServiceId" | "branch" | "notes">;

export type BuildGuide = {
  id: string;
  runtime: string | null;
  prerequisites: string | null;
  dependencyInstallation: string | null;
  buildCommands: string | null;
  buildOutput: string | null;
  configurationRequirements: string | null;
  testingCommands: string | null;
  troubleshooting: string | null;
  lastReviewedAt: string | null;
  updatedAt: string;
};
export type BuildGuideInput = Omit<BuildGuide, "id" | "updatedAt">;
export type BuildGuideResponse = { guide: BuildGuide | null; completeness: number; needsReview: boolean };

export type DeploymentGuide = {
  id: string;
  environment: EnvironmentKind;
  hostingServiceId: string | null;
  deploymentMethod: string | null;
  configurationReferences: string | null;
  deploymentSteps: string | null;
  verificationSteps: string | null;
  rollbackSteps: string | null;
  monitoringChecks: string | null;
  lastReviewedAt: string | null;
  service: ServiceRef;
  completeness: number;
  needsReview: boolean;
  hasRollback: boolean;
  updatedAt: string;
};
export type DeploymentGuideInput = Omit<DeploymentGuide, "id" | "environment" | "service" | "completeness" | "needsReview" | "hasRollback" | "updatedAt">;

export type Deployment = {
  id: string;
  projectId: string;
  environment: EnvironmentKind;
  version: string;
  buildIdentifier: string | null;
  deployedAt: string;
  result: DeploymentResult;
  notes: string | null;
  mobileReleaseId: string | null;
  rollbackOfId: string | null;
  rollbackReference: string | null;
  isRollback: boolean;
  project: ProjectRef;
  deployedBy: { id: string; name: string } | null;
  mobileRelease: { id: string; versionName: string; versionCode: number; stage: ReleaseStage; app: { id: string; appName: string; platform: MobilePlatform } } | null;
  rollbackOf: { id: string; version: string; deployedAt: string } | null;
};
export type DeploymentInput = Partial<Pick<Deployment, "environment" | "version" | "buildIdentifier" | "deployedAt" | "result" | "notes" | "mobileReleaseId" | "rollbackOfId" | "rollbackReference">>;

export type GuidesOverviewRow = {
  id: string;
  name: string;
  projectCode: string;
  projectType: string;
  buildGuide: { exists: boolean; completeness: number; needsReview: boolean };
  deploymentGuides: { environment: EnvironmentKind; completeness: number; hasRollback: boolean; needsReview: boolean }[];
  environments: { kind: EnvironmentKind; baseUrl: string | null }[];
  lastDeployment: { id: string; environment: EnvironmentKind; version: string; deployedAt: string; result: DeploymentResult } | null;
};

export type MobileRelease = {
  id: string;
  mobileAppId: string;
  versionName: string;
  versionCode: number;
  buildUrl: string | null;
  stage: ReleaseStage;
  releaseNotes: string | null;
  submittedAt: string | null;
  releasedAt: string | null;
  notes: string | null;
  updatedAt: string;
  app?: { id: string; appName: string; platform: MobilePlatform; packageId: string; projectId: string; project: ProjectRef };
  deployments?: { id: string; environment: EnvironmentKind; deployedAt: string; result: DeploymentResult }[];
};
export type ReleaseInput = Partial<Pick<MobileRelease, "versionName" | "versionCode" | "buildUrl" | "stage" | "releaseNotes" | "submittedAt" | "releasedAt" | "notes">>;

export const APP_TEXT_FIELDS = [
  "storeAppId",
  "developerAccountReference",
  "accountEmail",
  "signingConfigReference",
  "uploadKeyReference",
  "keystoreBackupReference",
  "certificateReference",
  "provisioningProfileReference",
  "testflightNotes",
  "privacyPolicyUrl",
  "storeListingUrl",
  "screenshotsLocation",
  "dataSafetyStatus",
  "reviewStatus",
  "productionStatus",
  "buildLocation",
  "notes",
] as const;
export type AppTextField = (typeof APP_TEXT_FIELDS)[number];

export type MobileApp = {
  id: string;
  projectId: string;
  platform: MobilePlatform;
  appName: string;
  packageId: string;
  project: ProjectRef;
  latestRelease: MobileRelease | null;
  _count: { releases: number };
} & Record<AppTextField, string | null>;
export type AppInput = Partial<Pick<MobileApp, "platform" | "appName" | "packageId"> & Record<AppTextField, string | null>>;

const json = (body: unknown) => ({ body: JSON.stringify(body) });
const query = (params: Record<string, string | number | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
};

export const deliveryApi = {
  environments: (projectId: string) => apiFetch<Environment[]>(`/projects/${projectId}/environments`),
  saveEnvironment: (projectId: string, kind: EnvironmentKind, body: EnvironmentInput) => apiFetch<Environment[]>(`/projects/${projectId}/environments/${kind}`, { method: "PUT", ...json(body) }),
  removeEnvironment: (projectId: string, kind: EnvironmentKind) => apiFetch<void>(`/projects/${projectId}/environments/${kind}`, { method: "DELETE" }),
  buildGuide: (projectId: string) => apiFetch<BuildGuideResponse>(`/projects/${projectId}/build-guide`),
  saveBuildGuide: (projectId: string, body: BuildGuideInput) => apiFetch<BuildGuideResponse>(`/projects/${projectId}/build-guide`, { method: "PUT", ...json(body) }),
  deploymentGuides: (projectId: string) => apiFetch<DeploymentGuide[]>(`/projects/${projectId}/deployment-guides`),
  saveDeploymentGuide: (projectId: string, kind: EnvironmentKind, body: DeploymentGuideInput) => apiFetch<DeploymentGuide[]>(`/projects/${projectId}/deployment-guides/${kind}`, { method: "PUT", ...json(body) }),
  removeDeploymentGuide: (projectId: string, kind: EnvironmentKind) => apiFetch<void>(`/projects/${projectId}/deployment-guides/${kind}`, { method: "DELETE" }),
  guides: () => apiFetch<GuidesOverviewRow[]>("/guides"),
  deployments: (params: { projectId?: string; environment?: string; result?: string; limit?: number } = {}) => apiFetch<Deployment[]>(`/deployments${query(params)}`),
  createDeployment: (projectId: string, body: DeploymentInput) => apiFetch<Deployment>(`/projects/${projectId}/deployments`, { method: "POST", ...json(body) }),
  updateDeployment: (id: string, body: DeploymentInput) => apiFetch<Deployment>(`/deployments/${id}`, { method: "PATCH", ...json(body) }),
  removeDeployment: (id: string) => apiFetch<void>(`/deployments/${id}`, { method: "DELETE" }),
};

export const mobileApi = {
  apps: (params: { platform?: string; projectId?: string; search?: string } = {}) => apiFetch<MobileApp[]>(`/mobile-apps${query(params)}`),
  forProject: (projectId: string) => apiFetch<MobileApp[]>(`/projects/${projectId}/mobile-apps`),
  createApp: (projectId: string, body: AppInput) => apiFetch<MobileApp>(`/projects/${projectId}/mobile-apps`, { method: "POST", ...json(body) }),
  updateApp: (id: string, body: AppInput) => apiFetch<MobileApp>(`/mobile-apps/${id}`, { method: "PATCH", ...json(body) }),
  removeApp: (id: string) => apiFetch<void>(`/mobile-apps/${id}`, { method: "DELETE" }),
  releases: (appId: string) => apiFetch<MobileRelease[]>(`/mobile-apps/${appId}/releases`),
  allReleases: (params: { platform?: string; stage?: string; projectId?: string } = {}) => apiFetch<MobileRelease[]>(`/mobile-releases${query(params)}`),
  createRelease: (appId: string, body: ReleaseInput) => apiFetch<MobileRelease>(`/mobile-apps/${appId}/releases`, { method: "POST", ...json(body) }),
  updateRelease: (id: string, body: ReleaseInput) => apiFetch<MobileRelease>(`/mobile-releases/${id}`, { method: "PATCH", ...json(body) }),
  removeRelease: (id: string) => apiFetch<void>(`/mobile-releases/${id}`, { method: "DELETE" }),
};

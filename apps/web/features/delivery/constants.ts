export const ENVIRONMENTS = ["LOCAL", "DEVELOPMENT", "STAGING", "PRODUCTION"] as const;
export type EnvironmentKind = (typeof ENVIRONMENTS)[number];
export const ENVIRONMENT_LABELS: Record<EnvironmentKind, string> = { LOCAL: "Local", DEVELOPMENT: "Development", STAGING: "Staging", PRODUCTION: "Production" };

export const DEPLOYMENT_RESULTS = ["IN_PROGRESS", "SUCCESS", "PARTIAL", "FAILED", "ROLLED_BACK"] as const;
export type DeploymentResult = (typeof DEPLOYMENT_RESULTS)[number];
export const RESULT_LABELS: Record<DeploymentResult, string> = { IN_PROGRESS: "In progress", SUCCESS: "Success", PARTIAL: "Partial", FAILED: "Failed", ROLLED_BACK: "Rolled back" };
export const RESULT_TONES: Record<DeploymentResult, string> = {
  IN_PROGRESS: "bg-primary/10 text-primary",
  SUCCESS: "bg-success/10 text-success",
  PARTIAL: "bg-warning/15 text-warning",
  FAILED: "bg-danger/10 text-danger",
  ROLLED_BACK: "bg-muted text-muted-foreground",
};

export const PLATFORMS = ["ANDROID", "IOS"] as const;
export type MobilePlatform = (typeof PLATFORMS)[number];
export const PLATFORM_LABELS: Record<MobilePlatform, string> = { ANDROID: "Android", IOS: "iOS" };

export const RELEASE_STAGES = ["DEVELOPMENT_BUILD", "SIGNED_BUILD", "INTERNAL_TESTING", "CLOSED_TESTING", "OPEN_TESTING", "STORE_REVIEW", "PRODUCTION", "PUBLISHED", "REJECTED", "HALTED"] as const;
export type ReleaseStage = (typeof RELEASE_STAGES)[number];
export const STAGE_LABELS: Record<ReleaseStage, string> = {
  DEVELOPMENT_BUILD: "Development build",
  SIGNED_BUILD: "Signed build",
  INTERNAL_TESTING: "Internal testing",
  CLOSED_TESTING: "Closed testing",
  OPEN_TESTING: "Open testing",
  STORE_REVIEW: "Store review",
  PRODUCTION: "Production",
  PUBLISHED: "Published",
  REJECTED: "Rejected",
  HALTED: "Halted",
};
/** iOS uses TestFlight for testing tracks. */
export const stageLabel = (stage: ReleaseStage, platform?: MobilePlatform) =>
  platform === "IOS" && (stage === "INTERNAL_TESTING" || stage === "CLOSED_TESTING" || stage === "OPEN_TESTING") ? `TestFlight · ${STAGE_LABELS[stage].replace(" testing", "")}` : STAGE_LABELS[stage];
export const STAGE_TONES: Record<ReleaseStage, string> = {
  DEVELOPMENT_BUILD: "bg-muted text-muted-foreground",
  SIGNED_BUILD: "bg-muted text-foreground",
  INTERNAL_TESTING: "bg-primary/10 text-primary",
  CLOSED_TESTING: "bg-primary/10 text-primary",
  OPEN_TESTING: "bg-primary/10 text-primary",
  STORE_REVIEW: "bg-warning/15 text-warning",
  PRODUCTION: "bg-success/10 text-success",
  PUBLISHED: "bg-success/10 text-success",
  REJECTED: "bg-danger/10 text-danger",
  HALTED: "bg-danger/10 text-danger",
};

export const BUILD_GUIDE_SECTIONS = [
  { key: "runtime", label: "Runtime and versions", hint: "e.g. Node 22, pnpm 9, Flutter 3.24", rows: 1 },
  { key: "prerequisites", label: "Prerequisites", rows: 3 },
  { key: "dependencyInstallation", label: "Dependency installation", rows: 3 },
  { key: "buildCommands", label: "Build commands", rows: 4 },
  { key: "buildOutput", label: "Build output", hint: "Where the artefacts end up", rows: 2 },
  { key: "configurationRequirements", label: "Configuration requirements", hint: "Variable names and where values live — never the values", rows: 3 },
  { key: "testingCommands", label: "Testing commands", rows: 3 },
  { key: "troubleshooting", label: "Troubleshooting", rows: 4 },
] as const;

export const DEPLOYMENT_GUIDE_SECTIONS = [
  { key: "deploymentMethod", label: "Deployment method", hint: "e.g. GitHub Actions → Docker on VPS", rows: 1 },
  { key: "configurationReferences", label: "Configuration references", hint: "Vault items and variable names only", rows: 3 },
  { key: "deploymentSteps", label: "Deployment steps", rows: 6 },
  { key: "verificationSteps", label: "Verification steps", rows: 4 },
  { key: "rollbackSteps", label: "Rollback steps", rows: 4 },
  { key: "monitoringChecks", label: "Monitoring checks", rows: 3 },
] as const;

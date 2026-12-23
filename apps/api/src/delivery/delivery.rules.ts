import type { MobilePlatform, ReleaseStage } from "@prisma/client";

/** Android applicationId: two or more dot-separated segments, each starting with a letter. */
export const ANDROID_PACKAGE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
/** iOS bundle identifier: reverse-DNS, letters, digits, hyphens and dots. */
export const IOS_BUNDLE = /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+$/;

export function packageIdError(platform: MobilePlatform, packageId: string): string | null {
  if (packageId.length > 255) return "is too long";
  if (platform === "ANDROID" && !ANDROID_PACKAGE.test(packageId)) return "must be an Android package name such as com.company.app (letters, digits and underscores; each part starts with a letter)";
  if (platform === "IOS" && !IOS_BUNDLE.test(packageId)) return "must be an iOS bundle identifier such as com.company.app (letters, digits, hyphens and dots)";
  return null;
}

/** Release pipeline order (PRD §3.12). REJECTED and HALTED are side states. */
export const STAGE_ORDER: ReleaseStage[] = ["DEVELOPMENT_BUILD", "SIGNED_BUILD", "INTERNAL_TESTING", "CLOSED_TESTING", "OPEN_TESTING", "STORE_REVIEW", "PRODUCTION", "PUBLISHED"];
export const SUBMITTED_STAGES = new Set<ReleaseStage>(["STORE_REVIEW", "PRODUCTION", "PUBLISHED", "REJECTED"]);
export const RELEASED_STAGES = new Set<ReleaseStage>(["PRODUCTION", "PUBLISHED"]);

/** Fills submitted/released timestamps the first time a release reaches those stages. */
export function stageTimestamps(stage: ReleaseStage, current: { submittedAt: Date | null; releasedAt: Date | null }, now = new Date()) {
  return {
    submittedAt: current.submittedAt ?? (SUBMITTED_STAGES.has(stage) ? now : null),
    releasedAt: current.releasedAt ?? (RELEASED_STAGES.has(stage) ? now : null),
  };
}

export const BUILD_GUIDE_FIELDS = ["runtime", "prerequisites", "dependencyInstallation", "buildCommands", "buildOutput", "configurationRequirements", "testingCommands", "troubleshooting"] as const;
export const DEPLOYMENT_GUIDE_FIELDS = ["deploymentMethod", "configurationReferences", "deploymentSteps", "verificationSteps", "rollbackSteps", "monitoringChecks"] as const;

/** Share of guide fields with content, 0–100. */
export function guideCompleteness(guide: Record<string, unknown> | null, fields: readonly string[]): number {
  if (!guide) return 0;
  const filled = fields.filter((field) => typeof guide[field] === "string" && (guide[field] as string).trim().length > 0).length;
  return Math.round((filled / fields.length) * 100);
}

/** A guide not reviewed for this many days is flagged. */
export const REVIEW_AFTER_DAYS = 180;

export function needsReview(lastReviewedAt: Date | null, now = new Date()): boolean {
  return !lastReviewedAt || now.getTime() - lastReviewedAt.getTime() > REVIEW_AFTER_DAYS * 86_400_000;
}

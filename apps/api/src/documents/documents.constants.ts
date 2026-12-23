import type { DocumentCategory, ProjectType } from "@prisma/client";

/** Labels and the export folder for each category (PRD §3.3 suggested structure). */
export const CATEGORY_INFO: Record<DocumentCategory, { label: string; folder: string; defaultFile: string }> = {
  README: { label: "README", folder: "", defaultFile: "README" },
  BUSINESS_REQUIREMENTS: { label: "Business requirements", folder: "docs", defaultFile: "business-requirements" },
  FUNCTIONAL_REQUIREMENTS: { label: "Functional requirements", folder: "docs", defaultFile: "requirements" },
  TECHNICAL_ARCHITECTURE: { label: "Technical architecture", folder: "docs", defaultFile: "architecture" },
  DATABASE_DESIGN: { label: "Database design", folder: "docs", defaultFile: "database-schema" },
  API_DOCUMENTATION: { label: "API documentation", folder: "docs", defaultFile: "api-documentation" },
  DEVELOPMENT_GUIDE: { label: "Development guide", folder: "docs", defaultFile: "development-guide" },
  CODING_STANDARDS: { label: "Coding standards", folder: "docs", defaultFile: "coding-standards" },
  BUILD_GUIDE: { label: "Build guide", folder: "docs", defaultFile: "build-guide" },
  DEPLOYMENT_GUIDE: { label: "Deployment guide", folder: "deployment", defaultFile: "deployment-guide" },
  ROLLBACK_GUIDE: { label: "Rollback guide", folder: "deployment", defaultFile: "rollback" },
  HOSTING_DETAILS: { label: "Hosting details", folder: "docs", defaultFile: "hosting-details" },
  ENVIRONMENT_SETUP: { label: "Environment setup", folder: "docs", defaultFile: "environment-setup" },
  TESTING_GUIDE: { label: "Testing guide", folder: "docs", defaultFile: "testing-guide" },
  MOBILE_PUBLISHING_GUIDE: { label: "Mobile publishing guide", folder: "docs", defaultFile: "mobile-publishing-guide" },
  OPERATIONS_MAINTENANCE: { label: "Operations and maintenance", folder: "docs", defaultFile: "operations" },
  RELEASE_NOTES: { label: "Release notes", folder: "docs", defaultFile: "release-notes" },
  TROUBLESHOOTING: { label: "Troubleshooting", folder: "docs", defaultFile: "troubleshooting" },
  OTHER: { label: "Other", folder: "docs", defaultFile: "document" },
};

/** The 21 standard README sections (PRD §3.3), in order. */
export const README_SECTIONS = [
  "Project overview",
  "Business objectives",
  "Key features",
  "Technology stack",
  "System architecture",
  "Repository structure",
  "Prerequisites",
  "Local installation",
  "Development setup",
  "Environment configuration",
  "Build instructions",
  "Testing instructions",
  "Deployment instructions",
  "Hosting and infrastructure",
  "API documentation",
  "Database information",
  "Release history",
  "Known issues",
  "Troubleshooting",
  "Roadmap",
  "Important links",
] as const;

/**
 * Categories a project's documentation is expected to cover. Requirements count
 * when either business or functional requirements exist. Mobile projects also
 * need a publishing guide; websites skip API and database documents.
 */
export type ExpectedItem = { key: string; label: string; categories: DocumentCategory[] };

export function expectedDocumentation(projectType: ProjectType): ExpectedItem[] {
  const items: ExpectedItem[] = [
    { key: "README", label: "README", categories: ["README"] },
    { key: "REQUIREMENTS", label: "Requirements", categories: ["FUNCTIONAL_REQUIREMENTS", "BUSINESS_REQUIREMENTS"] },
    { key: "TECHNICAL_ARCHITECTURE", label: "Technical architecture", categories: ["TECHNICAL_ARCHITECTURE"] },
    { key: "DATABASE_DESIGN", label: "Database design", categories: ["DATABASE_DESIGN"] },
    { key: "API_DOCUMENTATION", label: "API documentation", categories: ["API_DOCUMENTATION"] },
    { key: "DEVELOPMENT_GUIDE", label: "Development guide", categories: ["DEVELOPMENT_GUIDE"] },
    { key: "ENVIRONMENT_SETUP", label: "Environment setup", categories: ["ENVIRONMENT_SETUP"] },
    { key: "BUILD_GUIDE", label: "Build guide", categories: ["BUILD_GUIDE"] },
    { key: "TESTING_GUIDE", label: "Testing guide", categories: ["TESTING_GUIDE"] },
    { key: "DEPLOYMENT_GUIDE", label: "Deployment guide", categories: ["DEPLOYMENT_GUIDE"] },
    { key: "ROLLBACK_GUIDE", label: "Rollback guide", categories: ["ROLLBACK_GUIDE"] },
    { key: "HOSTING_DETAILS", label: "Hosting details", categories: ["HOSTING_DETAILS"] },
    { key: "RELEASE_NOTES", label: "Release notes", categories: ["RELEASE_NOTES"] },
  ];
  if (projectType === "WEBSITE") {
    return items.filter((item) => item.key !== "API_DOCUMENTATION" && item.key !== "DATABASE_DESIGN");
  }
  if (projectType === "MOBILE_APPLICATION") {
    items.push({ key: "MOBILE_PUBLISHING_GUIDE", label: "Mobile publishing guide", categories: ["MOBILE_PUBLISHING_GUIDE"] });
  }
  return items;
}

/** Placeholder lines in templates start with this, so completeness can ignore them. */
export const TODO_MARKER = "> TODO:";
/** Standing guidance in templates; also ignored by completeness. */
export const NOTE_MARKER = "> Note:";

export const MAX_MARKDOWN_LENGTH = 1_000_000;

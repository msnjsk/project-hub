/** Mirrors the API's DocumentCategory enum and labels (PRD §3.3). */
export const DOCUMENT_CATEGORIES = [
  "README",
  "BUSINESS_REQUIREMENTS",
  "FUNCTIONAL_REQUIREMENTS",
  "TECHNICAL_ARCHITECTURE",
  "DATABASE_DESIGN",
  "API_DOCUMENTATION",
  "DEVELOPMENT_GUIDE",
  "CODING_STANDARDS",
  "BUILD_GUIDE",
  "DEPLOYMENT_GUIDE",
  "ROLLBACK_GUIDE",
  "HOSTING_DETAILS",
  "ENVIRONMENT_SETUP",
  "TESTING_GUIDE",
  "MOBILE_PUBLISHING_GUIDE",
  "OPERATIONS_MAINTENANCE",
  "RELEASE_NOTES",
  "TROUBLESHOOTING",
  "OTHER",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  README: "README",
  BUSINESS_REQUIREMENTS: "Business requirements",
  FUNCTIONAL_REQUIREMENTS: "Functional requirements",
  TECHNICAL_ARCHITECTURE: "Technical architecture",
  DATABASE_DESIGN: "Database design",
  API_DOCUMENTATION: "API documentation",
  DEVELOPMENT_GUIDE: "Development guide",
  CODING_STANDARDS: "Coding standards",
  BUILD_GUIDE: "Build guide",
  DEPLOYMENT_GUIDE: "Deployment guide",
  ROLLBACK_GUIDE: "Rollback guide",
  HOSTING_DETAILS: "Hosting details",
  ENVIRONMENT_SETUP: "Environment setup",
  TESTING_GUIDE: "Testing guide",
  MOBILE_PUBLISHING_GUIDE: "Mobile publishing guide",
  OPERATIONS_MAINTENANCE: "Operations and maintenance",
  RELEASE_NOTES: "Release notes",
  TROUBLESHOOTING: "Troubleshooting",
  OTHER: "Other",
};

export type DocumentFormat = "MARKDOWN" | "PDF";

export const MAX_UPLOAD_MB = 20;

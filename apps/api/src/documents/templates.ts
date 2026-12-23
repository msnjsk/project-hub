import type { DocumentCategory, Project, ProjectTechnology } from "@prisma/client";

import { NOTE_MARKER, README_SECTIONS, TODO_MARKER } from "./documents.constants";

type ProjectForReadme = Pick<
  Project,
  "name" | "projectCode" | "description" | "businessObjective" | "repositoryUrl" | "productionUrl" | "stagingUrl" | "clientName" | "projectOwner"
> & { technologies: Pick<ProjectTechnology, "category" | "technologyName" | "version">[] };

const todo = (hint: string) => `${TODO_MARKER} ${hint}`;

/** Escapes characters that would break a Markdown table cell. */
const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

function technologyTable(technologies: ProjectForReadme["technologies"]): string {
  if (!technologies.length) return todo("List the frameworks, services and tools this project uses.");
  const rows = [...technologies]
    .sort((a, b) => a.category.localeCompare(b.category) || a.technologyName.localeCompare(b.technologyName))
    .map((tech) => `| ${cell(tech.category)} | ${cell(tech.technologyName)} | ${cell(tech.version ?? "")} |`);
  return ["| Category | Technology | Version |", "| --- | --- | --- |", ...rows].join("\n");
}

/**
 * A README with the 21 standard sections (PRD §3.3), pre-filled from the
 * project record. Sections it cannot fill carry a TODO line.
 */
export function readmeTemplate(project: ProjectForReadme): string {
  const links = [
    project.repositoryUrl && `- Repository: ${project.repositoryUrl}`,
    project.productionUrl && `- Production: ${project.productionUrl}`,
    project.stagingUrl && `- Staging: ${project.stagingUrl}`,
  ].filter(Boolean);

  const body: Record<(typeof README_SECTIONS)[number], string> = {
    "Project overview": [
      project.description ?? todo("Summarise what the project is and who uses it."),
      project.clientName || project.projectOwner
        ? `\n${[project.clientName && `**Client:** ${project.clientName}`, project.projectOwner && `**Owner:** ${project.projectOwner}`].filter(Boolean).join("  \n")}`
        : "",
    ].join(""),
    "Business objectives": project.businessObjective ?? todo("Describe the purpose and the expected outcome."),
    "Key features": todo("List the main features."),
    "Technology stack": technologyTable(project.technologies),
    "System architecture": todo("Describe the main components and how they communicate. Link the architecture document."),
    "Repository structure": todo("Show the top-level folders and what each contains."),
    Prerequisites: todo("List the tools and versions needed, e.g. Node.js 22, Docker."),
    "Local installation": project.repositoryUrl
      ? ["```sh", `git clone ${project.repositoryUrl}`, "```", "", todo("Add the install and first-run steps.")].join("\n")
      : todo("Add the clone, install and first-run steps."),
    "Development setup": todo("Explain how to run the project in development mode."),
    "Environment configuration": [
      todo("List each environment variable and what it is for."),
      "",
      `${NOTE_MARKER} Document variable **names** only. Keep real values in the password vault and out of this file and the repository; commit a \`.env.example\` with placeholders.`,
    ].join("\n"),
    "Build instructions": todo("Give the build commands and where the output goes."),
    "Testing instructions": todo("Give the commands for unit, integration and end-to-end tests."),
    "Deployment instructions": todo("Summarise the deployment steps and link the deployment guide."),
    "Hosting and infrastructure": [
      project.productionUrl ? `- Production: ${project.productionUrl}` : "",
      project.stagingUrl ? `- Staging: ${project.stagingUrl}` : "",
      todo("Name the hosting provider, services and where the configuration lives."),
    ]
      .filter(Boolean)
      .join("\n"),
    "API documentation": todo("Link the API reference, e.g. the OpenAPI document."),
    "Database information": todo("Name the database, how migrations run, and link the schema document."),
    "Release history": todo("List releases with dates, or link the release notes."),
    "Known issues": todo("List known problems and workarounds."),
    Troubleshooting: todo("List common errors and how to fix them."),
    Roadmap: todo("Summarise what is planned next."),
    "Important links": links.length ? links.join("\n") : todo("Add links to the repository, environments and dashboards."),
  };

  const sections = README_SECTIONS.map((title) => `## ${title}\n\n${body[title]}`);
  return [`# ${project.name}`, "", `\`${project.projectCode}\``, "", ...sections.flatMap((section) => [section, ""])].join("\n").trimEnd() + "\n";
}

/** Section headings for each category. Deployment and build headings follow PRD §3.11. */
const SKELETONS: Partial<Record<DocumentCategory, string[]>> = {
  BUSINESS_REQUIREMENTS: ["Background", "Business goals", "Stakeholders", "Scope", "Out of scope", "Success measures"],
  FUNCTIONAL_REQUIREMENTS: ["Overview", "User roles", "Functional requirements", "Acceptance criteria", "Out of scope", "Open questions"],
  TECHNICAL_ARCHITECTURE: [
    "Architecture overview",
    "Frontend architecture",
    "Backend architecture",
    "Database architecture",
    "API communication",
    "Authentication and authorization",
    "External integrations",
    "Infrastructure topology",
    "Data flow",
    "Deployment topology",
    "Technical decisions and trade-offs",
  ],
  DATABASE_DESIGN: ["Overview", "Entities and relationships", "Tables", "Indexes", "Migrations", "Backup and retention"],
  API_DOCUMENTATION: ["Overview", "Authentication", "Endpoints", "Errors", "Rate limits", "Versioning"],
  DEVELOPMENT_GUIDE: ["Getting started", "Project structure", "Workflow", "Branching and reviews", "Useful commands"],
  CODING_STANDARDS: ["Language and style", "Naming", "Testing", "Code review checklist"],
  BUILD_GUIDE: [
    "Runtime and version",
    "Prerequisites",
    "Dependency installation",
    "Build commands",
    "Build output location",
    "Configuration requirements",
    "Testing commands",
    "Troubleshooting notes",
  ],
  DEPLOYMENT_GUIDE: [
    "Target environment",
    "Hosting service",
    "Deployment method",
    "Required configuration references",
    "Deployment steps",
    "Verification steps",
    "Rollback steps",
    "Monitoring checks",
  ],
  ROLLBACK_GUIDE: ["When to roll back", "Preparation", "Rollback steps", "Data considerations", "Verification"],
  HOSTING_DETAILS: ["Provider and account", "Services", "Domains and DNS", "SSL certificates", "Backups", "Monitoring", "Renewals"],
  ENVIRONMENT_SETUP: ["Environments", "Environment variables (names only)", "Local setup", "Secrets handling"],
  TESTING_GUIDE: ["Test strategy", "Unit tests", "Integration tests", "End-to-end tests", "Test data"],
  MOBILE_PUBLISHING_GUIDE: ["Android: Google Play", "iOS: App Store", "Signing (references only)", "Release checklist", "Store review notes"],
  OPERATIONS_MAINTENANCE: ["Monitoring", "Routine tasks", "Incident response", "Backups and restore", "Contacts"],
  RELEASE_NOTES: ["Unreleased", "Releases"],
  TROUBLESHOOTING: ["Common problems", "Logs and diagnostics", "Escalation"],
};

/** A starting document for a category: its title and standard headings with TODO lines. */
export function categoryTemplate(category: DocumentCategory, title: string): string {
  const headings = SKELETONS[category];
  const parts = [`# ${title}`, ""];
  if (!headings) return [...parts, todo("Write this document."), ""].join("\n");
  for (const heading of headings) parts.push(`## ${heading}`, "", todo(`Describe ${heading.toLowerCase()}.`), "");
  if (category === "ENVIRONMENT_SETUP" || category === "DEPLOYMENT_GUIDE" || category === "MOBILE_PUBLISHING_GUIDE") {
    parts.push(`${NOTE_MARKER} Keep passwords, keys and signing files in the password vault. Refer to vault items by name here.`, "");
  }
  return parts.join("\n");
}

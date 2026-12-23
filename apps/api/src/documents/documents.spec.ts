import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { documentationCompleteness, hasMeaningfulContent, readmeCoverage } from "./completeness";
import { exportLayout, inspectUpload, safeFileName, snippetAround, titleFromFileName, UploadRejected } from "./document-files";
import { expectedDocumentation, README_SECTIONS } from "./documents.constants";
import { listDocumentsQuerySchema, updateDocumentSchema } from "./documents.schemas";
import { scanForSecrets } from "./secret-scan";
import { categoryTemplate, readmeTemplate } from "./templates";

// Fake credentials, assembled so this file itself does not look like it holds any.
const fake = {
  aws: "AKIA" + "Q".repeat(16),
  github: "ghp_" + "a1".repeat(18),
  privateKey: "-----BEGIN " + "RSA PRIVATE KEY-----",
  llm: "sk-" + "ant-" + "x9".repeat(20),
};

describe("secret scan", () => {
  it("finds common credential formats and reports kind and line only", () => {
    const text = ["# Setup", `aws = ${fake.aws}`, `token: ${fake.github}`, fake.privateKey, `key ${fake.llm}`].join("\n");
    const findings = scanForSecrets(text);
    assert.deepEqual(
      findings.map((f) => [f.kind, f.line]),
      [
        ["AWS access key", 2],
        ["GitHub token", 3],
        ["Private key", 4],
        ["LLM provider API key", 5],
      ],
    );
    assert.equal(findings.find((f) => f.kind === "Private key")?.blocking, true);
    assert.equal(findings.find((f) => f.kind === "AWS access key")?.blocking, false);
    assert.ok(!JSON.stringify(findings).includes(fake.aws), "findings never carry the value");
  });

  it("flags real-looking assignments and connection strings", () => {
    const findings = scanForSecrets(["DB_PASSWORD=Tr0ub4dor&3xyz", "postgres://app:s3cretPass@db:5432/app"].join("\n"));
    assert.deepEqual(findings.map((f) => f.line), [1, 2]);
  });

  it("ignores placeholders and vault references", () => {
    const text = [
      "DB_PASSWORD=<from vault>",
      "API_KEY=${API_KEY}",
      "password: changeme",
      "secret = your-secret-here",
      "client_secret: vault:hosting/prod-db",
      "postgres://app:${DB_PASSWORD}@db:5432/app",
      "Rotate the password every 90 days.",
    ].join("\n");
    assert.deepEqual(scanForSecrets(text), []);
  });
});

describe("README template and coverage", () => {
  const project = {
    name: "Gamma Portal",
    projectCode: "GP-001",
    description: "Customer self-service portal for Gamma clients.",
    businessObjective: "Cut support calls by letting customers manage accounts themselves.",
    repositoryUrl: "https://git.example.com/gamma/portal",
    productionUrl: "https://portal.example.com",
    stagingUrl: null,
    clientName: "Gamma Ltd",
    projectOwner: null,
    technologies: [
      { category: "Frontend", technologyName: "Next.js", version: "15" },
      { category: "Backend", technologyName: "NestJS", version: null },
    ],
  };

  it("has all 21 standard sections in order", () => {
    const readme = readmeTemplate(project);
    const headings = [...readme.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    assert.deepEqual(headings, [...README_SECTIONS]);
    assert.match(readme, /^# Gamma Portal/);
    assert.match(readme, /\| Backend \| NestJS \|  \|/);
    assert.match(readme, /git clone https:\/\/git\.example\.com\/gamma\/portal/);
  });

  it("counts only sections with real content", () => {
    const coverage = readmeCoverage(readmeTemplate(project));
    assert.equal(coverage.total, 21);
    assert.ok(coverage.filled.includes("Project overview"));
    assert.ok(coverage.filled.includes("Business objectives"));
    assert.ok(coverage.filled.includes("Technology stack"));
    assert.ok(coverage.filled.includes("Important links"));
    assert.ok(coverage.missing.includes("Key features"), "a TODO-only section is missing");
    assert.ok(coverage.missing.includes("Environment configuration"), "template guidance is not content");
  });

  it("does not leave the generated README full of secrets warnings", () => {
    assert.deepEqual(scanForSecrets(readmeTemplate(project)), []);
  });

  it("gives deployment guides the PRD deployment headings", () => {
    const doc = categoryTemplate("DEPLOYMENT_GUIDE", "Deployment guide");
    for (const heading of ["Target environment", "Deployment steps", "Verification steps", "Rollback steps", "Monitoring checks"]) {
      assert.match(doc, new RegExp(`^## ${heading}$`, "m"));
    }
    assert.equal(hasMeaningfulContent({ format: "MARKDOWN", content: doc }), false, "an untouched template is not complete");
  });
});

describe("documentation completeness", () => {
  const written = "This guide explains every step needed to deploy the portal to production safely.";

  it("scores by expected categories and treats either requirements type as enough", () => {
    const result = documentationCompleteness("WEB_APPLICATION", [
      { id: "1", title: "README", category: "README", format: "MARKDOWN", content: `# R\n\n${written}` },
      { id: "2", title: "Business", category: "BUSINESS_REQUIREMENTS", format: "MARKDOWN", content: written },
      { id: "3", title: "Deploy", category: "DEPLOYMENT_GUIDE", format: "MARKDOWN", content: categoryTemplate("DEPLOYMENT_GUIDE", "Deploy") },
      { id: "4", title: "Arch", category: "TECHNICAL_ARCHITECTURE", format: "PDF", content: null },
    ]);
    const status = Object.fromEntries(result.items.map((item) => [item.key, item.status]));
    assert.equal(status.README, "complete");
    assert.equal(status.REQUIREMENTS, "complete");
    assert.equal(status.TECHNICAL_ARCHITECTURE, "complete");
    assert.equal(status.DEPLOYMENT_GUIDE, "started");
    assert.equal(status.BUILD_GUIDE, "missing");
    assert.equal(result.complete, 3);
    assert.equal(result.score, Math.round((3 / result.total) * 100));
    assert.equal(result.readme?.documentId, "1");
  });

  it("expects a publishing guide for mobile apps and no API docs for websites", () => {
    assert.ok(expectedDocumentation("MOBILE_APPLICATION").some((item) => item.key === "MOBILE_PUBLISHING_GUIDE"));
    assert.ok(!expectedDocumentation("WEBSITE").some((item) => item.key === "API_DOCUMENTATION"));
  });
});

describe("uploads and files", () => {
  it("accepts UTF-8 Markdown, strips a BOM, and rejects binary or bad encodings", () => {
    const result = inspectUpload("guide.md", Buffer.from("\uFEFF# Guide\n", "utf8"));
    assert.deepEqual(result, { format: "MARKDOWN", text: "# Guide\n" });
    assert.throws(() => inspectUpload("guide.md", Buffer.from([0xff, 0xfe, 0x41])), UploadRejected);
    assert.throws(() => inspectUpload("guide.md", Buffer.from("a\u0000b")), UploadRejected);
    assert.throws(() => inspectUpload("guide.md", Buffer.alloc(0)), UploadRejected);
  });

  it("checks PDF magic bytes and refuses other types", () => {
    assert.deepEqual(inspectUpload("spec.PDF", Buffer.from("%PDF-1.7\n...")), { format: "PDF" });
    assert.throws(() => inspectUpload("spec.pdf", Buffer.from("<html>")), /not a valid PDF/);
    assert.throws(() => inspectUpload("run.exe", Buffer.from("MZ")), /Markdown \(\.md\) or PDF/);
    assert.throws(() => inspectUpload("notes.md.exe", Buffer.from("x")), UploadRejected);
  });

  it("derives titles and safe file names", () => {
    assert.equal(titleFromFileName("C:\\docs\\deployment-guide.md"), "Deployment guide");
    assert.equal(safeFileName('../../etc/"passwd"', "md"), "etc-passwd.md");
    assert.equal(safeFileName("Déploiement guide", "pdf"), "Deploiement-guide.pdf");
    assert.equal(safeFileName("///", "md"), "document.md");
  });

  it("lays out the export like a repository and avoids name clashes", () => {
    const layout = exportLayout([
      { id: "a", title: "README", category: "README", format: "MARKDOWN" },
      { id: "b", title: "Deployment guide", category: "DEPLOYMENT_GUIDE", format: "MARKDOWN" },
      { id: "c", title: "Staging deployment", category: "DEPLOYMENT_GUIDE", format: "MARKDOWN" },
      { id: "d", title: "Architecture", category: "TECHNICAL_ARCHITECTURE", format: "PDF" },
      { id: "e", title: "Notes", category: "OTHER", format: "MARKDOWN" },
      { id: "f", title: "Notes", category: "OTHER", format: "MARKDOWN" },
    ]);
    assert.deepEqual(Object.fromEntries(layout), {
      a: "README.md",
      b: "deployment/deployment-guide.md",
      c: "deployment/staging-deployment.md",
      d: "docs/architecture.pdf",
      e: "docs/notes.md",
      f: "docs/notes-2.md",
    });
  });

  it("builds search snippets around the match", () => {
    const text = "a ".repeat(100) + "Run the database migration before deploying. " + "b ".repeat(100);
    const snippet = snippetAround(text, "MIGRATION", 20)!;
    assert.match(snippet, /^….*migration.*…$/);
    assert.equal(snippetAround(text, "absent"), null);
  });
});

describe("document schemas", () => {
  it("needs a base version and at least one change", () => {
    assert.equal(updateDocumentSchema.safeParse({ title: "x" }).success, false);
    assert.equal(updateDocumentSchema.safeParse({ baseVersion: 1 }).success, false);
    assert.equal(updateDocumentSchema.safeParse({ baseVersion: 1, content: "# New" }).success, true);
  });

  it("parses comma-separated category filters and rejects unknown ones", () => {
    const parsed = listDocumentsQuerySchema.parse({ category: "README,BUILD_GUIDE" });
    assert.deepEqual(parsed.category, ["README", "BUILD_GUIDE"]);
    assert.equal(listDocumentsQuerySchema.safeParse({ category: "NOPE" }).success, false);
  });
});

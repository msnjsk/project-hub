import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { completedAtFor, labelOf, statusOnRestore } from "./projects.rules";
import { createProjectSchema, listProjectsQuerySchema, technologiesSchema, updateProjectSchema } from "./projects.schemas";

const base = { projectCode: "cph-001", name: "Project Hub", projectType: "WEB_APPLICATION" };

describe("project rules", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  const earlier = new Date("2026-06-01T00:00:00Z");

  it("sets completion when a project first goes live and keeps it afterwards", () => {
    assert.equal(completedAtFor("LIVE", { status: "TESTING", completedAt: null }, now), now);
    assert.equal(completedAtFor("MAINTENANCE", { status: "LIVE", completedAt: earlier }, now), earlier);
  });

  it("clears completion when a delivered project goes back into delivery work", () => {
    assert.equal(completedAtFor("IN_PROGRESS", { status: "LIVE", completedAt: earlier }, now), null);
  });

  it("keeps completion while on hold", () => {
    assert.equal(completedAtFor("ON_HOLD", { status: "LIVE", completedAt: earlier }, now), earlier);
  });

  it("restores to the status before archiving, or Planning when unknown", () => {
    assert.equal(statusOnRestore("TESTING"), "TESTING");
    assert.equal(statusOnRestore(null), "PLANNING");
    assert.equal(statusOnRestore("ARCHIVED"), "PLANNING");
  });

  it("labels enum values", () => assert.equal(labelOf("IN_PROGRESS"), "In Progress"));
});

describe("project validation", () => {
  it("upper-cases the code and applies defaults", () => {
    const parsed = createProjectSchema.parse(base);
    assert.equal(parsed.projectCode, "CPH-001");
    assert.equal(parsed.status, "DRAFT");
    assert.equal(parsed.health, "GREEN");
    assert.equal(parsed.priority, "MEDIUM");
    assert.deepEqual(parsed.technologies, []);
  });

  it("rejects bad codes, URLs and date order", () => {
    assert.equal(createProjectSchema.safeParse({ ...base, projectCode: "-bad" }).success, false);
    assert.equal(createProjectSchema.safeParse({ ...base, repositoryUrl: "javascript:alert(1)" }).success, false);
    assert.equal(
      createProjectSchema.safeParse({ ...base, startDate: "2026-05-01", targetDate: "2026-04-01" }).success,
      false,
    );
    assert.equal(createProjectSchema.safeParse({ ...base, startDate: "2026-02-31" }).success, false);
    assert.equal(createProjectSchema.safeParse({ ...base, startDate: "2028-02-29" }).success, true);
  });

  it("refuses to archive through a status edit", () => {
    assert.equal(createProjectSchema.safeParse({ ...base, status: "ARCHIVED" }).success, false);
    assert.equal(updateProjectSchema.safeParse({ status: "ARCHIVED" }).success, false);
  });

  it("turns empty strings into null and de-duplicates tags", () => {
    const parsed = createProjectSchema.parse({ ...base, clientName: "  ", tags: ["Web", "web", "api"] });
    assert.equal(parsed.clientName, null);
    assert.deepEqual(parsed.tags, ["web", "api"]);
  });

  it("rejects unknown fields and empty updates", () => {
    assert.equal(updateProjectSchema.safeParse({ createdById: "x" }).success, false);
    assert.equal(updateProjectSchema.safeParse({}).success, false);
  });

  it("rejects the same technology twice in one category", () => {
    const result = technologiesSchema.safeParse([
      { category: "Frontend", technologyName: "React" },
      { category: "frontend", technologyName: "react" },
    ]);
    assert.equal(result.success, false);
  });

  it("parses list filters from comma-separated query values", () => {
    const query = listProjectsQuerySchema.parse({ status: "LIVE,TESTING", page: "2" });
    assert.deepEqual(query.status, ["LIVE", "TESTING"]);
    assert.equal(query.page, 2);
    assert.equal(query.archived, "active");
    assert.equal(listProjectsQuerySchema.safeParse({ status: "NOPE" }).success, false);
  });
});

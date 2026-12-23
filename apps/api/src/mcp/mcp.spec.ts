import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { scanForSecrets } from "../documents/secret-scan";
import { bearerToken, createAccessToken, effectiveScope, hashAccessToken, tokenState, TOKEN_PREFIX } from "./access-token.rules";
import type { TokenPrincipal } from "./access-tokens.service";
import { coveredByGuides, documentProjectPrompt, gaps } from "./mcp.context";
import { buildHubServer, findProjectForRepo, refuseSecrets, type HubServices } from "./mcp.tools";

const WRITE_TOOLS = [
  "create_task", "update_task", "log_work", "record_deployment", "create_document", "update_document",
  "apply_standard_phases", "create_phase", "update_phase", "create_milestone", "update_milestone",
  "save_build_guide", "save_deployment_guide", "save_environment",
];
const CONTEXT_READ_TOOLS = ["get_project_context", "get_roadmap", "get_build_and_deploy"];

const principal = (scope: "READ" | "WRITE"): TokenPrincipal => ({
  user: { id: "00000000-0000-4000-8000-000000000001", name: "Test", email: "test@cph.invalid", role: "OWNER" },
  token: { id: "00000000-0000-4000-8000-000000000002", name: "laptop", scope },
});

const PROJECTS = [
  { id: "p1", projectCode: "CN-001", name: "Charge Near", status: "IN_PROGRESS", repositoryUrl: "https://github.com/acme/charge-near", archivedAt: null },
  { id: "p2", projectCode: "BS-001", name: "Billing_System", status: "LIVE", repositoryUrl: null, archivedAt: null },
];
const fakePrisma = { project: { findMany: async () => PROJECTS } } as unknown as HubServices["prisma"];

async function toolNames(scope: "READ" | "WRITE") {
  const server = buildHubServer(principal(scope), { prisma: fakePrisma } as HubServices);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "spec", version: "1.0.0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const { tools } = await client.listTools();
  const instructions = client.getInstructions();
  const prompts = client.getServerCapabilities()?.prompts ? (await client.listPrompts()).prompts.map((p) => p.name) : [];
  const prompt = prompts.includes("document_project") ? await client.getPrompt({ name: "document_project", arguments: { project: "CN-001" } }) : null;
  await client.close();
  return { names: tools.map((tool) => tool.name), instructions, prompts, prompt };
}

describe("access tokens", () => {
  it("creates prefixed random tokens and stores only a hash", () => {
    const a = createAccessToken();
    const b = createAccessToken();
    assert.ok(a.token.startsWith(TOKEN_PREFIX));
    assert.notEqual(a.token, b.token);
    assert.equal(a.hash, hashAccessToken(a.token));
    assert.equal(a.hash.length, 64);
    assert.ok(!a.hash.includes(a.token.slice(TOKEN_PREFIX.length)));
    assert.ok(a.token.startsWith(a.prefix) && a.prefix.length < 16);
  });

  it("reads only well-formed bearer headers", () => {
    const { token } = createAccessToken();
    assert.equal(bearerToken(`Bearer ${token}`), token);
    assert.equal(bearerToken(`bearer ${token} `), token);
    assert.equal(bearerToken(token), null);
    assert.equal(bearerToken("Bearer some-other-token"), null);
    assert.equal(bearerToken(undefined), null);
  });

  it("limits viewers to read access, even with an older write token", () => {
    assert.equal(effectiveScope("WRITE", "OWNER"), "WRITE");
    assert.equal(effectiveScope("WRITE", "DEVELOPER"), "WRITE");
    assert.equal(effectiveScope("WRITE", "VIEWER"), "READ");
    assert.equal(effectiveScope("READ", "OWNER"), "READ");
  });

  it("knows revoked and expired tokens", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    assert.equal(tokenState({ revokedAt: null, expiresAt: null }, now), "ACTIVE");
    assert.equal(tokenState({ revokedAt: null, expiresAt: new Date("2026-12-23T00:00:00Z") }, now), "ACTIVE");
    assert.equal(tokenState({ revokedAt: null, expiresAt: new Date("2026-12-22T11:59:59Z") }, now), "EXPIRED");
    assert.equal(tokenState({ revokedAt: now, expiresAt: null }, now), "REVOKED");
  });

  it("flags a hub token pasted into a document", () => {
    const { token } = createAccessToken();
    assert.ok(scanForSecrets(`Use ${token} for the hub`).some((hit) => hit.kind === "Project Hub access token"));
  });
});

describe("MCP tools", () => {
  it("gives read tokens only the read tools", async () => {
    const { names, instructions } = await toolNames("READ");
    assert.ok(names.includes("find_project_for_repo") && names.includes("get_project") && names.includes("upcoming_renewals"));
    for (const tool of WRITE_TOOLS) assert.ok(!names.includes(tool), `${tool} should need a write token`);
    for (const tool of CONTEXT_READ_TOOLS) assert.ok(names.includes(tool), `${tool} missing`);
    assert.match(instructions ?? "", /find_project_for_repo/);
    assert.match(instructions ?? "", /get_project_context/);
  });

  it("gives write tokens the write tools too", async () => {
    const { names } = await toolNames("WRITE");
    for (const tool of WRITE_TOOLS) assert.ok(names.includes(tool), `${tool} missing`);
  });

  it("offers the document_project prompt to write tokens only", async () => {
    assert.deepEqual((await toolNames("READ")).prompts, []);
    const { prompts, prompt } = await toolNames("WRITE");
    assert.deepEqual(prompts, ["document_project"]);
    const text = prompt?.messages[0]?.content.type === "text" ? prompt.messages[0].content.text : "";
    assert.match(text, /\*\*CN-001\*\*/);
  });

  it("document prompt plans first, waits for approval and keeps secrets out", () => {
    const text = documentProjectPrompt();
    assert.match(text, /find_project_for_repo/);
    assert.match(text, /STOP and wait/);
    assert.match(text, /Do NOT open \.env files/);
    assert.ok(text.indexOf("Propose a plan") < text.indexOf("Write to the hub"));
    assert.match(text, /Review before relying on it/);
  });

  it("lists what an empty project is missing", () => {
    const missing = gaps({
      record: { description: null, businessObjective: null, repositoryUrl: null, targetDate: null, technologies: [] },
      completeness: { items: [{ key: "REQUIREMENTS", label: "Requirements", status: "missing" }, { key: "README", label: "README", status: "complete" }] },
      plan: { phases: [], milestones: [] },
      taskTotal: 0,
      delivery: { buildGuide: null, deploymentGuides: [{ environment: "STAGING", hasRollback: false } as never], environments: [] },
    });
    for (const expected of ["Repository URL", "Document: Requirements", "apply_standard_phases", "create_milestone", "create_task", "save_build_guide", "Production deployment guide", "STAGING deployment guide has no rollback", "save_environment"]) {
      assert.ok(missing.some((item) => item.includes(expected)), expected);
    }
    assert.ok(!missing.some((item) => item.startsWith("Document: README")));
  });

  it("does not ask for documents the structured guides already cover", () => {
    const guide = (fields: Record<string, string | null>) => ({ runtime: null, prerequisites: null, dependencyInstallation: null, buildCommands: null, buildOutput: null, configurationRequirements: null, testingCommands: null, troubleshooting: null, lastReviewedAt: null, completeness: 50, needsReview: false, ...fields });
    const delivery = {
      buildGuide: guide({ buildCommands: "npm run build", testingCommands: "npm test", configurationRequirements: "DATABASE_URL" }),
      deploymentGuides: [{ environment: "PRODUCTION", deploymentSteps: "Push to main", hasRollback: true } as never],
      environments: [{ kind: "PRODUCTION" } as never],
    };
    assert.deepEqual([...coveredByGuides(delivery)].sort(), ["BUILD_GUIDE", "DEPLOYMENT_GUIDE", "ENVIRONMENT_SETUP", "ROLLBACK_GUIDE", "TESTING_GUIDE"]);
    assert.equal(coveredByGuides({ buildGuide: null, deploymentGuides: [], environments: [] }).size, 0);
    const items = ["BUILD_GUIDE", "DEPLOYMENT_GUIDE", "RELEASE_NOTES"].map((key) => ({ key, label: key, status: "missing" }));
    const missing = gaps({ record: { description: "x", businessObjective: "x", repositoryUrl: "x", targetDate: new Date(), technologies: [1] }, completeness: { items }, plan: { phases: [1], milestones: [1] }, taskTotal: 1, delivery: delivery as never });
    assert.deepEqual(missing.filter((item) => item.startsWith("Document:")), ["Document: RELEASE_NOTES (missing; create_document or update_document)"]);
  });

  it("matches a repository by remote URL in any form, then by folder name", async () => {
    const hub = { prisma: fakePrisma };
    for (const remote of ["git@github.com:acme/charge-near.git", "https://user:pw@github.com/acme/Charge-Near.git", "https://github.com/acme/charge-near/"]) {
      const result = await findProjectForRepo(hub, remote);
      assert.deepEqual(result.matches.map((m) => [m.projectCode, m.matchedBy]), [["CN-001", "repositoryUrl"]], remote);
    }
    const byFolder = await findProjectForRepo(hub, "https://github.com/acme/unknown", "billing-system");
    assert.deepEqual(byFolder.matches.map((m) => m.projectCode), ["BS-001"]);
    const none = await findProjectForRepo(hub, undefined, "something-else");
    assert.equal(none.matches.length, 0);
    assert.ok(none.hint);
  });

  it("refuses secrets in free text without echoing them", () => {
    assert.doesNotThrow(() => refuseSecrets({ summary: "Fixed the password reset email", notes: undefined }));
    const leaked = "ghp_" + "a".repeat(36);
    assert.throws(
      () => refuseSecrets({ notes: `token is ${leaked}` }),
      (error: Error) => error.message.includes("notes (GitHub token") && !error.message.includes(leaked),
    );
  });
});

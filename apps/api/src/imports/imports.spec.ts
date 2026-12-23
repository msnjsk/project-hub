import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { GithubClient, parseGithubSource } from "./github.client";
import {
  buildCandidate,
  cleanVersion,
  descriptionFromReadme,
  detectTechnologies,
  displayName,
  guessProjectType,
  remoteFromGitConfig,
  repositoryUrlFromRemote,
  suggestCode,
  type RawProject,
} from "./import.rules";
import { importProjectsSchema, localAnalyseSchema } from "./imports.schemas";
import { comparableUrl } from "./imports.service";

const raw = (overrides: Partial<RawProject>): RawProject => ({
  key: "k",
  name: "demo",
  files: {},
  rootEntries: [],
  readme: null,
  repositoryUrl: null,
  homepage: null,
  description: null,
  topics: [],
  language: null,
  ...overrides,
});

const names = (items: { technologyName: string }[]) => items.map((item) => item.technologyName);

describe("import stack detection", () => {
  it("reads frameworks and versions from package.json", () => {
    const pkg = JSON.stringify({
      dependencies: { next: "^15.1.0", react: "19.0.0", "@prisma/client": "~6.2.1", pg: "8" },
      devDependencies: { typescript: "^5.7.2", tailwindcss: "latest", vitest: "^2.1.0" },
      engines: { node: ">=22" },
    });
    const techs = detectTechnologies(raw({ files: { "package.json": pkg }, rootEntries: ["package.json", "Dockerfile"] }));
    const next = techs.find((tech) => tech.technologyName === "Next.js");
    assert.deepEqual(next, { category: "Frontend", technologyName: "Next.js", version: "15.1.0" });
    assert.equal(techs.find((tech) => tech.technologyName === "Tailwind CSS")?.version, null);
    assert.equal(techs.find((tech) => tech.technologyName === "Node.js")?.version, "22");
    for (const name of ["React", "Prisma", "PostgreSQL", "TypeScript", "Vitest", "Docker"]) assert.ok(names(techs).includes(name), name);
    assert.equal(guessProjectType(techs, raw({})), "WEB_APPLICATION");
  });

  it("recognises mobile, API, embedded and static projects", () => {
    const flutter = detectTechnologies(raw({ files: { "pubspec.yaml": "environment:\n  sdk: '>=3.3.0 <4.0.0'\n  flutter: 3.19.0\n" }, rootEntries: ["ios", "android"] }));
    assert.deepEqual(names(flutter).sort(), ["Dart", "Flutter", "iOS"].sort());
    assert.equal(flutter.find((tech) => tech.technologyName === "Dart")?.version, "3.3.0");
    assert.equal(guessProjectType(flutter, raw({})), "MOBILE_APPLICATION");

    const api = detectTechnologies(raw({ files: { "requirements.txt": "fastapi==0.110.0\nuvicorn\npsycopg2-binary>=2.9\n" } }));
    assert.ok(names(api).includes("FastAPI"));
    assert.equal(api.find((tech) => tech.technologyName === "FastAPI")?.version, "0.110.0");
    assert.equal(guessProjectType(api, raw({})), "API_SERVICE");

    const go = detectTechnologies(raw({ files: { "go.mod": "module x\n\ngo 1.22\n\nrequire github.com/gin-gonic/gin v1.9.1\n" } }));
    assert.deepEqual(go.map((tech) => [tech.technologyName, tech.version]), [["Go", "1.22"], ["Gin", null]]);

    const iot = detectTechnologies(raw({ files: { "platformio.ini": "[env:esp32]" } }));
    assert.equal(guessProjectType(iot, raw({})), "IOT_EMBEDDED");
    assert.equal(guessProjectType([], raw({ rootEntries: ["index.html", "style.css"] })), "WEBSITE");
    assert.equal(guessProjectType([], raw({})), "OTHER");
  });

  it("falls back to GitHub's language and ignores bad manifests", () => {
    assert.deepEqual(detectTechnologies(raw({ files: { "package.json": "{not json" }, language: "Shell" })), [
      { category: "Other", technologyName: "Shell", version: null },
    ]);
    assert.equal(cleanVersion("workspace:*"), null);
    assert.equal(cleanVersion("v1.2.3-beta.1"), "1.2.3-beta.1");
  });
});

describe("import remotes and names", () => {
  it("turns git remotes into browsable URLs and strips credentials", () => {
    assert.equal(repositoryUrlFromRemote("git@github.com:acme/shop.git"), "https://github.com/acme/shop");
    assert.equal(repositoryUrlFromRemote("ssh://git@gitlab.com:2222/team/app.git"), "https://gitlab.com/team/app");
    assert.equal(repositoryUrlFromRemote("https://user:ghp_secretvalue@github.com/acme/shop.git"), "https://github.com/acme/shop");
    assert.equal(repositoryUrlFromRemote("/srv/git/local.git"), null);
    assert.equal(repositoryUrlFromRemote("file:///srv/git/local.git"), null);
    const config = '[core]\n\tbare = false\n[remote "upstream"]\n\turl = https://github.com/up/x\n[remote "origin"]\n\turl = https://tok:en@github.com/me/x.git\n';
    assert.equal(remoteFromGitConfig(config), "https://github.com/me/x");
    assert.equal(comparableUrl("https://www.GitHub.com/Me/X.git/"), "github.com/me/x");
  });

  it("suggests readable names, free codes and a description", () => {
    assert.equal(displayName("ad-guide_portal"), "Ad Guide Portal");
    assert.equal(displayName("MyApp"), "MyApp");
    const taken = new Set(["AGP-001"]);
    assert.equal(suggestCode("Ad Guide Portal", taken), "AGP-002");
    assert.equal(suggestCode("billing", new Set()), "BIL-001");
    assert.equal(
      descriptionFromReadme("# Title\n\n[![build](x)](y)\n\nA tool that tracks [every](http://x) project in one place.\n"),
      "A tool that tracks every project in one place.",
    );
  });

  it("builds a candidate with repository, tags and unique codes", () => {
    const taken = new Set<string>();
    const pkg = JSON.stringify({ name: "@acme/shop", description: "Online shop", keywords: ["E-Commerce", "Shop"], dependencies: { vue: "3.4.0" } });
    const first = buildCandidate(raw({ name: "shop", files: { "package.json": pkg }, repositoryUrl: "git@github.com:acme/shop.git", topics: ["vue"] }), taken);
    const second = buildCandidate(raw({ name: "Shop" }), taken);
    assert.equal(first.suggestedCode, "SHO-001");
    assert.equal(second.suggestedCode, "SHO-002");
    assert.equal(first.description, "Online shop");
    assert.equal(first.repositoryUrl, "https://github.com/acme/shop");
    assert.deepEqual(first.tags, ["vue", "e-commerce", "shop"]);
    assert.ok(second.warnings.some((warning) => warning.includes("No technology")));
  });
});

describe("import inputs", () => {
  it("parses GitHub sources and refuses other hosts", () => {
    assert.deepEqual(parseGithubSource("octocat"), { owner: "octocat", repo: null });
    assert.deepEqual(parseGithubSource("https://github.com/octocat/Hello-World.git"), { owner: "octocat", repo: "Hello-World" });
    assert.deepEqual(parseGithubSource("git@github.com:octocat/x"), { owner: "octocat", repo: "x" });
    assert.throws(() => parseGithubSource("https://evil.example/octocat"));
    assert.throws(() => parseGithubSource("../etc"));
  });

  it("only accepts metadata files from the folder scanner", () => {
    const ok = localAnalyseSchema.safeParse({ folders: [{ key: "a", name: "a", files: { "package.json": "{}", "android/app/build.gradle": "" } }] });
    assert.ok(ok.success);
    const env = localAnalyseSchema.safeParse({ folders: [{ key: "a", name: "a", files: { ".env": "SECRET=1" } }] });
    assert.equal(env.success, false);
  });

  it("refuses duplicate codes within one import", () => {
    const item = { key: "a", projectCode: "abc-001", name: "A", projectType: "OTHER" };
    const result = importProjectsSchema.safeParse({ source: "local", items: [item, { ...item, key: "b", name: "B" }] });
    assert.equal(result.success, false);
  });

  it("reports GitHub's rate limit clearly", async () => {
    const fetcher = (async () =>
      new Response("{}", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 600) } })) as typeof fetch;
    await assert.rejects(new GithubClient(undefined, fetcher).listRepos("octocat"), (error: Error & { getStatus(): number }) => {
      assert.equal(error.getStatus(), 429);
      assert.match(error.message, /rate limit/);
      assert.match(error.message, /GITHUB_TOKEN/);
      return true;
    });
  });

  it("reads one repository's metadata through the API only", async () => {
    const requested: string[] = [];
    const fetcher = (async (url: string) => {
      requested.push(url);
      const path = new URL(url).pathname;
      if (path === "/repos/acme/app") {
        return Response.json({ full_name: "acme/app", name: "app", owner: { login: "acme" }, description: "An app", html_url: "https://github.com/acme/app", homepage: "", language: "TypeScript", topics: ["saas"], private: false, fork: false, archived: false, default_branch: "main", pushed_at: null, stargazers_count: 1 });
      }
      if (path === "/repos/acme/app/contents") return Response.json([{ name: "package.json", type: "file" }, { name: "README.md", type: "file" }, { name: "src", type: "dir" }]);
      if (path === "/repos/acme/app/contents/package.json") return new Response(JSON.stringify({ dependencies: { react: "18.2.0" } }));
      if (path === "/repos/acme/app/contents/README.md") return new Response("# App\n\nDoes things for people.\n");
      return new Response("", { status: 404 });
    }) as unknown as typeof fetch;
    const result = await new GithubClient(undefined, fetcher).readRepo("acme/app", "acme/app");
    assert.ok(requested.every((url) => url.startsWith("https://api.github.com/")));
    assert.deepEqual(Object.keys(result.files), ["package.json"]);
    assert.equal(result.readme?.name, "README.md");
    const candidate = buildCandidate(result, new Set());
    assert.equal(candidate.projectType, "SAAS_PRODUCT");
    assert.equal(candidate.description, "An app");
    assert.deepEqual(candidate.tags, ["saas"]);
  });
});

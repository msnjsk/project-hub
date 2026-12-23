import type { ProjectType } from "@prisma/client";

/**
 * Pure rules that turn a project's metadata files (package.json, pubspec.yaml,
 * go.mod, …) into a project candidate. The same rules serve folders scanned in
 * the browser and repositories read from GitHub, so both imports agree.
 */

export type DetectedTechnology = { category: string; technologyName: string; version: string | null };

export type RawProject = {
  /** Client-side identifier, echoed back so the preview can match results. */
  key: string;
  /** Folder or repository name. */
  name: string;
  /** Metadata files by their path relative to the project root (e.g. "package.json", "android/build.gradle"). */
  files: Record<string, string>;
  /** Every file name seen at the project root, used for markers such as Dockerfile or *.csproj. */
  rootEntries: string[];
  readme: { name: string; content: string } | null;
  repositoryUrl: string | null;
  homepage: string | null;
  description: string | null;
  topics: string[];
  /** GitHub's primary language, when known. */
  language: string | null;
};

export type ProjectCandidate = {
  key: string;
  name: string;
  suggestedCode: string;
  projectType: ProjectType;
  description: string | null;
  repositoryUrl: string | null;
  productionUrl: string | null;
  tags: string[];
  technologies: DetectedTechnology[];
  readme: { name: string; content: string; truncated: boolean } | null;
  warnings: string[];
};

/** Files a scanner may read. Anything else (sources, env files, keys) is never sent. */
export const METADATA_FILES = [
  "package.json",
  "pubspec.yaml",
  "build.gradle",
  "build.gradle.kts",
  "settings.gradle",
  "settings.gradle.kts",
  "pom.xml",
  "go.mod",
  "Cargo.toml",
  "pyproject.toml",
  "requirements.txt",
  "Pipfile",
  "composer.json",
  "Gemfile",
  "platformio.ini",
  "app.json",
  "angular.json",
] as const;

/** Root entries that mark a folder as a project even without a manifest. */
export const PROJECT_MARKERS = [...METADATA_FILES, ".git", "index.html", "Dockerfile"] as const;

export const README_NAMES = /^readme(?:\.(?:md|markdown|txt))?$/i;
export const MAX_METADATA_FILE = 256 * 1024;
export const MAX_README = 200 * 1024;
/** Folders a scanner never descends into. */
export const SKIPPED_FOLDERS = new Set([
  "node_modules",
  ".git",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".turbo",
  ".cache",
  ".idea",
  ".vscode",
  ".gradle",
  ".dart_tool",
  ".venv",
  "venv",
  "__pycache__",
  "dist",
  "build",
  "out",
  "target",
  "vendor",
  "Pods",
  "coverage",
  "bin",
  "obj",
]);

type PackageRule = { match: string | RegExp; category: string; name: string };

/** npm packages worth listing in the technology inventory. First match per name wins. */
const NPM_RULES: PackageRule[] = [
  { match: "next", category: "Frontend", name: "Next.js" },
  { match: "nuxt", category: "Frontend", name: "Nuxt" },
  { match: "@remix-run/react", category: "Frontend", name: "Remix" },
  { match: "astro", category: "Frontend", name: "Astro" },
  { match: "@sveltejs/kit", category: "Frontend", name: "SvelteKit" },
  { match: "svelte", category: "Frontend", name: "Svelte" },
  { match: "@angular/core", category: "Frontend", name: "Angular" },
  { match: "vue", category: "Frontend", name: "Vue" },
  { match: "react", category: "Frontend", name: "React" },
  { match: "tailwindcss", category: "Frontend", name: "Tailwind CSS" },
  { match: "react-native", category: "Mobile", name: "React Native" },
  { match: "expo", category: "Mobile", name: "Expo" },
  { match: "@capacitor/core", category: "Mobile", name: "Capacitor" },
  { match: "@ionic/core", category: "Mobile", name: "Ionic" },
  { match: "electron", category: "Other", name: "Electron" },
  { match: "@nestjs/core", category: "Backend", name: "NestJS" },
  { match: "express", category: "Backend", name: "Express" },
  { match: "fastify", category: "Backend", name: "Fastify" },
  { match: "koa", category: "Backend", name: "Koa" },
  { match: "hono", category: "Backend", name: "Hono" },
  { match: "graphql", category: "Backend", name: "GraphQL" },
  { match: "socket.io", category: "Backend", name: "Socket.IO" },
  { match: /^@prisma\/client$|^prisma$/, category: "Database", name: "Prisma" },
  { match: "drizzle-orm", category: "Database", name: "Drizzle ORM" },
  { match: "typeorm", category: "Database", name: "TypeORM" },
  { match: "sequelize", category: "Database", name: "Sequelize" },
  { match: "mongoose", category: "Database", name: "MongoDB" },
  { match: "mongodb", category: "Database", name: "MongoDB" },
  { match: /^pg$|^postgres$/, category: "Database", name: "PostgreSQL" },
  { match: /^mysql2?$/, category: "Database", name: "MySQL" },
  { match: /^(?:better-)?sqlite3$/, category: "Database", name: "SQLite" },
  { match: /^redis$|^ioredis$/, category: "Database", name: "Redis" },
  { match: "@supabase/supabase-js", category: "Database", name: "Supabase" },
  { match: "firebase", category: "Database", name: "Firebase" },
  { match: "typescript", category: "Build", name: "TypeScript" },
  { match: "vite", category: "Build", name: "Vite" },
  { match: "webpack", category: "Build", name: "webpack" },
  { match: "vitest", category: "Testing", name: "Vitest" },
  { match: "jest", category: "Testing", name: "Jest" },
  { match: /^@playwright\/test$|^playwright$/, category: "Testing", name: "Playwright" },
  { match: "cypress", category: "Testing", name: "Cypress" },
];

const PYTHON_RULES: PackageRule[] = [
  { match: "django", category: "Backend", name: "Django" },
  { match: "flask", category: "Backend", name: "Flask" },
  { match: "fastapi", category: "Backend", name: "FastAPI" },
  { match: "sqlalchemy", category: "Database", name: "SQLAlchemy" },
  { match: /^psycopg2?(?:-binary)?$|^psycopg$/, category: "Database", name: "PostgreSQL" },
  { match: "pytest", category: "Testing", name: "pytest" },
];

const PHP_RULES: PackageRule[] = [
  { match: "laravel/framework", category: "Backend", name: "Laravel" },
  { match: /^symfony\/(?:framework-bundle|symfony)$/, category: "Backend", name: "Symfony" },
  { match: "phpunit/phpunit", category: "Testing", name: "PHPUnit" },
];

const MOBILE_NAMES = new Set(["React Native", "Expo", "Flutter", "Android", "Capacitor", "Ionic", "iOS"]);
const FRONTEND_NAMES = new Set(["Next.js", "Nuxt", "Remix", "Astro", "SvelteKit", "Svelte", "Angular", "Vue", "React"]);
const BACKEND_CATEGORY = "Backend";

/** "^15.1.0" -> "15.1.0"; ranges and tags that are not versions give null. */
export function cleanVersion(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = /^[\^~>=v\s]*(\d+(?:\.\d+){0,3}(?:-[0-9A-Za-z.]+)?)/.exec(raw.trim());
  return match ? match[1]!.slice(0, 50) : null;
}

function matches(rule: PackageRule, name: string) {
  return typeof rule.match === "string" ? rule.match === name.toLowerCase() : rule.match.test(name.toLowerCase());
}

class StackBuilder {
  private readonly items = new Map<string, DetectedTechnology>();
  add(category: string, technologyName: string, version: string | null = null) {
    const key = `${category.toLowerCase()}::${technologyName.toLowerCase()}`;
    const existing = this.items.get(key);
    if (existing) {
      if (!existing.version && version) existing.version = version;
      return;
    }
    this.items.set(key, { category, technologyName, version });
  }
  fromRules(rules: PackageRule[], packages: Record<string, string | null>) {
    for (const [name, version] of Object.entries(packages)) {
      const rule = rules.find((candidate) => matches(candidate, name));
      if (rule) this.add(rule.category, rule.name, version);
    }
  }
  has(name: string) {
    return [...this.items.values()].some((item) => item.technologyName === name);
  }
  list() {
    return [...this.items.values()].slice(0, 50);
  }
}

function parseJson(text: string | undefined): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function dependencyMap(...groups: unknown[]): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  for (const group of groups) {
    if (!group || typeof group !== "object") continue;
    for (const [name, version] of Object.entries(group as Record<string, unknown>)) {
      result[name] ??= cleanVersion(version);
    }
  }
  return result;
}

/** Package names from requirements.txt or the dependency lists in pyproject.toml / Pipfile. */
export function pythonPackages(text: string): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  const pattern = /^\s*["']?([A-Za-z][A-Za-z0-9_.-]*)(?:\[[^\]]*\])?\s*(?:(?:==|>=|~=|\^|=)\s*["']?v?(\d+(?:\.\d+){0,3}))?/gm;
  for (const match of text.matchAll(pattern)) {
    const name = match[1]!.toLowerCase();
    if (["python", "name", "version", "description", "requires", "build-backend", "packages", "readme"].includes(name)) continue;
    result[name] ??= match[2] ?? null;
  }
  return result;
}

/** Works out the technology inventory from the metadata files. */
export function detectTechnologies(raw: Pick<RawProject, "files" | "rootEntries" | "language">): DetectedTechnology[] {
  const stack = new StackBuilder();
  const files = raw.files;
  const entries = new Set(raw.rootEntries.map((entry) => entry.toLowerCase()));

  const pkg = parseJson(files["package.json"]);
  if (pkg) {
    const deps = dependencyMap(pkg.dependencies, pkg.devDependencies, pkg.peerDependencies);
    stack.fromRules(NPM_RULES, deps);
    const engines = pkg.engines as Record<string, unknown> | undefined;
    stack.add("Backend", "Node.js", cleanVersion(engines?.node));
  }
  if (files["angular.json"]) stack.add("Frontend", "Angular");

  const pubspec = files["pubspec.yaml"];
  if (pubspec) {
    const sdk = /^\s*sdk:\s*["']?[>=^~\s]*(\d+(?:\.\d+){0,2})/m.exec(pubspec);
    stack.add("Mobile", "Flutter", /^\s*flutter:\s*["']?[>=^~\s]*(\d+(?:\.\d+){0,2})/m.exec(pubspec)?.[1] ?? null);
    stack.add("Mobile", "Dart", sdk?.[1] ?? null);
    if (/^\s*firebase_core:/m.test(pubspec)) stack.add("Database", "Firebase");
  }

  const gradle = ["build.gradle", "build.gradle.kts", "app/build.gradle", "app/build.gradle.kts", "android/app/build.gradle", "android/app/build.gradle.kts"]
    .map((name) => files[name])
    .filter((text): text is string => Boolean(text))
    .join("\n");
  if (gradle) {
    if (/com\.android\.(?:application|library)/.test(gradle)) stack.add("Mobile", "Android");
    if (/kotlin/i.test(gradle)) stack.add("Backend", "Kotlin");
    if (/org\.springframework\.boot/.test(gradle)) stack.add("Backend", "Spring Boot");
    stack.add("Build", "Gradle");
  }

  const pom = files["pom.xml"];
  if (pom) {
    stack.add("Backend", "Java", /<(?:java\.version|maven\.compiler\.source)>([\d.]+)</.exec(pom)?.[1] ?? null);
    stack.add("Build", "Maven");
    if (/spring-boot/.test(pom)) {
      stack.add("Backend", "Spring Boot", /<artifactId>spring-boot-starter-parent<\/artifactId>\s*<version>([\d.]+)/.exec(pom)?.[1] ?? null);
    }
  }

  const goMod = files["go.mod"];
  if (goMod) {
    stack.add("Backend", "Go", /^go\s+(\d+(?:\.\d+){0,2})/m.exec(goMod)?.[1] ?? null);
    for (const [pattern, name] of [[/github\.com\/gin-gonic\/gin/, "Gin"], [/github\.com\/labstack\/echo/, "Echo"], [/github\.com\/gofiber\/fiber/, "Fiber"]] as const) {
      if (pattern.test(goMod)) stack.add("Backend", name);
    }
  }

  const cargo = files["Cargo.toml"];
  if (cargo) {
    stack.add("Backend", "Rust", /^rust-version\s*=\s*"([\d.]+)"/m.exec(cargo)?.[1] ?? null);
    for (const name of ["actix-web", "axum", "rocket", "tokio"]) {
      if (new RegExp(`^${name}\\s*=`, "m").test(cargo)) stack.add("Backend", name === "actix-web" ? "Actix Web" : name[0]!.toUpperCase() + name.slice(1));
    }
  }

  const python = [files["pyproject.toml"], files["requirements.txt"], files["Pipfile"]].filter(Boolean).join("\n");
  if (python) {
    stack.add("Backend", "Python", /requires-python\s*=\s*"[>=~^\s]*([\d.]+)/.exec(python)?.[1] ?? null);
    stack.fromRules(PYTHON_RULES, pythonPackages(python));
  }

  const composer = parseJson(files["composer.json"]);
  if (composer) {
    const deps = dependencyMap(composer.require, composer["require-dev"]);
    stack.add("Backend", "PHP", deps.php ?? null);
    stack.fromRules(PHP_RULES, deps);
  }

  const gemfile = files["Gemfile"];
  if (gemfile) {
    stack.add("Backend", "Ruby", /^ruby\s+["']([\d.]+)/m.exec(gemfile)?.[1] ?? null);
    if (/^\s*gem\s+["']rails["']/m.test(gemfile)) stack.add("Backend", "Ruby on Rails", /gem\s+["']rails["'],\s*["'][~>=\s]*([\d.]+)/.exec(gemfile)?.[1] ?? null);
  }

  if (files["platformio.ini"]) stack.add("Other", "PlatformIO");
  if ([...entries].some((entry) => entry.endsWith(".ino"))) stack.add("Other", "Arduino");
  if ([...entries].some((entry) => entry.endsWith(".csproj") || entry.endsWith(".sln"))) stack.add("Backend", ".NET");
  if (entries.has("dockerfile")) stack.add("DevOps", "Docker");
  if (entries.has("docker-compose.yml") || entries.has("docker-compose.yaml") || entries.has("compose.yaml")) stack.add("DevOps", "Docker Compose");
  if (entries.has("ios") && (stack.has("Flutter") || stack.has("React Native"))) stack.add("Mobile", "iOS");
  if (entries.has("vercel.json")) stack.add("Hosting", "Vercel");
  if (entries.has("netlify.toml")) stack.add("Hosting", "Netlify");
  if (entries.has("firebase.json")) stack.add("Hosting", "Firebase Hosting");
  if (entries.has(".github")) stack.add("DevOps", "GitHub Actions");

  const items = stack.list();
  if (!items.length && raw.language) items.push({ category: "Other", technologyName: raw.language.slice(0, 100), version: null });
  return items;
}

/** Picks the closest PRD project type from the detected stack. */
export function guessProjectType(technologies: DetectedTechnology[], raw: Pick<RawProject, "rootEntries" | "topics">): ProjectType {
  const names = new Set(technologies.map((tech) => tech.technologyName));
  const topics = new Set(raw.topics.map((topic) => topic.toLowerCase()));
  const entries = new Set(raw.rootEntries.map((entry) => entry.toLowerCase()));
  if (names.has("PlatformIO") || names.has("Arduino") || topics.has("iot") || topics.has("embedded")) return "IOT_EMBEDDED";
  if ([...names].some((name) => MOBILE_NAMES.has(name))) return "MOBILE_APPLICATION";
  if (topics.has("saas")) return "SAAS_PRODUCT";
  const frontend = [...names].some((name) => FRONTEND_NAMES.has(name));
  const backend = technologies.some((tech) => tech.category === BACKEND_CATEGORY && tech.technologyName !== "Node.js");
  if (frontend) return "WEB_APPLICATION";
  if (backend) return "API_SERVICE";
  if (entries.has("index.html")) return "WEBSITE";
  return "OTHER";
}

/**
 * Normalises a git remote to a browsable https URL and removes any
 * credentials embedded in it (https://user:token@host/…). Returns null for
 * remotes that are not on a recognisable host.
 */
export function repositoryUrlFromRemote(remote: string | null | undefined): string | null {
  if (!remote) return null;
  let value = remote.trim();
  const scp = /^(?:[\w.-]+@)?([\w.-]+\.[a-z]{2,}):(?!\/\/)([\w./~-]+)$/i.exec(value);
  if (scp) value = `https://${scp[1]}/${scp[2]}`;
  value = value.replace(/^ssh:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\//i, "https://$1/").replace(/^git:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\.git$/i, "");
  if (!url.pathname || url.pathname === "/") return null;
  return url.toString().slice(0, 2048);
}

/** The url of remote "origin" (or the first remote) in a .git/config file, without credentials. */
export function remoteFromGitConfig(config: string): string | null {
  const sections = config.split(/^\s*\[/m);
  let first: string | null = null;
  for (const section of sections) {
    const header = /^remote\s+"([^"]+)"\s*\]/.exec(section);
    if (!header) continue;
    const url = /^\s*url\s*=\s*(.+)$/m.exec(section)?.[1]?.trim() ?? null;
    if (header[1] === "origin" && url) return repositoryUrlFromRemote(url);
    first ??= url;
  }
  return repositoryUrlFromRemote(first);
}

/** Lower-case, hyphenated tags within the project limits. */
export function cleanTags(values: string[]): string[] {
  const tags = values
    .map((value) => value.trim().toLowerCase().replace(/[^a-z0-9+#.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40))
    .filter(Boolean);
  return [...new Set(tags)].slice(0, 20);
}

/** "ad-guide_portal" -> "Ad Guide Portal". Names that already have capitals or spaces are kept. */
export function displayName(name: string): string {
  const trimmed = name.trim();
  if (/\s/.test(trimmed) || /[A-Z]/.test(trimmed.slice(1))) return trimmed.slice(0, 200);
  return trimmed
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ")
    .slice(0, 200);
}

/** First paragraph of a README that reads like a description (skips headings, badges and HTML). */
export function descriptionFromReadme(content: string): string | null {
  const blocks = content.replace(/\r\n/g, "\n").split(/\n\s*\n/);
  for (const block of blocks) {
    const text = block.trim();
    if (!text || /^(?:#|!\[|\[!\[|<|```|---|===|\|)/.test(text)) continue;
    const plain = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
    if (plain.length >= 20) return plain.slice(0, 1000);
  }
  return null;
}

/** Project-code prefix from a name: "Ad Guide Portal" -> "AGP", "billing" -> "BIL". */
export function codePrefix(name: string): string {
  const words = name.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const initials = words.map((word) => word[0]!.toUpperCase()).join("").slice(0, 6);
  if (initials.length >= 2) return initials;
  const letters = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return (letters.slice(0, 3) || "PRJ").padEnd(2, "X");
}

/** The first free "<PREFIX>-NNN" code, given codes already taken (upper-case). */
export function suggestCode(name: string, taken: Set<string>): string {
  const prefix = codePrefix(name);
  for (let n = 1; n < 1000; n++) {
    const code = `${prefix}-${String(n).padStart(3, "0")}`;
    if (!taken.has(code)) return code;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`.slice(0, 30);
}

/** Builds the preview candidate for one scanned folder or repository. */
export function buildCandidate(raw: RawProject, taken: Set<string>): ProjectCandidate {
  const warnings: string[] = [];
  const technologies = detectTechnologies(raw);
  const pkg = parseJson(raw.files["package.json"]);
  const pkgName = typeof pkg?.name === "string" ? pkg.name.replace(/^@[^/]+\//, "") : null;
  const name = displayName(raw.name || pkgName || "Imported project");
  const code = suggestCode(name, taken);
  taken.add(code);

  let readme: ProjectCandidate["readme"] = null;
  if (raw.readme?.content.trim()) {
    const truncated = raw.readme.content.length > MAX_README;
    readme = { name: raw.readme.name, content: raw.readme.content.slice(0, MAX_README), truncated };
    if (truncated) warnings.push("The README is long; only its first 200 KB will be imported.");
  }

  const description =
    raw.description?.trim() ||
    (typeof pkg?.description === "string" && pkg.description.trim()) ||
    (readme ? descriptionFromReadme(readme.content) : null) ||
    null;
  const homepage = typeof pkg?.homepage === "string" ? pkg.homepage : null;
  const productionUrl = [raw.homepage, homepage].find((url) => url && /^https?:\/\/\S+$/i.test(url) && !/github\.com/i.test(url)) ?? null;
  const pkgRepository = pkg?.repository;
  const pkgRepositoryUrl = typeof pkgRepository === "string" ? pkgRepository : typeof (pkgRepository as { url?: unknown })?.url === "string" ? (pkgRepository as { url: string }).url : null;
  const repositoryUrl = repositoryUrlFromRemote(raw.repositoryUrl) ?? repositoryUrlFromRemote(pkgRepositoryUrl?.replace(/^git\+/, ""));
  const keywords = Array.isArray(pkg?.keywords) ? pkg.keywords.filter((word): word is string => typeof word === "string") : [];

  if (!technologies.length) warnings.push("No technology stack was recognised; add it after importing.");

  return {
    key: raw.key,
    name,
    suggestedCode: code,
    projectType: guessProjectType(technologies, raw),
    description: description ? description.slice(0, 5000) : null,
    repositoryUrl,
    productionUrl: productionUrl ? productionUrl.slice(0, 2048) : null,
    tags: cleanTags([...raw.topics, ...keywords]),
    technologies,
    readme,
    warnings,
  };
}

/**
 * Scans a folder the user picks, entirely in the browser. It looks for project
 * roots and reads only small metadata files (package.json and similar), the
 * README and the remote URL in .git/config. Source code, .env files and keys
 * are never opened, and nothing leaves the browser until the user analyses.
 *
 * The file lists mirror the API's import rules (apps/api/src/imports/import.rules.ts).
 */

import type { ScannedFolder } from "./api";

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
];
const NESTED_FILES = ["app/build.gradle", "app/build.gradle.kts", "android/app/build.gradle", "android/app/build.gradle.kts"];
const MARKERS = new Set([...METADATA_FILES, ".git", "index.html", "Dockerfile"]);
const MARKER_SUFFIXES = [".csproj", ".sln", ".ino"];
const README = /^readme(?:\.(?:md|markdown|txt))?$/i;
const SKIPPED = new Set([
  "node_modules", ".git", ".next", ".nuxt", ".svelte-kit", ".turbo", ".cache", ".idea", ".vscode", ".gradle", ".dart_tool",
  ".venv", "venv", "__pycache__", "dist", "build", "out", "target", "vendor", "Pods", "coverage", "bin", "obj",
  "$RECYCLE.BIN", "System Volume Information",
]);
const MAX_METADATA = 256 * 1024;
const MAX_README = 200 * 1024;
export const MAX_DEPTH = 3;
export const MAX_PROJECTS = 200;

type Entry = { name: string; kind: "file" | "directory" };

/** A folder, whether it came from the File System Access API or a webkitdirectory file list. */
interface ScanDir {
  name: string;
  entries(): Promise<Entry[]>;
  dir(name: string): Promise<ScanDir | null>;
  /** The file's text, or null when it is missing or larger than `max` bytes. */
  read(name: string, max: number): Promise<string | null>;
}

// Minimal typing for the File System Access API (Chromium browsers).
type FsFileHandle = { kind: "file"; name: string; getFile(): Promise<File> };
type FsDirHandle = {
  kind: "directory";
  name: string;
  values(): AsyncIterable<FsFileHandle | FsDirHandle>;
  getDirectoryHandle(name: string): Promise<FsDirHandle>;
  getFileHandle(name: string): Promise<FsFileHandle>;
};
type PickerWindow = Window & { showDirectoryPicker?: (options?: { mode?: "read"; id?: string }) => Promise<FsDirHandle> };

export const canPickDirectory = () => typeof window !== "undefined" && typeof (window as PickerWindow).showDirectoryPicker === "function";

async function readLimited(file: File, max: number) {
  return file.size > max ? null : file.text();
}

class HandleDir implements ScanDir {
  constructor(private readonly handle: FsDirHandle) {}
  get name() {
    return this.handle.name;
  }
  async entries() {
    const result: Entry[] = [];
    for await (const entry of this.handle.values()) result.push({ name: entry.name, kind: entry.kind });
    return result;
  }
  async dir(name: string) {
    try {
      return new HandleDir(await this.handle.getDirectoryHandle(name));
    } catch {
      return null;
    }
  }
  async read(name: string, max: number) {
    try {
      return await readLimited(await (await this.handle.getFileHandle(name)).getFile(), max);
    } catch {
      return null;
    }
  }
}

type TreeNode = { name: string; dirs: Map<string, TreeNode>; files: Map<string, File> };

class TreeDir implements ScanDir {
  constructor(private readonly node: TreeNode) {}
  get name() {
    return this.node.name;
  }
  async entries() {
    return [
      ...[...this.node.dirs.keys()].map((name) => ({ name, kind: "directory" as const })),
      ...[...this.node.files.keys()].map((name) => ({ name, kind: "file" as const })),
    ];
  }
  async dir(name: string) {
    const child = this.node.dirs.get(name);
    return child ? new TreeDir(child) : null;
  }
  async read(name: string, max: number) {
    const file = this.node.files.get(name);
    return file ? readLimited(file, max) : null;
  }
}

/** Builds a folder tree from an <input webkitdirectory> selection, leaving out dependency and build folders. */
export function dirFromFileList(files: FileList | File[]): ScanDir | null {
  let root: TreeNode | null = null;
  for (const file of Array.from(files)) {
    const parts = (file.webkitRelativePath || file.name).split("/").filter(Boolean);
    if (parts.length < 2) continue;
    // Keep .git/config (for the remote URL); skip everything else in skipped folders.
    const inner = parts.slice(1, -1);
    const gitConfig = inner.at(-1) === ".git" && parts.at(-1) === "config";
    if (inner.some((part, index) => SKIPPED.has(part) && !(gitConfig && index === inner.length - 1))) continue;
    root ??= { name: parts[0]!, dirs: new Map(), files: new Map() };
    let node = root;
    for (const part of parts.slice(1, -1)) {
      let next = node.dirs.get(part);
      if (!next) {
        next = { name: part, dirs: new Map(), files: new Map() };
        node.dirs.set(part, next);
      }
      node = next;
    }
    node.files.set(parts.at(-1)!, file);
  }
  return root ? new TreeDir(root) : null;
}

/** Opens the browser's folder picker. Returns null if the user cancels. */
export async function pickDirectory(): Promise<ScanDir | null> {
  try {
    const handle = await (window as PickerWindow).showDirectoryPicker!({ mode: "read", id: "cph-import" });
    return new HandleDir(handle);
  } catch (error) {
    if ((error as DOMException)?.name === "AbortError") return null;
    throw error;
  }
}

/** The origin remote (or the first one) from .git/config, with any credentials removed. */
export function remoteFromGitConfig(config: string): string | null {
  let first: string | null = null;
  for (const section of config.split(/^\s*\[/m)) {
    const header = /^remote\s+"([^"]+)"\s*\]/.exec(section);
    if (!header) continue;
    const url = /^\s*url\s*=\s*(.+)$/m.exec(section)?.[1]?.trim() ?? null;
    if (header[1] === "origin" && url) return stripCredentials(url);
    first ??= url;
  }
  return first ? stripCredentials(first) : null;
}

function stripCredentials(url: string) {
  return url.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]+@/i, "$1").slice(0, 2048);
}

const isProjectRoot = (entries: Entry[]) =>
  entries.some((entry) => MARKERS.has(entry.name) || (entry.kind === "file" && MARKER_SUFFIXES.some((suffix) => entry.name.toLowerCase().endsWith(suffix))));

async function readProject(dir: ScanDir, entries: Entry[], key: string): Promise<ScannedFolder> {
  const fileNames = new Set(entries.filter((entry) => entry.kind === "file").map((entry) => entry.name));
  const dirNames = new Set(entries.filter((entry) => entry.kind === "directory").map((entry) => entry.name));
  const files: Record<string, string> = {};
  for (const name of METADATA_FILES) {
    if (!fileNames.has(name)) continue;
    const text = await dir.read(name, MAX_METADATA);
    if (text !== null) files[name] = text;
  }
  for (const path of NESTED_FILES) {
    const parts = path.split("/");
    if (!dirNames.has(parts[0]!)) continue;
    let current: ScanDir | null = dir;
    for (const part of parts.slice(0, -1)) current = current ? await current.dir(part) : null;
    const text = current ? await current.read(parts.at(-1)!, MAX_METADATA) : null;
    if (text !== null) files[path] = text;
  }

  const readmeName = [...fileNames].find((name) => README.test(name)) ?? null;
  // One byte over the limit lets the API tell the user the README was cut short.
  const readmeFile = readmeName ? await dir.read(readmeName, 8 * MAX_README) : null;
  const readme = readmeName && readmeFile ? { name: readmeName, content: readmeFile.slice(0, MAX_README + 1) } : null;

  let remoteUrl: string | null = null;
  if (dirNames.has(".git")) {
    const config = await (await dir.dir(".git"))?.read("config", 64 * 1024);
    if (config) remoteUrl = remoteFromGitConfig(config);
  }

  return { key, name: dir.name, files, rootEntries: entries.map((entry) => entry.name).slice(0, 1000), readme, remoteUrl };
}

export type ScanProgress = { foldersVisited: number; projectsFound: number; current: string };

/**
 * Finds projects in the chosen folder: the folder itself if it is a project,
 * otherwise project folders up to MAX_DEPTH levels below it.
 */
export async function scanFolder(root: ScanDir, onProgress?: (progress: ScanProgress) => void, signal?: AbortSignal) {
  const projects: ScannedFolder[] = [];
  let foldersVisited = 0;
  let truncated = false;

  async function visit(dir: ScanDir, depth: number, path: string) {
    if (signal?.aborted || truncated) return;
    foldersVisited++;
    onProgress?.({ foldersVisited, projectsFound: projects.length, current: path });
    let entries: Entry[];
    try {
      entries = await dir.entries();
    } catch {
      return; // Unreadable folder (permissions); skip it.
    }
    if (isProjectRoot(entries)) {
      if (projects.length >= MAX_PROJECTS) {
        truncated = true;
        return;
      }
      projects.push(await readProject(dir, entries, path));
      return;
    }
    if (depth >= MAX_DEPTH) return;
    const children = entries
      .filter((entry) => entry.kind === "directory" && !SKIPPED.has(entry.name) && !entry.name.startsWith("."))
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const child of children) {
      const sub = await dir.dir(child.name);
      if (sub) await visit(sub, depth + 1, `${path}/${child.name}`);
    }
  }

  await visit(root, 0, root.name);
  return { projects, foldersVisited, truncated };
}

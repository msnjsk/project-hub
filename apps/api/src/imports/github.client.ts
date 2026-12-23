import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from "@nestjs/common";

import { MAX_METADATA_FILE, MAX_README, METADATA_FILES, README_NAMES, type RawProject } from "./import.rules";

/**
 * Reads repositories from the GitHub REST API. Requests go only to
 * api.github.com, with owner and repository names checked first, so user input
 * can never point the server at another host. The token (optional) comes from
 * the environment and is never returned or logged.
 */

const API = "https://api.github.com";
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const TIMEOUT_MS = 15_000;
/** Extra metadata files read from sub-folders of mobile and multi-module repositories. */
const NESTED_FILES = ["app/build.gradle", "app/build.gradle.kts", "android/app/build.gradle", "android/app/build.gradle.kts"];

export type GithubRepoSummary = {
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  htmlUrl: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  private: boolean;
  fork: boolean;
  archived: boolean;
  defaultBranch: string;
  pushedAt: string | null;
  stars: number;
};

type ApiRepo = {
  full_name: string;
  name: string;
  owner: { login: string };
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  private: boolean;
  fork: boolean;
  archived: boolean;
  default_branch: string;
  pushed_at: string | null;
  stargazers_count: number;
};

/** What the user typed: "octocat", "octocat/hello-world", or a github.com URL to either. */
export function parseGithubSource(input: string): { owner: string; repo: string | null } {
  let value = input.trim().replace(/\.git$/i, "");
  const url = /^(?:https?:\/\/)?(?:www\.)?github\.com\/(.+)$/i.exec(value);
  if (url) value = url[1]!;
  else if (/^[a-z]+:\/\//i.test(value) || /^git@/i.test(value)) {
    const scp = /^git@github\.com:(.+)$/i.exec(value);
    if (!scp) throw new BadRequestException(["source: enter a GitHub user, organisation or repository (github.com only)"]);
    value = scp[1]!;
  }
  const [owner, repo] = value.split(/[/?#]/).filter(Boolean);
  if (!owner || !OWNER.test(owner)) throw new BadRequestException(["source: enter a GitHub user or organisation name, or owner/repository"]);
  if (repo !== undefined && !REPO.test(repo)) throw new BadRequestException(["source: that repository name is not valid"]);
  return { owner, repo: repo ?? null };
}

export function splitFullName(fullName: string): { owner: string; repo: string } {
  const [owner, repo, extra] = fullName.split("/");
  if (!owner || !repo || extra !== undefined || !OWNER.test(owner) || !REPO.test(repo)) {
    throw new BadRequestException([`repos: "${fullName.slice(0, 120)}" is not an owner/repository name`]);
  }
  return { owner, repo };
}

function summarise(repo: ApiRepo): GithubRepoSummary {
  return {
    fullName: repo.full_name,
    name: repo.name,
    owner: repo.owner.login,
    description: repo.description,
    htmlUrl: repo.html_url,
    homepage: repo.homepage || null,
    language: repo.language,
    topics: repo.topics ?? [],
    private: repo.private,
    fork: repo.fork,
    archived: repo.archived,
    defaultBranch: repo.default_branch,
    pushedAt: repo.pushed_at,
    stars: repo.stargazers_count,
  };
}

export class GithubClient {
  constructor(
    private readonly token: string | undefined,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  get authenticated() {
    return Boolean(this.token);
  }

  private async request(path: string, accept = "application/vnd.github+json"): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: accept,
      "User-Agent": "company-project-hub-import",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    let response: Response;
    try {
      response = await this.fetcher(`${API}${path}`, { headers, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new BadGatewayException("GitHub could not be reached. Check the server's internet connection and try again.");
    }
    if (response.ok) return response;
    if (response.status === 404) throw new NotFoundException("not-found");
    if ((response.status === 403 || response.status === 429) && response.headers.get("x-ratelimit-remaining") === "0") {
      const reset = Number(response.headers.get("x-ratelimit-reset"));
      const minutes = reset ? Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60_000)) : null;
      throw new HttpException(
        `GitHub's rate limit is used up${minutes ? `; it resets in about ${minutes} minute${minutes === 1 ? "" : "s"}` : ""}.` +
          (this.token ? "" : " Set GITHUB_TOKEN on the server to raise the limit."),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (response.status === 401) throw new BadGatewayException("GitHub rejected the server's GITHUB_TOKEN. Replace it with a valid token.");
    throw new BadGatewayException(`GitHub answered with an error (${response.status}). Try again later.`);
  }

  private async json<T>(path: string): Promise<T> {
    return (await (await this.request(path)).json()) as T;
  }

  /** Repositories of a user or organisation (up to 300, newest push first), or the one repository named. */
  async listRepos(source: string): Promise<{ owner: string; repos: GithubRepoSummary[]; authenticated: boolean }> {
    const { owner, repo } = parseGithubSource(source);
    if (repo) {
      try {
        const one = await this.json<ApiRepo>(`/repos/${owner}/${repo}`);
        return { owner, repos: [summarise(one)], authenticated: this.authenticated };
      } catch (error) {
        if (error instanceof NotFoundException) {
          throw new NotFoundException(`Repository ${owner}/${repo} was not found${this.token ? "" : " (private repositories need GITHUB_TOKEN on the server)"}.`);
        }
        throw error;
      }
    }

    // The authenticated user's own listing includes their private repositories.
    let basePath = `/users/${owner}/repos?type=owner&sort=pushed`;
    if (this.token) {
      const me = await this.json<{ login: string }>("/user").catch(() => null);
      if (me && me.login.toLowerCase() === owner.toLowerCase()) basePath = "/user/repos?affiliation=owner&sort=pushed";
      else {
        const isOrg = await this.request(`/orgs/${owner}`).then(() => true, () => false);
        if (isOrg) basePath = `/orgs/${owner}/repos?type=all&sort=pushed`;
      }
    }

    const repos: GithubRepoSummary[] = [];
    try {
      for (let page = 1; page <= 3; page++) {
        const batch = await this.json<ApiRepo[]>(`${basePath}&per_page=100&page=${page}`);
        repos.push(...batch.map(summarise));
        if (batch.length < 100) break;
      }
    } catch (error) {
      if (error instanceof NotFoundException) throw new NotFoundException(`No GitHub user or organisation is called "${owner}".`);
      throw error;
    }
    return { owner, repos, authenticated: this.authenticated };
  }

  private async fileText(owner: string, repo: string, path: string, ref: string, limit: number): Promise<string | null> {
    try {
      const response = await this.request(
        `/repos/${owner}/${repo}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`,
        "application/vnd.github.raw+json",
      );
      const length = Number(response.headers.get("content-length"));
      if (length && length > limit * 4) return null;
      const text = await response.text();
      return text.slice(0, limit + 1);
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }

  /** Reads the metadata files and README of one repository, in the same shape the folder scanner sends. */
  async readRepo(fullName: string, key: string): Promise<RawProject> {
    const { owner, repo } = splitFullName(fullName);
    let info: ApiRepo;
    try {
      info = await this.json<ApiRepo>(`/repos/${owner}/${repo}`);
    } catch (error) {
      if (error instanceof NotFoundException) throw new NotFoundException(`Repository ${owner}/${repo} was not found.`);
      throw error;
    }
    const ref = info.default_branch;
    let root: { name: string; type: string }[] = [];
    try {
      root = await this.json<{ name: string; type: string }[]>(`/repos/${owner}/${repo}/contents?ref=${encodeURIComponent(ref)}`);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error; // An empty repository has no contents.
    }
    const rootNames = root.map((entry) => entry.name);
    const wanted = METADATA_FILES.filter((name) => rootNames.includes(name)) as string[];
    if (rootNames.includes("app") || rootNames.includes("android")) wanted.push(...NESTED_FILES.filter((path) => rootNames.includes(path.split("/")[0]!)));

    const files: Record<string, string> = {};
    for (const path of wanted.slice(0, 8)) {
      const text = await this.fileText(owner, repo, path, ref, MAX_METADATA_FILE);
      if (text !== null && text.length <= MAX_METADATA_FILE) files[path] = text;
    }
    const readmeName = rootNames.find((name) => README_NAMES.test(name)) ?? null;
    const readmeText = readmeName ? await this.fileText(owner, repo, readmeName, ref, MAX_README) : null;

    return {
      key,
      name: info.name,
      files,
      rootEntries: rootNames,
      readme: readmeName && readmeText ? { name: readmeName, content: readmeText } : null,
      repositoryUrl: info.html_url,
      homepage: info.homepage || null,
      description: info.description,
      topics: info.topics ?? [],
      language: info.language,
    };
  }
}

import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { env } from "../config/env";
import { scanForSecrets } from "../documents/secret-scan";
import { PrismaService } from "../prisma/prisma.service";
import { completedAtFor } from "../projects/projects.rules";
import { GithubClient } from "./github.client";
import { buildCandidate, repositoryUrlFromRemote, type ProjectCandidate, type RawProject } from "./import.rules";
import type { GithubAnalyseInput, ImportItem, ImportProjectsInput, LocalAnalyseInput } from "./imports.schemas";

export type DuplicateMatch = { projectId: string; projectCode: string; name: string; reason: "repository" | "name"; archived: boolean };
export type AnalysedCandidate = ProjectCandidate & { duplicate: DuplicateMatch | null; error?: string };

export type ImportResult =
  | { key: string; ok: true; projectId: string; projectCode: string; name: string; readme: "imported" | "skipped" | "none"; warnings: string[] }
  | { key: string; ok: false; error: string; field?: string };

const SOURCE_LABEL = { local: "a local folder", github: "GitHub" } as const;

/** Lower-cased URL without protocol, "www.", ".git" or trailing slash, for duplicate checks. */
export function comparableUrl(url: string | null | undefined): string | null {
  const clean = repositoryUrlFromRemote(url);
  return clean ? clean.toLowerCase().replace(/^https?:\/\/(?:www\.)?/, "") : null;
}

@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);
  private readonly github: GithubClient;

  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {
    this.github = new GithubClient(env.GITHUB_TOKEN);
  }

  status() {
    return { github: { tokenConfigured: this.github.authenticated } };
  }

  listGithubRepos(source: string) {
    return this.github.listRepos(source);
  }

  async analyseGithub(input: GithubAnalyseInput): Promise<AnalysedCandidate[]> {
    const raws: (RawProject | { key: string; name: string; error: string })[] = [];
    for (const fullName of [...new Set(input.repos)]) {
      try {
        raws.push(await this.github.readRepo(fullName, fullName));
      } catch (error) {
        // A rate limit stops the batch; other failures are reported per repository.
        if ((error as { getStatus?: () => number }).getStatus?.() === 429) throw error;
        raws.push({ key: fullName, name: fullName.split("/")[1] ?? fullName, error: (error as Error).message });
      }
    }
    return this.analyse(raws);
  }

  analyseLocal(input: LocalAnalyseInput): Promise<AnalysedCandidate[]> {
    return this.analyse(
      input.folders.map((folder) => ({
        key: folder.key,
        name: folder.name,
        files: folder.files,
        rootEntries: folder.rootEntries,
        readme: folder.readme,
        repositoryUrl: folder.remoteUrl,
        homepage: null,
        description: null,
        topics: [],
        language: null,
      })),
    );
  }

  private async analyse(raws: (RawProject | { key: string; name: string; error: string })[]): Promise<AnalysedCandidate[]> {
    const existing = await this.prisma.project.findMany({
      select: { id: true, projectCode: true, name: true, repositoryUrl: true, archivedAt: true },
    });
    const taken = new Set(existing.map((project) => project.projectCode.toUpperCase()));
    const byUrl = new Map(existing.filter((p) => p.repositoryUrl).map((p) => [comparableUrl(p.repositoryUrl), p]));
    const byName = new Map(existing.map((p) => [p.name.trim().toLowerCase(), p]));

    return raws.map((raw) => {
      if ("error" in raw) {
        return {
          key: raw.key,
          name: raw.name,
          suggestedCode: "",
          projectType: "OTHER",
          description: null,
          repositoryUrl: null,
          productionUrl: null,
          tags: [],
          technologies: [],
          readme: null,
          warnings: [],
          duplicate: null,
          error: raw.error,
        };
      }
      const candidate = buildCandidate(raw, taken);
      const urlMatch = candidate.repositoryUrl ? byUrl.get(comparableUrl(candidate.repositoryUrl)) : undefined;
      const match = urlMatch ?? byName.get(candidate.name.trim().toLowerCase());
      const duplicate: DuplicateMatch | null = match
        ? { projectId: match.id, projectCode: match.projectCode, name: match.name, reason: urlMatch ? "repository" : "name", archived: Boolean(match.archivedAt) }
        : null;
      return { ...candidate, duplicate };
    });
  }

  /** Creates each project on its own, so one failure (a taken code, say) does not stop the rest. */
  async importProjects(input: ImportProjectsInput, user: AuthUser) {
    const results: ImportResult[] = [];
    for (const item of input.items) {
      results.push(await this.importOne(item, input.source, user));
    }
    return { results, created: results.filter((result) => result.ok).length, failed: results.filter((result) => !result.ok).length };
  }

  private async importOne(item: ImportItem, source: ImportProjectsInput["source"], user: AuthUser): Promise<ImportResult> {
    const warnings: string[] = [];
    let readme: { name: string; content: string } | null = item.readme;
    if (readme) {
      const findings = scanForSecrets(readme.content);
      if (findings.length) {
        const kinds = [...new Set(findings.map((finding) => finding.kind))].join(", ");
        warnings.push(
          `README not imported: it may contain secrets (${kinds}; line${findings.length === 1 ? "" : "s"} ${findings
            .slice(0, 5)
            .map((finding) => finding.line)
            .join(", ")}). Move them to the password vault, then add the README from the Documents tab.`,
        );
        readme = null;
      }
    }

    const origin = item.origin ? `Imported from ${SOURCE_LABEL[source]}: ${item.origin}` : `Imported from ${SOURCE_LABEL[source]}`;
    try {
      const project = await this.prisma.$transaction(async (tx) => {
        const created = await tx.project.create({
          data: {
            projectCode: item.projectCode,
            name: item.name,
            description: item.description,
            projectType: item.projectType,
            status: item.status,
            completedAt: completedAtFor(item.status, { status: "DRAFT", completedAt: null }),
            repositoryUrl: item.repositoryUrl,
            productionUrl: item.productionUrl,
            tags: item.tags,
            notes: origin,
            createdById: user.id,
            technologies: { create: item.technologies },
          },
        });
        if (readme) {
          const content = readme.content;
          await tx.document.create({
            data: {
              projectId: created.id,
              title: "README",
              category: "README",
              format: "MARKDOWN",
              content,
              createdById: user.id,
              updatedById: user.id,
              versions: {
                create: { versionNumber: 1, title: "README", category: "README", content, changeNote: `Imported from ${SOURCE_LABEL[source]}`, createdById: user.id },
              },
            },
          });
        }
        return created;
      });

      await this.activity.record({
        userId: user.id,
        projectId: project.id,
        entityType: "PROJECT",
        entityId: project.id,
        action: "IMPORTED",
        description: `Imported project ${project.projectCode} · ${project.name} from ${SOURCE_LABEL[source]}${readme ? " with its README" : ""}`,
      });
      return {
        key: item.key,
        ok: true,
        projectId: project.id,
        projectCode: project.projectCode,
        name: project.name,
        readme: readme ? "imported" : item.readme ? "skipped" : "none",
        warnings,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return { key: item.key, ok: false, field: "projectCode", error: `Project code ${item.projectCode} is already in use. Choose another code.` };
      }
      this.logger.warn(`Import of one project failed: ${(error as Error).message}`);
      return { key: item.key, ok: false, error: "The project could not be created. Try again." };
    }
  }
}

import { Body, Controller, Get, HttpCode, Module, Post, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";

import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import {
  githubAnalyseSchema,
  githubReposQuerySchema,
  importProjectsSchema,
  localAnalyseSchema,
  type GithubAnalyseInput,
  type GithubReposQuery,
  type ImportProjectsInput,
  type LocalAnalyseInput,
} from "./imports.schemas";
import { ImportsService } from "./imports.service";
import { projectFileImportSchema, projectFilePreviewSchema, type ProjectFileImportInput } from "./project-file";

/**
 * Imports existing projects. Local folders are scanned in the browser, which
 * sends only metadata files (package.json and similar), the README and the git
 * remote URL; GitHub repositories are read here through the GitHub API.
 */
@ApiTags("imports")
@Controller("imports")
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Get("status")
  status() {
    return this.imports.status();
  }

  /** GET /api/imports/github/repos?source=octocat | octocat/hello-world | https://github.com/octocat */
  @Get("github/repos")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  githubRepos(@Query(new ZodValidationPipe(githubReposQuerySchema)) query: GithubReposQuery) {
    return this.imports.listGithubRepos(query.source);
  }

  @Post("github/analyse")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  analyseGithub(@Body(new ZodValidationPipe(githubAnalyseSchema)) body: GithubAnalyseInput) {
    return this.imports.analyseGithub(body);
  }

  @Post("local/analyse")
  @HttpCode(200)
  analyseLocal(@Body(new ZodValidationPipe(localAnalyseSchema)) body: LocalAnalyseInput) {
    return this.imports.analyseLocal(body);
  }

  /** Checks a file made by "Export project (JSON)" and says what importing it would create. */
  @Post("file/preview")
  @HttpCode(200)
  previewFile(@Body(new ZodValidationPipe(projectFilePreviewSchema)) body: { file: unknown }) {
    return this.imports.previewFile(body.file);
  }

  /** Creates a new project from an export file. */
  @Post("file")
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  importFile(@Body(new ZodValidationPipe(projectFileImportSchema)) body: ProjectFileImportInput, @CurrentUser() user: AuthUser) {
    return this.imports.importFile(body, user);
  }

  @Post("projects")
  @HttpCode(200)
  importProjects(@Body(new ZodValidationPipe(importProjectsSchema)) body: ImportProjectsInput, @CurrentUser() user: AuthUser) {
    return this.imports.importProjects(body, user);
  }
}

@Module({
  controllers: [ImportsController],
  providers: [ImportsService],
})
export class ImportsModule {}

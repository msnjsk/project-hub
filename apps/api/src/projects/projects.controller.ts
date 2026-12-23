import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { z } from "zod";

import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import {
  createProjectSchema,
  listProjectsQuerySchema,
  technologiesSchema,
  updateProjectSchema,
  type CreateProjectInput,
  type ListProjectsQuery,
  type UpdateProjectInput,
} from "./projects.schemas";
import { ProjectsService } from "./projects.service";

const activityQuerySchema = z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) });
const technologiesBodySchema = z.object({ technologies: technologiesSchema });
const uuid = new ParseUUIDPipe({ version: "4" });

@ApiTags("projects")
@Controller("projects")
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  /** GET /api/projects?search=&status=LIVE,TESTING&health=&type=&priority=&archived=active|archived|all&sort=&page=&pageSize= */
  @Get()
  list(@Query(new ZodValidationPipe(listProjectsQuerySchema)) query: ListProjectsQuery) {
    return this.projects.list(query);
  }

  @Get("summary")
  summary() {
    return this.projects.summary();
  }

  @Post()
  create(@Body(new ZodValidationPipe(createProjectSchema)) body: CreateProjectInput, @CurrentUser() user: AuthUser) {
    return this.projects.create(body, user);
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.projects.get(id);
  }

  @Patch(":id")
  update(
    @Param("id", uuid) id: string,
    @Body(new ZodValidationPipe(updateProjectSchema)) body: UpdateProjectInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.projects.update(id, body, user);
  }

  @Post(":id/archive")
  archive(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.projects.archive(id, user);
  }

  @Post(":id/restore")
  restore(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.projects.restore(id, user);
  }

  @Put(":id/technologies")
  replaceTechnologies(
    @Param("id", uuid) id: string,
    @Body(new ZodValidationPipe(technologiesBodySchema)) body: z.infer<typeof technologiesBodySchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.projects.replaceTechnologies(id, body.technologies, user);
  }

  @Get(":id/activity")
  activity(
    @Param("id", uuid) id: string,
    @Query(new ZodValidationPipe(activityQuerySchema)) query: z.infer<typeof activityQuerySchema>,
  ) {
    return this.projects.activityFor(id, query.limit);
  }

  /** Downloads the project as JSON (PRD §3.2 "Export project information"). */
  @Get(":id/export")
  async export(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    const data = await this.projects.export(id, user);
    const safeCode = data.project.projectCode.replace(/[^A-Z0-9-]/gi, "");
    res.setHeader("content-disposition", `attachment; filename="${safeCode}-export.json"`);
    return data;
  }
}

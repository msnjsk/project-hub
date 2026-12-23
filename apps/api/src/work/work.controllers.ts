import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { MilestonesService } from "./milestones.service";
import { PhasesService } from "./phases.service";
import { RoadmapService } from "./roadmap.service";
import { TasksService } from "./tasks.service";
import {
  createMilestoneSchema,
  createPhaseSchema,
  createTaskSchema,
  dependenciesSchema,
  listMilestonesQuerySchema,
  listTasksQuerySchema,
  reorderSchema,
  updateMilestoneSchema,
  updatePhaseSchema,
  updateTaskSchema,
  type CreateMilestoneInput,
  type CreatePhaseInput,
  type CreateTaskInput,
  type ListMilestonesQuery,
  type ListTasksQuery,
  type UpdateMilestoneInput,
  type UpdatePhaseInput,
  type UpdateTaskInput,
} from "./work.schemas";

const uuid = new ParseUUIDPipe({ version: "4" });
const projectTasksQuery = listTasksQuerySchema.omit({ projectId: true });
const summaryQuery = z.object({ projectId: z.uuid().optional() });

/** Project-scoped routes: /api/projects/:projectId/{phases,milestones,tasks,roadmap} */
@ApiTags("work")
@Controller("projects/:projectId")
export class ProjectWorkController {
  constructor(
    private readonly phases: PhasesService,
    private readonly milestones: MilestonesService,
    private readonly tasks: TasksService,
    private readonly roadmap: RoadmapService,
  ) {}

  @Get("phases")
  listPhases(@Param("projectId", uuid) projectId: string) {
    return this.phases.list(projectId);
  }

  @Post("phases")
  createPhase(@Param("projectId", uuid) projectId: string, @Body(new ZodValidationPipe(createPhaseSchema)) body: CreatePhaseInput, @CurrentUser() user: AuthUser) {
    return this.phases.create(projectId, body, user);
  }

  @Post("phases/template")
  applyTemplate(@Param("projectId", uuid) projectId: string, @CurrentUser() user: AuthUser) {
    return this.phases.applyTemplate(projectId, user);
  }

  @Put("phases/order")
  reorder(@Param("projectId", uuid) projectId: string, @Body(new ZodValidationPipe(reorderSchema)) body: z.infer<typeof reorderSchema>, @CurrentUser() user: AuthUser) {
    return this.phases.reorder(projectId, body.ids, user);
  }

  @Get("milestones")
  listMilestones(@Param("projectId", uuid) projectId: string) {
    return this.milestones.list({ projectId, status: [], finalOnly: false, from: null, to: null, includeArchived: true });
  }

  @Post("milestones")
  createMilestone(
    @Param("projectId", uuid) projectId: string,
    @Body(new ZodValidationPipe(createMilestoneSchema)) body: CreateMilestoneInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.milestones.create(projectId, body, user);
  }

  @Get("tasks")
  listTasks(@Param("projectId", uuid) projectId: string, @Query(new ZodValidationPipe(projectTasksQuery)) query: Omit<ListTasksQuery, "projectId">) {
    return this.tasks.list({ ...query, projectId });
  }

  @Get("roadmap")
  projectRoadmap(@Param("projectId", uuid) projectId: string) {
    return this.roadmap.roadmap(projectId);
  }
}

@ApiTags("work")
@Controller("phases")
export class PhasesController {
  constructor(private readonly phases: PhasesService) {}

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.phases.get(id);
  }

  @Patch(":id")
  update(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updatePhaseSchema)) body: UpdatePhaseInput, @CurrentUser() user: AuthUser) {
    return this.phases.update(id, body, user);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.phases.remove(id, user);
  }
}

@ApiTags("work")
@Controller("milestones")
export class MilestonesController {
  constructor(private readonly milestones: MilestonesService) {}

  /** GET /api/milestones?projectId=&status=&finalOnly=&from=&to= */
  @Get()
  list(@Query(new ZodValidationPipe(listMilestonesQuerySchema)) query: ListMilestonesQuery) {
    return this.milestones.list(query);
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.milestones.get(id);
  }

  @Patch(":id")
  update(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateMilestoneSchema)) body: UpdateMilestoneInput, @CurrentUser() user: AuthUser) {
    return this.milestones.update(id, body, user);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.milestones.remove(id, user);
  }
}

@ApiTags("work")
@Controller("tasks")
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  /** GET /api/tasks?search=&projectId=&status=TODO,IN_PROGRESS&priority=&due=overdue|upcoming|completed|open&from=&to=&sort=&page=&pageSize= */
  @Get()
  list(@Query(new ZodValidationPipe(listTasksQuerySchema)) query: ListTasksQuery) {
    return this.tasks.list(query);
  }

  @Get("summary")
  summary(@Query(new ZodValidationPipe(summaryQuery)) query: z.infer<typeof summaryQuery>) {
    return this.tasks.summary(query.projectId);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createTaskSchema)) body: CreateTaskInput, @CurrentUser() user: AuthUser) {
    return this.tasks.create(body, user);
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.tasks.get(id);
  }

  @Patch(":id")
  update(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateTaskSchema)) body: UpdateTaskInput, @CurrentUser() user: AuthUser) {
    return this.tasks.update(id, body, user);
  }

  @Put(":id/dependencies")
  dependencies(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(dependenciesSchema)) body: z.infer<typeof dependenciesSchema>, @CurrentUser() user: AuthUser) {
    return this.tasks.setDependencies(id, body.dependsOn, user);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.tasks.remove(id, user);
  }
}

@ApiTags("work")
@Controller("roadmap")
export class RoadmapController {
  constructor(private readonly roadmap: RoadmapService) {}

  @Get()
  get() {
    return this.roadmap.roadmap();
  }
}

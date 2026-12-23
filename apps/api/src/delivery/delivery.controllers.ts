import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { EnvironmentKind } from "@prisma/client";
import { z } from "zod";

import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import {
  buildGuideSchema,
  createAppSchema,
  createDeploymentSchema,
  createReleaseSchema,
  deploymentGuideSchema,
  environmentKind,
  environmentSchema,
  listAppsQuerySchema,
  listDeploymentsQuerySchema,
  listReleasesQuerySchema,
  updateAppSchema,
  updateDeploymentSchema,
  updateReleaseSchema,
  type BuildGuideInput,
  type CreateAppInput,
  type CreateDeploymentInput,
  type CreateReleaseInput,
  type DeploymentGuideInput,
  type EnvironmentInput,
  type ListAppsQuery,
  type ListDeploymentsQuery,
  type ListReleasesQuery,
  type UpdateAppInput,
  type UpdateDeploymentInput,
  type UpdateReleaseInput,
} from "./delivery.schemas";
import { DeploymentService } from "./deployment.service";
import { MobileService } from "./mobile.service";

const uuid = new ParseUUIDPipe({ version: "4" });
const kindPipe = new ZodValidationPipe(z.string().toUpperCase().pipe(environmentKind));
const projectDeploymentsQuery = listDeploymentsQuerySchema.omit({ projectId: true });

/** /api/projects/:projectId/{environments,build-guide,deployment-guides,deployments,mobile-apps} */
@ApiTags("delivery")
@Controller("projects/:projectId")
export class ProjectDeliveryController {
  constructor(
    private readonly deployment: DeploymentService,
    private readonly mobile: MobileService,
  ) {}

  @Get("environments")
  environments(@Param("projectId", uuid) projectId: string) {
    return this.deployment.environments(projectId);
  }

  @Put("environments/:kind")
  saveEnvironment(@Param("projectId", uuid) projectId: string, @Param("kind", kindPipe) kind: EnvironmentKind, @Body(new ZodValidationPipe(environmentSchema)) body: EnvironmentInput, @CurrentUser() user: AuthUser) {
    return this.deployment.saveEnvironment(projectId, kind, body, user);
  }

  @Delete("environments/:kind")
  @HttpCode(204)
  removeEnvironment(@Param("projectId", uuid) projectId: string, @Param("kind", kindPipe) kind: EnvironmentKind, @CurrentUser() user: AuthUser) {
    return this.deployment.removeEnvironment(projectId, kind, user);
  }

  @Get("build-guide")
  buildGuide(@Param("projectId", uuid) projectId: string) {
    return this.deployment.buildGuide(projectId);
  }

  @Put("build-guide")
  saveBuildGuide(@Param("projectId", uuid) projectId: string, @Body(new ZodValidationPipe(buildGuideSchema)) body: BuildGuideInput, @CurrentUser() user: AuthUser) {
    return this.deployment.saveBuildGuide(projectId, body, user);
  }

  @Get("deployment-guides")
  deploymentGuides(@Param("projectId", uuid) projectId: string) {
    return this.deployment.deploymentGuides(projectId);
  }

  @Put("deployment-guides/:kind")
  saveDeploymentGuide(@Param("projectId", uuid) projectId: string, @Param("kind", kindPipe) kind: EnvironmentKind, @Body(new ZodValidationPipe(deploymentGuideSchema)) body: DeploymentGuideInput, @CurrentUser() user: AuthUser) {
    return this.deployment.saveDeploymentGuide(projectId, kind, body, user);
  }

  @Delete("deployment-guides/:kind")
  @HttpCode(204)
  removeDeploymentGuide(@Param("projectId", uuid) projectId: string, @Param("kind", kindPipe) kind: EnvironmentKind, @CurrentUser() user: AuthUser) {
    return this.deployment.removeDeploymentGuide(projectId, kind, user);
  }

  @Get("deployments")
  deployments(@Param("projectId", uuid) projectId: string, @Query(new ZodValidationPipe(projectDeploymentsQuery)) query: Omit<ListDeploymentsQuery, "projectId">) {
    return this.deployment.listDeployments({ ...query, projectId });
  }

  @Post("deployments")
  createDeployment(@Param("projectId", uuid) projectId: string, @Body(new ZodValidationPipe(createDeploymentSchema)) body: CreateDeploymentInput, @CurrentUser() user: AuthUser) {
    return this.deployment.createDeployment(projectId, body, user);
  }

  @Get("mobile-apps")
  mobileApps(@Param("projectId", uuid) projectId: string) {
    return this.mobile.listApps({ projectId, platform: [] });
  }

  @Post("mobile-apps")
  createApp(@Param("projectId", uuid) projectId: string, @Body(new ZodValidationPipe(createAppSchema)) body: CreateAppInput, @CurrentUser() user: AuthUser) {
    return this.mobile.createApp(projectId, body, user);
  }
}

@ApiTags("delivery")
@Controller()
export class DeliveryController {
  constructor(
    private readonly deployment: DeploymentService,
    private readonly mobile: MobileService,
  ) {}

  @Get("guides")
  guides() {
    return this.deployment.guidesOverview();
  }

  @Get("deployments")
  deployments(@Query(new ZodValidationPipe(listDeploymentsQuerySchema)) query: ListDeploymentsQuery) {
    return this.deployment.listDeployments(query);
  }

  @Get("deployments/:id")
  getDeployment(@Param("id", uuid) id: string) {
    return this.deployment.getDeployment(id);
  }

  @Patch("deployments/:id")
  updateDeployment(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateDeploymentSchema)) body: UpdateDeploymentInput, @CurrentUser() user: AuthUser) {
    return this.deployment.updateDeployment(id, body, user);
  }

  @Delete("deployments/:id")
  @HttpCode(204)
  removeDeployment(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.deployment.removeDeployment(id, user);
  }

  @Get("mobile-apps")
  apps(@Query(new ZodValidationPipe(listAppsQuerySchema)) query: ListAppsQuery) {
    return this.mobile.listApps(query);
  }

  @Get("mobile-apps/:id")
  app(@Param("id", uuid) id: string) {
    return this.mobile.getApp(id);
  }

  @Patch("mobile-apps/:id")
  updateApp(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateAppSchema)) body: UpdateAppInput, @CurrentUser() user: AuthUser) {
    return this.mobile.updateApp(id, body, user);
  }

  @Delete("mobile-apps/:id")
  @HttpCode(204)
  removeApp(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.mobile.removeApp(id, user);
  }

  @Get("mobile-apps/:id/releases")
  appReleases(@Param("id", uuid) id: string) {
    return this.mobile.appReleases(id);
  }

  @Post("mobile-apps/:id/releases")
  createRelease(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(createReleaseSchema)) body: CreateReleaseInput, @CurrentUser() user: AuthUser) {
    return this.mobile.createRelease(id, body, user);
  }

  @Get("mobile-releases")
  releases(@Query(new ZodValidationPipe(listReleasesQuerySchema)) query: ListReleasesQuery) {
    return this.mobile.listReleases(query);
  }

  @Get("mobile-releases/:id")
  release(@Param("id", uuid) id: string) {
    return this.mobile.getRelease(id);
  }

  @Patch("mobile-releases/:id")
  updateRelease(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateReleaseSchema)) body: UpdateReleaseInput, @CurrentUser() user: AuthUser) {
    return this.mobile.updateRelease(id, body, user);
  }

  @Delete("mobile-releases/:id")
  @HttpCode(204)
  removeRelease(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.mobile.removeRelease(id, user);
  }
}

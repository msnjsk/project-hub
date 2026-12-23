import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import type { EnvironmentKind, Prisma } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { fieldError, refuseSecretsIn } from "../common/money";
import { PROJECT_REF, projectOrThrow, USER_REF } from "../common/project-access";
import { PrismaService } from "../prisma/prisma.service";
import { BUILD_GUIDE_FIELDS, DEPLOYMENT_GUIDE_FIELDS, guideCompleteness, needsReview } from "./delivery.rules";
import type { BuildGuideInput, CreateDeploymentInput, DeploymentGuideInput, EnvironmentInput, ListDeploymentsQuery, UpdateDeploymentInput } from "./delivery.schemas";

const ENV_ORDER: EnvironmentKind[] = ["LOCAL", "DEVELOPMENT", "STAGING", "PRODUCTION"];
const SERVICE_REF = { select: { id: true, name: true, status: true, domain: true } } as const;

const DEPLOYMENT_INCLUDE = {
  project: PROJECT_REF,
  deployedBy: USER_REF,
  mobileRelease: { select: { id: true, versionName: true, versionCode: true, stage: true, app: { select: { id: true, appName: true, platform: true } } } },
  rollbackOf: { select: { id: true, version: true, deployedAt: true } },
} satisfies Prisma.DeploymentInclude;
type DeploymentRow = Prisma.DeploymentGetPayload<{ include: typeof DEPLOYMENT_INCLUDE }>;

/** Environments, build and deployment guides, and deployment history (PRD §3.11). */
@Injectable()
export class DeploymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  // ── Environments ────────────────────────────────────────────────────────

  async environments(projectId: string) {
    await projectOrThrow(this.prisma, projectId, false);
    const rows = await this.prisma.projectEnvironment.findMany({ where: { projectId }, include: { service: SERVICE_REF } });
    return rows.sort((a, b) => ENV_ORDER.indexOf(a.kind) - ENV_ORDER.indexOf(b.kind));
  }

  async saveEnvironment(projectId: string, kind: EnvironmentKind, input: EnvironmentInput, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    refuseSecretsIn(input);
    await this.assertService(input.hostingServiceId);
    const row = await this.prisma.projectEnvironment.upsert({
      where: { projectId_kind: { projectId, kind } },
      create: { ...input, projectId, kind },
      update: input,
    });
    await this.log(user, projectId, "ENVIRONMENT", row.id, "SAVED", `Saved the ${kind.toLowerCase()} environment`);
    return this.environments(projectId);
  }

  async removeEnvironment(projectId: string, kind: EnvironmentKind, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    const row = await this.prisma.projectEnvironment.findUnique({ where: { projectId_kind: { projectId, kind } } });
    if (!row) throw new NotFoundException("Environment not found.");
    await this.prisma.projectEnvironment.delete({ where: { id: row.id } });
    await this.log(user, projectId, "ENVIRONMENT", row.id, "DELETED", `Removed the ${kind.toLowerCase()} environment`);
  }

  // ── Build guide ─────────────────────────────────────────────────────────

  async buildGuide(projectId: string) {
    await projectOrThrow(this.prisma, projectId, false);
    const guide = await this.prisma.buildGuide.findUnique({ where: { projectId } });
    return { guide, completeness: guideCompleteness(guide, BUILD_GUIDE_FIELDS), needsReview: guide ? needsReview(guide.lastReviewedAt) : true };
  }

  async saveBuildGuide(projectId: string, input: BuildGuideInput, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    refuseSecretsIn(input);
    const row = await this.prisma.buildGuide.upsert({ where: { projectId }, create: { ...input, projectId }, update: input });
    await this.log(user, projectId, "BUILD_GUIDE", row.id, "SAVED", "Updated the build guide");
    return this.buildGuide(projectId);
  }

  // ── Deployment guides ───────────────────────────────────────────────────

  async deploymentGuides(projectId: string) {
    await projectOrThrow(this.prisma, projectId, false);
    const rows = await this.prisma.deploymentGuide.findMany({ where: { projectId }, include: { service: SERVICE_REF } });
    return rows
      .sort((a, b) => ENV_ORDER.indexOf(a.environment) - ENV_ORDER.indexOf(b.environment))
      .map((row) => ({ ...row, completeness: guideCompleteness(row, DEPLOYMENT_GUIDE_FIELDS), needsReview: needsReview(row.lastReviewedAt), hasRollback: Boolean(row.rollbackSteps?.trim()) }));
  }

  async saveDeploymentGuide(projectId: string, environment: EnvironmentKind, input: DeploymentGuideInput, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    refuseSecretsIn(input);
    await this.assertService(input.hostingServiceId);
    const row = await this.prisma.deploymentGuide.upsert({
      where: { projectId_environment: { projectId, environment } },
      create: { ...input, projectId, environment },
      update: input,
    });
    await this.log(user, projectId, "DEPLOYMENT_GUIDE", row.id, "SAVED", `Updated the ${environment.toLowerCase()} deployment guide`);
    return this.deploymentGuides(projectId);
  }

  async removeDeploymentGuide(projectId: string, environment: EnvironmentKind, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    const row = await this.prisma.deploymentGuide.findUnique({ where: { projectId_environment: { projectId, environment } } });
    if (!row) throw new NotFoundException("Deployment guide not found.");
    await this.prisma.deploymentGuide.delete({ where: { id: row.id } });
    await this.log(user, projectId, "DEPLOYMENT_GUIDE", row.id, "DELETED", `Removed the ${environment.toLowerCase()} deployment guide`);
  }

  /** Portfolio view for the "Build & deployment guides" page. */
  async guidesOverview() {
    const projects = await this.prisma.project.findMany({
      where: { archivedAt: null },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        projectCode: true,
        projectType: true,
        buildGuide: true,
        deploymentGuides: { select: { environment: true, rollbackSteps: true, lastReviewedAt: true, deploymentSteps: true, verificationSteps: true, deploymentMethod: true, configurationReferences: true, monitoringChecks: true } },
        environments: { select: { kind: true, baseUrl: true } },
        deployments: { orderBy: { deployedAt: "desc" }, take: 1, select: { id: true, environment: true, version: true, deployedAt: true, result: true } },
      },
    });
    return projects.map(({ buildGuide, deploymentGuides, deployments, ...project }) => ({
      ...project,
      buildGuide: { exists: Boolean(buildGuide), completeness: guideCompleteness(buildGuide, BUILD_GUIDE_FIELDS), needsReview: buildGuide ? needsReview(buildGuide.lastReviewedAt) : true },
      deploymentGuides: deploymentGuides
        .sort((a, b) => ENV_ORDER.indexOf(a.environment) - ENV_ORDER.indexOf(b.environment))
        .map((guide) => ({ environment: guide.environment, completeness: guideCompleteness(guide, DEPLOYMENT_GUIDE_FIELDS), hasRollback: Boolean(guide.rollbackSteps?.trim()), needsReview: needsReview(guide.lastReviewedAt) })),
      lastDeployment: deployments[0] ?? null,
    }));
  }

  // ── Deployments ─────────────────────────────────────────────────────────

  async listDeployments(query: ListDeploymentsQuery) {
    const where: Prisma.DeploymentWhereInput = {
      ...(query.projectId ? { projectId: query.projectId } : { project: { archivedAt: null } }),
      ...(query.environment.length ? { environment: { in: query.environment } } : {}),
      ...(query.result.length ? { result: { in: query.result } } : {}),
    };
    const rows = await this.prisma.deployment.findMany({ where, include: DEPLOYMENT_INCLUDE, orderBy: { deployedAt: "desc" }, take: query.limit });
    return rows.map(presentDeployment);
  }

  async getDeployment(id: string) {
    const row = await this.prisma.deployment.findUnique({ where: { id }, include: { ...DEPLOYMENT_INCLUDE, rollbacks: { select: { id: true, version: true, deployedAt: true } } } });
    if (!row) throw new NotFoundException("Deployment not found.");
    return presentDeployment(row);
  }

  async createDeployment(projectId: string, input: CreateDeploymentInput, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    refuseSecretsIn(input);
    await this.assertLinks(projectId, input.environment, input.deployedAt, input);
    const row = await this.prisma.deployment.create({ data: { ...input, projectId, deployedById: user.id } });
    await this.log(
      user,
      projectId,
      "DEPLOYMENT",
      row.id,
      input.rollbackOfId ? "ROLLED_BACK" : "RECORDED",
      `${input.rollbackOfId ? "Rolled back" : "Deployed"} ${row.version} to ${row.environment.toLowerCase()} (${row.result.toLowerCase().replace("_", " ")})`,
      { environment: row.environment, result: row.result },
    );
    return this.getDeployment(row.id);
  }

  async updateDeployment(id: string, input: UpdateDeploymentInput, user: AuthUser) {
    const current = await this.prisma.deployment.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Deployment not found.");
    await projectOrThrow(this.prisma, current.projectId);
    refuseSecretsIn(input);
    if (input.rollbackOfId === id) fieldError("rollbackOfId", "a deployment cannot roll back to itself");
    await this.assertLinks(current.projectId, input.environment ?? current.environment, input.deployedAt ?? current.deployedAt, {
      mobileReleaseId: input.mobileReleaseId,
      rollbackOfId: input.rollbackOfId,
    });
    const row = await this.prisma.deployment.update({ where: { id }, data: input });
    const action = input.result && input.result !== current.result ? "RESULT_CHANGED" : "UPDATED";
    await this.log(user, row.projectId, "DEPLOYMENT", id, action, action === "RESULT_CHANGED" ? `Deployment ${row.version} is now ${row.result.toLowerCase().replace("_", " ")}` : `Updated deployment ${row.version}`, { from: current.result, to: row.result });
    return this.getDeployment(id);
  }

  async removeDeployment(id: string, user: AuthUser) {
    const current = await this.prisma.deployment.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Deployment not found.");
    await projectOrThrow(this.prisma, current.projectId);
    await this.prisma.deployment.delete({ where: { id } });
    await this.log(user, current.projectId, "DEPLOYMENT", id, "DELETED", `Removed deployment record ${current.version}`);
  }

  private async assertLinks(projectId: string, environment: EnvironmentKind, deployedAt: Date, input: { mobileReleaseId?: string | null; rollbackOfId?: string | null }) {
    if (input.mobileReleaseId) {
      const release = await this.prisma.mobileRelease.findUnique({ where: { id: input.mobileReleaseId }, select: { app: { select: { projectId: true } } } });
      if (!release) throw new NotFoundException("Mobile release not found.");
      if (release.app.projectId !== projectId) fieldError("mobileReleaseId", "must be a release of this project's apps");
    }
    if (input.rollbackOfId) {
      const target = await this.prisma.deployment.findUnique({ where: { id: input.rollbackOfId } });
      if (!target) throw new NotFoundException("The deployment to roll back to was not found.");
      if (target.projectId !== projectId || target.environment !== environment) fieldError("rollbackOfId", "must be an earlier deployment of the same project and environment");
      if (target.deployedAt >= deployedAt) fieldError("rollbackOfId", "must be an earlier deployment");
      if (target.result === "FAILED") throw new BadRequestException(["rollbackOfId: cannot roll back to a failed deployment"]);
    }
  }

  private async assertService(id: string | null | undefined) {
    if (id && !(await this.prisma.hostingService.count({ where: { id } }))) throw new NotFoundException("Hosting service not found.");
  }

  private log(user: AuthUser, projectId: string, entityType: string, entityId: string, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, projectId, entityType, entityId, action, description, metadata });
  }
}

function presentDeployment(row: DeploymentRow & { rollbacks?: { id: string; version: string; deployedAt: Date }[] }) {
  return { ...row, isRollback: Boolean(row.rollbackOfId) };
}

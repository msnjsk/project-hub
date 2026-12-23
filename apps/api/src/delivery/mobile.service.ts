import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type MobilePlatform } from "@prisma/client";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { fieldError, refuseSecretsIn } from "../common/money";
import { PROJECT_REF, projectOrThrow } from "../common/project-access";
import { PrismaService } from "../prisma/prisma.service";
import { packageIdError, stageTimestamps } from "./delivery.rules";
import type { CreateAppInput, CreateReleaseInput, ListAppsQuery, ListReleasesQuery, UpdateAppInput, UpdateReleaseInput } from "./delivery.schemas";

const APP_INCLUDE = {
  project: PROJECT_REF,
  releases: { orderBy: { versionCode: "desc" }, take: 1 },
  _count: { select: { releases: true } },
} satisfies Prisma.MobileAppInclude;
type AppRow = Prisma.MobileAppGetPayload<{ include: typeof APP_INCLUDE }>;

const RELEASE_INCLUDE = {
  app: { select: { id: true, appName: true, platform: true, packageId: true, projectId: true, project: PROJECT_REF } },
  deployments: { select: { id: true, environment: true, deployedAt: true, result: true } },
} satisfies Prisma.MobileReleaseInclude;

/**
 * Android and iOS app records and their release pipeline (PRD §3.12).
 * Signing material is recorded as references only; anything that looks like a
 * key, password or token is refused.
 */
@Injectable()
export class MobileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async listApps(query: ListAppsQuery) {
    const and: Prisma.MobileAppWhereInput[] = [];
    if (query.projectId) and.push({ projectId: query.projectId });
    else and.push({ project: { archivedAt: null } });
    if (query.platform.length) and.push({ platform: { in: query.platform } });
    if (query.search) and.push({ OR: [{ appName: { contains: query.search, mode: "insensitive" } }, { packageId: { contains: query.search, mode: "insensitive" } }] });
    const rows = await this.prisma.mobileApp.findMany({ where: { AND: and }, include: APP_INCLUDE, orderBy: [{ appName: "asc" }, { platform: "asc" }] });
    return rows.map(presentApp);
  }

  async getApp(id: string) {
    const row = await this.prisma.mobileApp.findUnique({ where: { id }, include: APP_INCLUDE });
    if (!row) throw new NotFoundException("Mobile app not found.");
    return presentApp(row);
  }

  async createApp(projectId: string, input: CreateAppInput, user: AuthUser) {
    await projectOrThrow(this.prisma, projectId);
    this.validateApp(input.platform, input.packageId, input);
    const row = await this.unique(() => this.prisma.mobileApp.create({ data: { ...input, projectId } }));
    await this.log(user, projectId, "MOBILE_APP", row.id, "CREATED", `Added ${platformLabel(row.platform)} app ${row.appName}`);
    return this.getApp(row.id);
  }

  async updateApp(id: string, input: UpdateAppInput, user: AuthUser) {
    const current = await this.prisma.mobileApp.findUnique({ where: { id } });
    if (!current) throw new NotFoundException("Mobile app not found.");
    await projectOrThrow(this.prisma, current.projectId);
    this.validateApp(input.platform ?? current.platform, input.packageId ?? current.packageId, input);
    const row = await this.unique(() => this.prisma.mobileApp.update({ where: { id }, data: input }));
    await this.log(user, row.projectId, "MOBILE_APP", id, "UPDATED", `Updated ${platformLabel(row.platform)} app ${row.appName}`, { fields: Object.keys(input) });
    return this.getApp(id);
  }

  async removeApp(id: string, user: AuthUser) {
    const current = await this.prisma.mobileApp.findUnique({ where: { id }, include: { _count: { select: { releases: true } } } });
    if (!current) throw new NotFoundException("Mobile app not found.");
    await projectOrThrow(this.prisma, current.projectId);
    await this.prisma.mobileApp.delete({ where: { id } });
    await this.log(user, current.projectId, "MOBILE_APP", id, "DELETED", `Removed ${platformLabel(current.platform)} app ${current.appName} and ${current._count.releases} release record(s)`);
  }

  // ── Releases ────────────────────────────────────────────────────────────

  async listReleases(query: ListReleasesQuery) {
    const app: Prisma.MobileAppWhereInput = {
      ...(query.projectId ? { projectId: query.projectId } : { project: { archivedAt: null } }),
      ...(query.platform.length ? { platform: { in: query.platform } } : {}),
    };
    return this.prisma.mobileRelease.findMany({
      where: { app, ...(query.stage.length ? { stage: { in: query.stage } } : {}) },
      include: RELEASE_INCLUDE,
      orderBy: [{ updatedAt: "desc" }],
      take: query.limit,
    });
  }

  async appReleases(appId: string) {
    await this.getApp(appId);
    return this.prisma.mobileRelease.findMany({ where: { mobileAppId: appId }, include: RELEASE_INCLUDE, orderBy: { versionCode: "desc" } });
  }

  async getRelease(id: string) {
    const row = await this.prisma.mobileRelease.findUnique({ where: { id }, include: RELEASE_INCLUDE });
    if (!row) throw new NotFoundException("Release not found.");
    return row;
  }

  async createRelease(appId: string, input: CreateReleaseInput, user: AuthUser) {
    const app = await this.prisma.mobileApp.findUnique({ where: { id: appId } });
    if (!app) throw new NotFoundException("Mobile app not found.");
    await projectOrThrow(this.prisma, app.projectId);
    refuseSecretsIn(input);
    // Stores reject a build whose versionCode / build number is not higher than the last one.
    const latest = await this.prisma.mobileRelease.findFirst({ where: { mobileAppId: appId }, orderBy: { versionCode: "desc" }, select: { versionCode: true, versionName: true } });
    if (latest && input.versionCode <= latest.versionCode) {
      throw new ConflictException({
        message: `The ${app.platform === "ANDROID" ? "version code" : "build number"} must be higher than ${latest.versionCode} (${latest.versionName}).`,
        details: { latestVersionCode: latest.versionCode },
      });
    }
    const stamps = stageTimestamps(input.stage, { submittedAt: input.submittedAt, releasedAt: input.releasedAt });
    const row = await this.prisma.mobileRelease.create({ data: { ...input, ...stamps, mobileAppId: appId } });
    await this.log(user, app.projectId, "MOBILE_RELEASE", row.id, "CREATED", `${app.appName} ${row.versionName} (${row.versionCode}) recorded as ${stageLabel(row.stage)}`, { stage: row.stage });
    return this.getRelease(row.id);
  }

  async updateRelease(id: string, input: UpdateReleaseInput, user: AuthUser) {
    const current = await this.prisma.mobileRelease.findUnique({ where: { id }, include: { app: true } });
    if (!current) throw new NotFoundException("Release not found.");
    await projectOrThrow(this.prisma, current.app.projectId);
    refuseSecretsIn(input);
    if (input.versionCode !== undefined && input.versionCode !== current.versionCode) {
      const clash = await this.prisma.mobileRelease.count({ where: { mobileAppId: current.mobileAppId, versionCode: input.versionCode, id: { not: id } } });
      if (clash) throw new ConflictException("Another release of this app already uses that version code.");
    }
    const stage = input.stage ?? current.stage;
    const stamps = stageTimestamps(stage, {
      submittedAt: input.submittedAt === undefined ? current.submittedAt : input.submittedAt,
      releasedAt: input.releasedAt === undefined ? current.releasedAt : input.releasedAt,
    });
    const row = await this.prisma.mobileRelease.update({ where: { id }, data: { ...input, ...stamps } });
    if (input.stage && input.stage !== current.stage) {
      await this.log(user, current.app.projectId, "MOBILE_RELEASE", id, "STAGE_CHANGED", `${current.app.appName} ${row.versionName} moved from ${stageLabel(current.stage)} to ${stageLabel(row.stage)}`, { from: current.stage, to: row.stage });
    } else {
      await this.log(user, current.app.projectId, "MOBILE_RELEASE", id, "UPDATED", `Updated ${current.app.appName} ${row.versionName}`);
    }
    return this.getRelease(id);
  }

  async removeRelease(id: string, user: AuthUser) {
    const current = await this.prisma.mobileRelease.findUnique({ where: { id }, include: { app: true } });
    if (!current) throw new NotFoundException("Release not found.");
    await projectOrThrow(this.prisma, current.app.projectId);
    await this.prisma.mobileRelease.delete({ where: { id } });
    await this.log(user, current.app.projectId, "MOBILE_RELEASE", id, "DELETED", `Removed ${current.app.appName} ${current.versionName}`);
  }

  // ── Helpers ─────────────────────────────────────────────────────────────

  private validateApp(platform: MobilePlatform, packageId: string, input: object) {
    const problem = packageIdError(platform, packageId);
    if (problem) fieldError("packageId", problem);
    refuseSecretsIn(input);
  }

  private async unique<T>(write: () => Promise<T>) {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("An app with that platform and package / bundle ID already exists.");
      throw error;
    }
  }

  private log(user: AuthUser, projectId: string, entityType: string, entityId: string, action: string, description: string, metadata?: Prisma.InputJsonObject) {
    return this.activity.record({ userId: user.id, projectId, entityType, entityId, action, description, metadata });
  }
}

const platformLabel = (platform: MobilePlatform) => (platform === "ANDROID" ? "Android" : "iOS");
const stageLabel = (stage: string) => stage.toLowerCase().replace(/_/g, " ");

function presentApp(row: AppRow) {
  const { releases, ...rest } = row;
  return { ...rest, latestRelease: releases[0] ?? null };
}

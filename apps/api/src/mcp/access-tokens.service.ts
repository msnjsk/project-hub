import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AccessTokenScope } from "@prisma/client";
import { z } from "zod";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { canWrite, createAccessToken, effectiveScope, hashAccessToken, MAX_ACTIVE_TOKENS, tokenState, TOUCH_INTERVAL_MS } from "./access-token.rules";

export const EXPIRY_CHOICES = ["7", "30", "90", "365", "never"] as const;

export const createAccessTokenSchema = z.object({
  name: z.string().trim().min(1, "is required").max(100),
  scope: z.enum(AccessTokenScope).default("READ"),
  expiresIn: z.enum(EXPIRY_CHOICES).default("90"),
});
export type CreateAccessTokenInput = z.infer<typeof createAccessTokenSchema>;

export type TokenPrincipal = {
  user: AuthUser;
  token: { id: string; name: string; scope: AccessTokenScope };
};

const DAY = 86_400_000;
const LIST_SELECT = { id: true, name: true, prefix: true, scope: true, expiresAt: true, lastUsedAt: true, revokedAt: true, createdAt: true } as const;

@Injectable()
export class AccessTokensService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  /** The user's own tokens, newest first. Never includes the token or its hash. */
  async list(user: AuthUser) {
    const rows = await this.prisma.accessToken.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: LIST_SELECT });
    return { items: rows.map((row) => ({ ...row, state: tokenState(row) })), canWrite: canWrite(user.role) };
  }

  /** Creates a token and returns it once. Only its hash is stored. */
  async create(user: AuthUser, input: CreateAccessTokenInput) {
    if (input.scope === "WRITE" && !canWrite(user.role)) throw new ForbiddenException("Viewers can only create read-only tokens.");
    const active = await this.prisma.accessToken.count({
      where: { userId: user.id, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    });
    if (active >= MAX_ACTIVE_TOKENS) throw new ConflictException(`You already have ${MAX_ACTIVE_TOKENS} active tokens. Revoke one first.`);

    const { token, hash, prefix } = createAccessToken();
    const expiresAt = input.expiresIn === "never" ? null : new Date(Date.now() + Number(input.expiresIn) * DAY);
    const row = await this.prisma.accessToken.create({
      data: { userId: user.id, name: input.name, tokenHash: hash, prefix, scope: input.scope, expiresAt },
      select: LIST_SELECT,
    });
    await this.activity.record({
      userId: user.id,
      entityType: "ACCESS_TOKEN",
      entityId: row.id,
      action: "CREATED",
      description: `Created access token "${row.name}" (${row.scope === "WRITE" ? "read and write" : "read only"})`,
      metadata: { scope: row.scope, prefix: row.prefix, expiresAt: row.expiresAt?.toISOString() ?? null },
    });
    return { ...row, state: tokenState(row), token };
  }

  async revoke(user: AuthUser, id: string) {
    const row = await this.prisma.accessToken.findFirst({ where: { id, userId: user.id }, select: LIST_SELECT });
    if (!row) throw new NotFoundException("Token not found.");
    if (row.revokedAt) return { ...row, state: tokenState(row) };
    const updated = await this.prisma.accessToken.update({ where: { id }, data: { revokedAt: new Date() }, select: LIST_SELECT });
    await this.activity.record({
      userId: user.id,
      entityType: "ACCESS_TOKEN",
      entityId: id,
      action: "REVOKED",
      description: `Revoked access token "${row.name}"`,
      metadata: { prefix: row.prefix },
    });
    return { ...updated, state: tokenState(updated) };
  }

  /** Resolves a bearer token to its user, or null when it is unknown, revoked, expired or its user is inactive. */
  async authenticate(token: string): Promise<TokenPrincipal | null> {
    const row = await this.prisma.accessToken.findUnique({ where: { tokenHash: hashAccessToken(token) }, include: { user: true } });
    if (!row || tokenState(row) !== "ACTIVE" || !row.user.isActive) return null;
    if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.accessToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
    }
    const { user } = row;
    return {
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      token: { id: row.id, name: row.name, scope: effectiveScope(row.scope, user.role) },
    };
  }
}

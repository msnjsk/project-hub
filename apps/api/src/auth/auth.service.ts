import { Injectable } from "@nestjs/common";

import { ActivityService } from "../activity/activity.service";
import { env } from "../config/env";
import { PrismaService } from "../prisma/prisma.service";
import type { ChangePasswordInput, LoginInput } from "./auth.schemas";
import type { AuthUser } from "./auth.types";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "./password";
import { createSessionToken, hashSessionToken } from "./session-token";

const SESSION_TTL_MS = env.SESSION_TTL_HOURS * 60 * 60 * 1000;
/** Only write the sliding expiry once a minute, not on every request. */
const TOUCH_INTERVAL_MS = 60 * 1000;

type ClientInfo = { ipAddress?: string | undefined; userAgent?: string | undefined };

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  /** Returns a new session, or null for any failure, without saying which part was wrong. */
  async login(input: LoginInput, client: ClientInfo) {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    const valid = user?.isActive
      ? await verifyPassword(user.passwordHash, input.password)
      : await verifyAgainstDummy(input.password);

    if (!user || !valid) {
      await this.activity.record({
        userId: user?.id ?? null,
        entityType: "AUTH",
        action: "LOGIN_FAILED",
        description: "Failed sign-in attempt",
        metadata: { ipAddress: client.ipAddress ?? null },
      });
      return null;
    }

    const token = createSessionToken();
    const now = Date.now();
    const expiresAt = new Date(now + SESSION_TTL_MS);
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date(now) } } }),
      this.prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: hashSessionToken(token),
          expiresAt,
          ipAddress: client.ipAddress?.slice(0, 64) ?? null,
          userAgent: client.userAgent?.slice(0, 512) ?? null,
        },
      }),
    ]);

    await this.activity.record({
      userId: user.id,
      entityType: "AUTH",
      action: "LOGIN",
      description: `${user.name} signed in`,
      metadata: { ipAddress: client.ipAddress ?? null },
    });

    return { token, expiresAt, user: toAuthUser(user) };
  }

  /** Resolves a cookie token to its user and extends the idle timeout. */
  async validateSession(token: string): Promise<{ user: AuthUser; expiresAt: Date; extended: boolean } | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: { user: true },
    });
    if (!session) return null;

    const now = Date.now();
    if (session.expiresAt.getTime() <= now || !session.user.isActive) {
      await this.prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      return null;
    }

    let expiresAt = session.expiresAt;
    let extended = false;
    if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
      expiresAt = new Date(now + SESSION_TTL_MS);
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date(now), expiresAt },
      });
      extended = true;
    }
    return { user: toAuthUser(session.user), expiresAt, extended };
  }

  /**
   * Changes the signed-in user's password and signs out every other session.
   * Returns false when the current password is wrong.
   */
  async changePassword(user: AuthUser, currentToken: string, input: ChangePasswordInput) {
    const record = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!record || !(await verifyPassword(record.passwordHash, input.currentPassword))) {
      await this.activity.record({ userId: user.id, entityType: "AUTH", action: "PASSWORD_CHANGE_FAILED", description: "Password change refused: wrong current password" });
      return false;
    }
    const passwordHash = await hashPassword(input.newPassword);
    const [, signedOut] = await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
      this.prisma.session.deleteMany({ where: { userId: user.id, tokenHash: { not: hashSessionToken(currentToken) } } }),
    ]);
    await this.activity.record({
      userId: user.id,
      entityType: "AUTH",
      action: "PASSWORD_CHANGED",
      description: `${user.name} changed their password`,
      metadata: { otherSessionsSignedOut: signedOut.count },
    });
    return true;
  }

  async logout(token: string, user?: AuthUser) {
    await this.prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
    if (user) {
      await this.activity.record({
        userId: user.id,
        entityType: "AUTH",
        action: "LOGOUT",
        description: `${user.name} signed out`,
      });
    }
  }
}

function toAuthUser(user: { id: string; name: string; email: string; role: AuthUser["role"] }): AuthUser {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

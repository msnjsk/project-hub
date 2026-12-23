import { createHash, randomBytes } from "node:crypto";

import type { AccessTokenScope, UserRole } from "@prisma/client";

/** Every token starts with this, so secret scanners (and people) can recognise one. */
export const TOKEN_PREFIX = "cph_pat_";
/** How much of the token is kept in clear, to tell tokens apart in the list. */
const DISPLAY_LENGTH = TOKEN_PREFIX.length + 4;
/** Only write last-used once a minute, not on every MCP request. */
export const TOUCH_INTERVAL_MS = 60_000;
export const MAX_ACTIVE_TOKENS = 20;

/** 256 bits of randomness. The raw token is shown once and never stored. */
export function createAccessToken(): { token: string; hash: string; prefix: string } {
  const token = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  return { token, hash: hashAccessToken(token), prefix: token.slice(0, DISPLAY_LENGTH) };
}

export function hashAccessToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The token from an `Authorization: Bearer …` header, or null. */
export function bearerToken(header: string | undefined): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? "");
  const token = match?.[1];
  return token && token.startsWith(TOKEN_PREFIX) && token.length <= 200 ? token : null;
}

/** Viewers can only ever hold read tokens; every other role may write. */
export function canWrite(role: UserRole): boolean {
  return role !== "VIEWER";
}

/** The scope a token really has right now: a user demoted to viewer loses write access at once. */
export function effectiveScope(scope: AccessTokenScope, role: UserRole): AccessTokenScope {
  return scope === "WRITE" && canWrite(role) ? "WRITE" : "READ";
}

export type TokenState = "ACTIVE" | "EXPIRED" | "REVOKED";

export function tokenState(token: { revokedAt: Date | null; expiresAt: Date | null }, now = new Date()): TokenState {
  if (token.revokedAt) return "REVOKED";
  if (token.expiresAt && token.expiresAt.getTime() <= now.getTime()) return "EXPIRED";
  return "ACTIVE";
}

import { createHash, randomBytes } from "node:crypto";

/** 256 bits of randomness, URL-safe. Only the cookie ever holds this value. */
export function createSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the database stores, so a leaked sessions table cannot be replayed. */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

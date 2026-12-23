import type { CookieOptions } from "express";

import { env } from "../config/env";

/** HTTP-only session cookie (PRD §4.2). Secure is on whenever HTTPS is used. */
export function cookieOptions(expires?: Date): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    path: "/",
    ...(expires ? { expires } : {}),
  };
}

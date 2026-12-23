import { ForbiddenException } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";

export const CSRF_HEADER = "x-cph-csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/**
 * Routes that never read the session cookie: they authenticate with a bearer
 * access token, which a browser does not attach on its own, so CSRF cannot apply.
 */
const BEARER_ONLY_PATHS = new Set(["/api/mcp"]);

/**
 * CSRF protection for cookie-authenticated requests (PRD §4.2).
 *
 * State-changing requests must carry a custom header. Browsers cannot attach a
 * custom header to a cross-site request without a CORS preflight, and the API
 * allows no cross-origin requests, so a forged form post or image request fails.
 * When the browser sends an Origin header, it must also be one we trust.
 */
export function csrfMiddleware(allowedOrigins: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method) || BEARER_ONLY_PATHS.has((req.path ?? "").replace(/\/+$/, ""))) return next();
    if (req.get(CSRF_HEADER) !== "1") {
      return next(new ForbiddenException("Missing CSRF header."));
    }
    const origin = req.get("origin");
    if (origin && !allowedOrigins.includes(origin)) {
      return next(new ForbiddenException("Origin not allowed."));
    }
    next();
  };
}

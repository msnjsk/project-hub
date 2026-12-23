import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";

import { env } from "../config/env";
import { AuthService } from "./auth.service";
import { cookieOptions } from "./cookie-options";
import { IS_PUBLIC } from "./public.decorator";

/** Global guard: every route needs a valid session unless it is marked @Public(). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const token = request.cookies?.[env.SESSION_COOKIE_NAME] as string | undefined;
    if (!token) throw new UnauthorizedException("Sign in to continue.");

    const session = await this.auth.validateSession(token);
    if (!session) throw new UnauthorizedException("Your session has expired. Sign in again.");

    if (session.extended) {
      const response = context.switchToHttp().getResponse<Response>();
      response.cookie(env.SESSION_COOKIE_NAME, token, cookieOptions(session.expiresAt));
    }
    request.user = session.user;
    request.sessionToken = token;
    return true;
  }
}

import { Body, Controller, Get, HttpCode, Post, Req, Res, UnauthorizedException } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";

import { fieldError } from "../common/money";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { env } from "../config/env";
import { changePasswordSchema, loginSchema, type ChangePasswordInput, type LoginInput } from "./auth.schemas";
import { AuthService } from "./auth.service";
import type { AuthUser } from "./auth.types";
import { cookieOptions } from "./cookie-options";
import { CurrentUser } from "./current-user.decorator";
import { Public } from "./public.decorator";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Five attempts per minute per client IP (PRD §4.2 login rate limiting). */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("login")
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(body, { ipAddress: req.ip, userAgent: req.get("user-agent") });
    if (!result) throw new UnauthorizedException("Email or password is incorrect.");

    res.cookie(env.SESSION_COOKIE_NAME, result.token, cookieOptions(result.expiresAt));
    return { user: result.user, expiresAt: result.expiresAt };
  }

  @Post("logout")
  @HttpCode(204)
  async logout(@Req() req: Request, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    if (req.sessionToken) await this.auth.logout(req.sessionToken, user);
    res.clearCookie(env.SESSION_COOKIE_NAME, cookieOptions());
  }

  /** Five attempts per minute, like sign-in. Other sessions are signed out. */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("password")
  @HttpCode(204)
  async changePassword(@Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput, @Req() req: Request, @CurrentUser() user: AuthUser) {
    const changed = await this.auth.changePassword(user, req.sessionToken ?? "", body);
    if (!changed) fieldError("currentPassword", "is incorrect");
  }

  @Get("me")
  me(@CurrentUser() user: AuthUser) {
    return { user };
  }
}

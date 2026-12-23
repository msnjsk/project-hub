import { Body, Controller, Delete, Get, HttpCode, Logger, Module, Param, ParseUUIDPipe, Post, Req, Res } from "@nestjs/common";
import { ApiExcludeEndpoint, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";

import { activityContext } from "../activity/activity-context";
import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { Public } from "../auth/public.decorator";
import { BackupsModule, BackupsService } from "../backups/backups.module";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { env } from "../config/env";
import { DeliveryModule } from "../delivery/delivery.module";
import { DeploymentService } from "../delivery/deployment.service";
import { DocumentsModule } from "../documents/documents.module";
import { DocumentsService } from "../documents/documents.service";
import { FinanceModule } from "../finance/finance.module";
import { SubscriptionsService } from "../finance/subscriptions.service";
import { InfrastructureModule } from "../infrastructure/infrastructure.module";
import { RenewalsService } from "../infrastructure/renewals.service";
import { PrismaService } from "../prisma/prisma.service";
import { ProjectsModule } from "../projects/projects.module";
import { ProjectsService } from "../projects/projects.service";
import { MilestonesService } from "../work/milestones.service";
import { PhasesService } from "../work/phases.service";
import { TasksService } from "../work/tasks.service";
import { WorkModule } from "../work/work.module";
import { bearerToken } from "./access-token.rules";
import { AccessTokensService, createAccessTokenSchema, type CreateAccessTokenInput } from "./access-tokens.service";
import { buildHubServer, type HubServices } from "./mcp.tools";

/** Token management, for the signed-in user in the web app. Access tokens cannot reach these routes. */
@ApiTags("access-tokens")
@Controller("access-tokens")
export class AccessTokensController {
  constructor(private readonly tokens: AccessTokensService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.tokens.list(user);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  create(@CurrentUser() user: AuthUser, @Body(new ZodValidationPipe(createAccessTokenSchema)) body: CreateAccessTokenInput) {
    return this.tokens.create(user, body);
  }

  @Delete(":id")
  revoke(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.tokens.revoke(user, id);
  }
}

const jsonRpcError = (res: Response, status: number, message: string) =>
  res.status(status).json({ jsonrpc: "2.0", error: { code: status === 401 ? -32001 : -32000, message }, id: null });

/**
 * The MCP endpoint (Streamable HTTP, stateless). Each request carries a personal
 * access token as `Authorization: Bearer cph_pat_…`; session cookies are not accepted.
 */
@Controller("mcp")
export class McpController {
  private readonly logger = new Logger(McpController.name);
  private readonly allowedOrigins = env.WEB_ORIGIN.split(",").map((origin) => origin.trim());
  private readonly hub: HubServices;

  constructor(
    private readonly tokens: AccessTokensService,
    prisma: PrismaService,
    activity: ActivityService,
    projects: ProjectsService,
    tasks: TasksService,
    phases: PhasesService,
    milestones: MilestonesService,
    deployments: DeploymentService,
    documents: DocumentsService,
    renewals: RenewalsService,
    subscriptions: SubscriptionsService,
    backups: BackupsService,
  ) {
    this.hub = { prisma, activity, projects, tasks, phases, milestones, deployments, documents, renewals, subscriptions, backups };
  }

  @Public()
  @Post()
  @ApiExcludeEndpoint()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async handle(@Req() req: Request, @Res() res: Response) {
    // A browser page on another site must not drive the endpoint (DNS rebinding).
    const origin = req.get("origin");
    if (origin && !this.allowedOrigins.includes(origin)) return jsonRpcError(res, 403, "Origin not allowed.");

    const token = bearerToken(req.get("authorization"));
    const principal = token ? await this.tokens.authenticate(token) : null;
    if (!principal) {
      res.set("WWW-Authenticate", 'Bearer realm="company-project-hub"');
      return jsonRpcError(res, 401, "A valid access token is required. Create one in the hub under Settings → Access tokens.");
    }

    const server = buildHubServer(principal, this.hub);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await activityContext.run({ via: "mcp", tokenId: principal.token.id, tokenName: principal.token.name }, () => transport.handleRequest(req, res, req.body));
    } catch (error) {
      this.logger.warn(`MCP request failed: ${(error as Error).message}`);
      if (!res.headersSent) jsonRpcError(res, 500, "Internal error.");
    }
  }

  /** Stateless server: no server-initiated stream and no sessions to end. */
  @Public()
  @Get()
  @ApiExcludeEndpoint()
  @HttpCode(405)
  stream(@Res() res: Response) {
    res.set("Allow", "POST");
    return jsonRpcError(res, 405, "Method not allowed.");
  }

  @Public()
  @Delete()
  @ApiExcludeEndpoint()
  @HttpCode(405)
  end(@Res() res: Response) {
    res.set("Allow", "POST");
    return jsonRpcError(res, 405, "Method not allowed.");
  }
}

@Module({
  imports: [ProjectsModule, WorkModule, DeliveryModule, DocumentsModule, InfrastructureModule, FinanceModule, BackupsModule],
  controllers: [AccessTokensController, McpController],
  providers: [AccessTokensService],
})
export class McpModule {}

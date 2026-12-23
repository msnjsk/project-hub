import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";

import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { CredentialsService } from "./credentials.service";
import { DomainsService } from "./domains.service";
import { HostingService } from "./hosting.service";
import {
  createAccountSchema,
  createCredentialSchema,
  createDomainSchema,
  createServiceSchema,
  listCredentialsQuerySchema,
  listServicesQuerySchema,
  renewalsQuerySchema,
  serviceProjectsSchema,
  updateAccountSchema,
  updateCredentialSchema,
  updateDomainSchema,
  updateServiceSchema,
  type CreateAccountInput,
  type CreateCredentialInput,
  type CreateDomainInput,
  type CreateServiceInput,
  type ListCredentialsQuery,
  type ListServicesQuery,
  type UpdateAccountInput,
  type UpdateCredentialInput,
  type UpdateDomainInput,
  type UpdateServiceInput,
} from "./infrastructure.schemas";
import { RenewalsService } from "./renewals.service";

const uuid = new ParseUUIDPipe({ version: "4" });
type Links = z.infer<typeof serviceProjectsSchema>;
const linksPipe = new ZodValidationPipe(serviceProjectsSchema);
const searchQuery = z.object({ search: z.string().trim().max(200).optional() });
const domainsQuery = z.object({
  search: z.string().trim().max(200).optional(),
  projectId: z.uuid().optional(),
  expiry: z.enum(["expired", "due"]).optional(),
});

@ApiTags("hosting")
@Controller("hosting")
export class HostingController {
  constructor(
    private readonly hosting: HostingService,
    private readonly renewals: RenewalsService,
  ) {}

  @Get("overview")
  overview() {
    return this.renewals.overview();
  }

  @Get("accounts")
  listAccounts(@Query(new ZodValidationPipe(searchQuery)) query: z.infer<typeof searchQuery>) {
    return this.hosting.listAccounts(query.search);
  }

  @Post("accounts")
  createAccount(@Body(new ZodValidationPipe(createAccountSchema)) body: CreateAccountInput, @CurrentUser() user: AuthUser) {
    return this.hosting.createAccount(body, user);
  }

  @Get("accounts/:id")
  getAccount(@Param("id", uuid) id: string) {
    return this.hosting.getAccount(id);
  }

  @Patch("accounts/:id")
  updateAccount(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateAccountSchema)) body: UpdateAccountInput, @CurrentUser() user: AuthUser) {
    return this.hosting.updateAccount(id, body, user);
  }

  @Delete("accounts/:id")
  @HttpCode(204)
  removeAccount(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.hosting.removeAccount(id, user);
  }

  @Get("services")
  listServices(@Query(new ZodValidationPipe(listServicesQuerySchema)) query: ListServicesQuery) {
    return this.hosting.listServices(query);
  }

  @Post("services")
  createService(@Body(new ZodValidationPipe(createServiceSchema)) body: CreateServiceInput, @CurrentUser() user: AuthUser) {
    return this.hosting.createService(body, user);
  }

  @Get("services/:id")
  getService(@Param("id", uuid) id: string) {
    return this.hosting.getService(id);
  }

  @Patch("services/:id")
  updateService(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateServiceSchema)) body: UpdateServiceInput, @CurrentUser() user: AuthUser) {
    return this.hosting.updateService(id, body, user);
  }

  @Put("services/:id/projects")
  setServiceProjects(@Param("id", uuid) id: string, @Body(linksPipe) body: Links, @CurrentUser() user: AuthUser) {
    return this.hosting.setServiceProjects(id, body.links, user);
  }

  @Delete("services/:id")
  @HttpCode(204)
  removeService(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.hosting.removeService(id, user);
  }
}

@ApiTags("domains")
@Controller("domains")
export class DomainsController {
  constructor(private readonly domains: DomainsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(domainsQuery)) query: z.infer<typeof domainsQuery>) {
    return this.domains.list(query);
  }

  /** Links unlinked domains to the projects whose production (or staging) URL is on them. */
  @Post("link-projects")
  @HttpCode(200)
  linkProjects(@CurrentUser() user: AuthUser) {
    return this.domains.linkToProjects(user);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createDomainSchema)) body: CreateDomainInput, @CurrentUser() user: AuthUser) {
    return this.domains.create(body, user);
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.domains.get(id);
  }

  @Patch(":id")
  update(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateDomainSchema)) body: UpdateDomainInput, @CurrentUser() user: AuthUser) {
    return this.domains.update(id, body, user);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.domains.remove(id, user);
  }
}

@ApiTags("credentials")
@Controller("credentials")
export class CredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(listCredentialsQuerySchema)) query: ListCredentialsQuery) {
    return this.credentials.list(query);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createCredentialSchema)) body: CreateCredentialInput, @CurrentUser() user: AuthUser) {
    return this.credentials.create(body, user);
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.credentials.get(id);
  }

  @Patch(":id")
  update(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateCredentialSchema)) body: UpdateCredentialInput, @CurrentUser() user: AuthUser) {
    return this.credentials.update(id, body, user);
  }

  @Post(":id/verified")
  markVerified(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.credentials.markVerified(id, user);
  }

  @Put(":id/projects")
  setProjects(@Param("id", uuid) id: string, @Body(linksPipe) body: Links, @CurrentUser() user: AuthUser) {
    return this.credentials.setProjects(id, body.links, user);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.credentials.remove(id, user);
  }
}

@ApiTags("renewals")
@Controller("renewals")
export class RenewalsController {
  constructor(private readonly renewals: RenewalsService) {}

  @Get()
  upcoming(@Query(new ZodValidationPipe(renewalsQuerySchema)) query: z.infer<typeof renewalsQuerySchema>) {
    return this.renewals.upcoming(query.days, query.includeExpired);
  }
}

/** /api/projects/:projectId/{hosting,domains,credentials} */
@ApiTags("hosting")
@Controller("projects/:projectId")
export class ProjectInfrastructureController {
  constructor(
    private readonly hosting: HostingService,
    private readonly domains: DomainsService,
    private readonly credentials: CredentialsService,
  ) {}

  @Get("hosting")
  hostingList(@Param("projectId", uuid) projectId: string) {
    return this.hosting.projectHosting(projectId);
  }

  @Put("hosting")
  setHosting(@Param("projectId", uuid) projectId: string, @Body(linksPipe) body: Links, @CurrentUser() user: AuthUser) {
    return this.hosting.setProjectHosting(projectId, body.links, user);
  }

  @Get("domains")
  domainList(@Param("projectId", uuid) projectId: string) {
    return this.domains.projectDomains(projectId);
  }

  @Get("credentials")
  credentialList(@Param("projectId", uuid) projectId: string) {
    return this.credentials.projectCredentials(projectId);
  }
}

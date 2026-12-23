import { Module } from "@nestjs/common";

import { CredentialsService } from "./credentials.service";
import { DomainsService } from "./domains.service";
import { HostingService } from "./hosting.service";
import { CredentialsController, DomainsController, HostingController, ProjectInfrastructureController, RenewalsController } from "./infrastructure.controllers";
import { RenewalsService } from "./renewals.service";

/** Phase 5: hosting, domains, credential references and renewals (PRD §3.9, §3.10). */
@Module({
  controllers: [HostingController, DomainsController, CredentialsController, RenewalsController, ProjectInfrastructureController],
  providers: [HostingService, DomainsService, CredentialsService, RenewalsService],
  exports: [RenewalsService],
})
export class InfrastructureModule {}

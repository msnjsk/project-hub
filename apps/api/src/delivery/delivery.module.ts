import { Module } from "@nestjs/common";

import { DeliveryController, ProjectDeliveryController } from "./delivery.controllers";
import { DeploymentService } from "./deployment.service";
import { MobileService } from "./mobile.service";

/** Phase 6: environments, build and deployment guides, deployment history, mobile apps and releases (PRD §3.11, §3.12). */
@Module({
  controllers: [ProjectDeliveryController, DeliveryController],
  providers: [DeploymentService, MobileService],
  exports: [DeploymentService],
})
export class DeliveryModule {}

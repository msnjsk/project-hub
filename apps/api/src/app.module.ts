import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";

import { ActivityModule } from "./activity/activity.module";
import { AuthModule } from "./auth/auth.module";
import { SessionGuard } from "./auth/session.guard";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { DocumentsModule } from "./documents/documents.module";
import { HealthController } from "./health/health.controller";
import { PrismaModule } from "./prisma/prisma.module";
import { ProjectsModule } from "./projects/projects.module";
import { ImportsModule } from "./imports/imports.module";
import { McpModule } from "./mcp/mcp.module";
import { IntegrationsModule } from "./integrations/hostinger.module";
import { WorkModule } from "./work/work.module";
import { DeliveryModule } from "./delivery/delivery.module";
import { BackupsModule } from "./backups/backups.module";
import { DashboardModule } from "./dashboard/dashboard.module";
import { SystemModule } from "./system/system.module";
import { FinanceModule } from "./finance/finance.module";
import { ReportsModule } from "./reports/reports.controller";
import { InfrastructureModule } from "./infrastructure/infrastructure.module";
import { SettingsModule } from "./settings/settings.service";

@Module({
  imports: [
    // Default: 300 requests per minute per IP. Login overrides this with a stricter limit.
    ThrottlerModule.forRoot([{ name: "default", ttl: 60_000, limit: 300 }]),
    PrismaModule,
    ActivityModule,
    AuthModule,
    ProjectsModule,
    ImportsModule,
    IntegrationsModule,
    DocumentsModule,
    WorkModule,
    SettingsModule,
    InfrastructureModule,
    DeliveryModule,
    FinanceModule,
    ReportsModule,
    DashboardModule,
    BackupsModule,
    SystemModule,
    McpModule,
  ],
  controllers: [HealthController],
  providers: [
    // Guards run in this order: rate limit first, then the session check.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}

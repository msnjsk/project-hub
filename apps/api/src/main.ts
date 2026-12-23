import "reflect-metadata";

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";

import { AppModule } from "./app.module";
import { appVersion } from "./backups/backup.config";
import { csrfMiddleware } from "./common/middleware/csrf.middleware";
import { env } from "./config/env";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: env.NODE_ENV === "production" ? ["log", "warn", "error"] : ["log", "warn", "error", "debug"],
  });

  // Behind nginx, trust exactly as many proxy hops as configured so req.ip is the real client.
  app.set("trust proxy", env.TRUST_PROXY_HOPS);
  app.disable("x-powered-by");
  app.setGlobalPrefix("api");
  // Markdown documents are sent as JSON; the default 100 kB is too small for long guides.
  app.useBodyParser("json", { limit: "2mb" });
  app.use(cookieParser());
  app.use(csrfMiddleware(env.WEB_ORIGIN.split(",").map((origin) => origin.trim())));
  app.enableShutdownHooks();

  if (env.NODE_ENV !== "production") {
    const config = new DocumentBuilder()
      .setTitle("Company Project Hub API")
      .setVersion(appVersion())
      .addCookieAuth(env.SESSION_COOKIE_NAME)
      .build();
    SwaggerModule.setup("api/docs", app, SwaggerModule.createDocument(app, config));
  }

  // Configuration warnings at start-up. They name settings, never their values.
  if (env.NODE_ENV === "production") {
    if (!env.BACKUP_ENCRYPTION_KEY) Logger.warn("BACKUP_ENCRYPTION_KEY is not set: backups are disabled (docs/backup-restore.md)", "Bootstrap");
    if (!env.COOKIE_SECURE && env.WEB_ORIGIN.split(",").some((origin) => origin.trim().startsWith("https://"))) {
      Logger.warn("The app is served over HTTPS but COOKIE_SECURE is false", "Bootstrap");
    }
  }

  await app.listen(env.API_PORT, "0.0.0.0");
  Logger.log(`API listening on port ${env.API_PORT}`, "Bootstrap");
}

void bootstrap();

import { Injectable, Logger } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

import { PrismaService } from "../prisma/prisma.service";
import { activityContext } from "./activity-context";

export type ActivityEntry = {
  userId?: string | null;
  projectId?: string | null;
  entityType: string;
  entityId?: string | null;
  action: string;
  /** A safe, human-readable description. Never include secret values. */
  description?: string;
  metadata?: Prisma.InputJsonObject;
};

/** Writes the audit trail (PRD §3.16). A failed write is logged, never thrown. */
@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(entry: ActivityEntry): Promise<void> {
    const origin = activityContext.getStore();
    try {
      await this.prisma.activityLog.create({
        data: {
          userId: entry.userId ?? null,
          projectId: entry.projectId ?? null,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          action: entry.action,
          description: entry.description ?? null,
          metadata: origin ? { ...entry.metadata, via: origin.via, tokenName: origin.tokenName } : (entry.metadata ?? {}),
        },
      });
    } catch (error) {
      this.logger.warn(`Could not record activity ${entry.entityType}.${entry.action}: ${(error as Error).message}`);
    }
  }
}

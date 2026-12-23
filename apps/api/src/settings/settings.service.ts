import { Body, Controller, Get, Global, Injectable, Module, Put } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Prisma } from "@prisma/client";
import { z } from "zod";

import { ActivityService } from "../activity/activity.service";
import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { PrismaService } from "../prisma/prisma.service";

export const DEFAULT_REMINDER_DAYS = [30, 15, 7];
const REMINDER_KEY = "renewal_reminder_days";

const reminderSettingsSchema = z.object({
  days: z
    .array(z.number().int().min(1).max(365))
    .min(1)
    .max(6)
    .transform((days) => [...new Set(days)].sort((a, b) => b - a)),
});

/** Small key/value settings shared by the inventory and finance modules. Never holds secrets. */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
  ) {}

  async get<T>(key: string, fallback: T, valid: (value: unknown) => value is T): Promise<T> {
    const row = await this.prisma.appSetting.findUnique({ where: { key } });
    return row && valid(row.value) ? row.value : fallback;
  }

  async set(key: string, value: Prisma.InputJsonValue, user: AuthUser) {
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
    await this.activity.record({ userId: user.id, entityType: "SETTING", entityId: key, action: "UPDATED", description: `Changed setting ${key}`, metadata: { value } });
  }

  reminderDays(): Promise<number[]> {
    return this.get(REMINDER_KEY, DEFAULT_REMINDER_DAYS, (value): value is number[] => Array.isArray(value) && value.length > 0 && value.every((item) => Number.isInteger(item) && item > 0));
  }

  async setReminderDays(days: number[], user: AuthUser) {
    await this.set(REMINDER_KEY, days, user);
    return { days };
  }
}

@ApiTags("settings")
@Controller("settings")
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get("renewal-reminders")
  async reminders() {
    return { days: await this.settings.reminderDays(), defaults: DEFAULT_REMINDER_DAYS };
  }

  @Put("renewal-reminders")
  setReminders(@Body(new ZodValidationPipe(reminderSettingsSchema)) body: z.infer<typeof reminderSettingsSchema>, @CurrentUser() user: AuthUser) {
    return this.settings.setReminderDays(body.days, user);
  }
}

@Global()
@Module({
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}

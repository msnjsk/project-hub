import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiTags } from "@nestjs/swagger";
import { SubscriptionCategory } from "@prisma/client";
import type { Response } from "express";
import { z } from "zod";

import type { AuthUser } from "../auth/auth.types";
import { CurrentUser } from "../auth/current-user.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { env } from "../config/env";
import { fileHeaders } from "../documents/documents.controller";
import type { UploadedFileData } from "../documents/documents.service";
import { ExpensesService } from "./expenses.service";
import {
  allocationsSchema,
  createExpenseSchema,
  createSubscriptionSchema,
  invoiceBodySchema,
  listExpensesQuerySchema,
  listSubscriptionsQuerySchema,
  updateExpenseSchema,
  updateSubscriptionSchema,
  type AllocationsInput,
  type CreateExpenseInput,
  type CreateSubscriptionInput,
  type InvoiceBody,
  type ListExpensesQuery,
  type ListSubscriptionsQuery,
  type UpdateExpenseInput,
  type UpdateSubscriptionInput,
} from "./finance.schemas";
import { SubscriptionsService } from "./subscriptions.service";

const uuid = new ParseUUIDPipe({ version: "4" });
const upload = () => FileInterceptor("file", { limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1, fields: 10 } });

function sendFile(res: Response, file: { bytes: Buffer; fileName: string; mimeType: string }) {
  fileHeaders(res, file.mimeType, "attachment", file.fileName);
  return new StreamableFile(file.bytes);
}

const dashboardQuerySchema = z.object({ category: z.enum(SubscriptionCategory).optional() });

@ApiTags("finance")
@Controller("subscriptions")
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(listSubscriptionsQuerySchema)) query: ListSubscriptionsQuery) {
    return this.subscriptions.list(query);
  }

  /** GET /api/subscriptions/dashboard?category=LLM_AI — totals for one category, or all when omitted. */
  @Get("dashboard")
  dashboard(@Query(new ZodValidationPipe(dashboardQuerySchema)) query: z.infer<typeof dashboardQuerySchema>) {
    return this.subscriptions.dashboard(query.category);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createSubscriptionSchema)) body: CreateSubscriptionInput, @CurrentUser() user: AuthUser) {
    return this.subscriptions.create(body, user);
  }

  @Get("invoices/:invoiceId/file")
  async invoiceFile(@Param("invoiceId", uuid) invoiceId: string, @Res({ passthrough: true }) res: Response) {
    return sendFile(res, await this.subscriptions.invoiceFile(invoiceId));
  }

  @Delete("invoices/:invoiceId")
  @HttpCode(204)
  removeInvoice(@Param("invoiceId", uuid) invoiceId: string, @CurrentUser() user: AuthUser) {
    return this.subscriptions.removeInvoice(invoiceId, user);
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.subscriptions.get(id);
  }

  @Patch(":id")
  update(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateSubscriptionSchema)) body: UpdateSubscriptionInput, @CurrentUser() user: AuthUser) {
    return this.subscriptions.update(id, body, user);
  }

  @Put(":id/projects")
  setProjects(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(allocationsSchema)) body: AllocationsInput, @CurrentUser() user: AuthUser) {
    return this.subscriptions.setProjects(id, body, user);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.subscriptions.remove(id, user);
  }

  @Get(":id/invoices")
  invoices(@Param("id", uuid) id: string) {
    return this.subscriptions.invoices(id);
  }

  /** Multipart: file? (PDF, PNG or JPEG), invoiceDate, amount, currency?, invoiceNumber?, notes? */
  @Post(":id/invoices")
  @UseInterceptors(upload())
  addInvoice(@Param("id", uuid) id: string, @UploadedFile() file: UploadedFileData | undefined, @Body(new ZodValidationPipe(invoiceBodySchema)) body: InvoiceBody, @CurrentUser() user: AuthUser) {
    return this.subscriptions.addInvoice(id, file, body, user);
  }
}

@ApiTags("finance")
@Controller("expenses")
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  list(@Query(new ZodValidationPipe(listExpensesQuerySchema)) query: ListExpensesQuery) {
    return this.expenses.list(query);
  }

  @Get("summary")
  summary() {
    return this.expenses.summary();
  }

  @Get("recurring")
  recurring() {
    return this.expenses.recurring();
  }

  @Post()
  create(@Body(new ZodValidationPipe(createExpenseSchema)) body: CreateExpenseInput, @CurrentUser() user: AuthUser) {
    return this.expenses.create(body, user);
  }

  @Get(":id")
  get(@Param("id", uuid) id: string) {
    return this.expenses.get(id);
  }

  @Patch(":id")
  update(@Param("id", uuid) id: string, @Body(new ZodValidationPipe(updateExpenseSchema)) body: UpdateExpenseInput, @CurrentUser() user: AuthUser) {
    return this.expenses.update(id, body, user);
  }

  @Delete(":id")
  @HttpCode(204)
  remove(@Param("id", uuid) id: string, @CurrentUser() user: AuthUser) {
    return this.expenses.remove(id, user);
  }

  @Post(":id/receipt")
  @UseInterceptors(upload())
  attach(@Param("id", uuid) id: string, @UploadedFile() file: UploadedFileData | undefined, @CurrentUser() user: AuthUser) {
    return this.expenses.attach(id, file, user);
  }

  @Get(":id/receipt")
  async receipt(@Param("id", uuid) id: string, @Res({ passthrough: true }) res: Response) {
    return sendFile(res, await this.expenses.receipt(id));
  }
}

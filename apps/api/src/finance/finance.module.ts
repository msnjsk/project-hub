import { Module } from "@nestjs/common";

import { DocumentsModule } from "../documents/documents.module";
import { ExpensesService } from "./expenses.service";
import { ExpensesController, SubscriptionsController } from "./finance.controllers";
import { FinanceFilesService } from "./finance-files.service";
import { SubscriptionsService } from "./subscriptions.service";

/** Phase 7: subscriptions, invoices and expenses (PRD §3.13). */
@Module({
  imports: [DocumentsModule],
  controllers: [SubscriptionsController, ExpensesController],
  providers: [SubscriptionsService, ExpensesService, FinanceFilesService],
  exports: [SubscriptionsService, ExpensesService],
})
export class FinanceModule {}

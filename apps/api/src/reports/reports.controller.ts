import { Controller, Get, Module, Param, Query, Res, StreamableFile } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { z } from "zod";

import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { fileHeaders } from "../documents/documents.controller";
import { FinanceModule } from "../finance/finance.module";
import { InfrastructureModule } from "../infrastructure/infrastructure.module";
import { toCsv, toMarkdown } from "./report-format";
import { ReportsService } from "./reports.service";

const formatQuery = z.object({ format: z.enum(["json", "csv", "md"]).optional() });
const keyPipe = new ZodValidationPipe(z.string().regex(/^[a-z-]{1,40}$/, "unknown report"));

@ApiTags("reports")
@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  catalogue() {
    return this.reports.catalogue();
  }

  /** The report as JSON, or ?format=csv|json|md as a download. */
  @Get(":key")
  async report(@Param("key", keyPipe) key: string, @Query(new ZodValidationPipe(formatQuery)) query: z.infer<typeof formatQuery>, @Res({ passthrough: true }) res: Response) {
    const report = await this.reports.generate(key);
    if (!query.format) return report;
    const stamp = report.generatedAt.slice(0, 10);
    if (query.format === "csv") {
      fileHeaders(res, "text/csv; charset=utf-8", "attachment", `cph-${key}-${stamp}.csv`);
      return new StreamableFile(Buffer.from(toCsv(report), "utf8"));
    }
    if (query.format === "md") {
      fileHeaders(res, "text/markdown; charset=utf-8", "attachment", `cph-${key}-${stamp}.md`);
      return new StreamableFile(Buffer.from(toMarkdown(report), "utf8"));
    }
    fileHeaders(res, "application/json; charset=utf-8", "attachment", `cph-${key}-${stamp}.json`);
    return new StreamableFile(Buffer.from(JSON.stringify(report, null, 2), "utf8"));
  }
}

/** Phase 7: reports and exports (PRD §3.15). */
@Module({
  imports: [FinanceModule, InfrastructureModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}

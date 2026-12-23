"use client";

import { Download, FileBarChart2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/features/infrastructure/shared";
import { useApi } from "@/hooks/use-api";

import { reportsApi, type Report } from "./api";

export function ReportsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const catalogue = useApi("reports:catalogue", reportsApi.catalogue);
  const selected = params.get("report") ?? catalogue.data?.[0]?.key ?? null;
  const report = useApi(selected ? `report:${selected}` : null, () => reportsApi.get(selected!));

  return (
    <div>
      <PageHeader title="Reports" description="Portfolio, delivery, infrastructure and finance reports. Each can be downloaded as CSV, JSON or Markdown." />
      <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Reports" className="space-y-1">
          {(catalogue.data ?? []).map((item) => (
            <button
              key={item.key}
              type="button"
              aria-current={selected === item.key}
              onClick={() => router.replace(`/reports?report=${item.key}`, { scroll: false })}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${selected === item.key ? "bg-primary/8 font-semibold text-primary" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"}`}
            >
              <FileBarChart2 className="h-3.5 w-3.5 shrink-0" />
              {item.title}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {report.loading && !report.data ? (
            <p className="text-xs text-muted-foreground">Building the report…</p>
          ) : report.error ? (
            <EmptyState title="The report could not be built">{report.error.message}</EmptyState>
          ) : report.data ? (
            <ReportView report={report.data} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ReportView({ report }: { report: Report }) {
  const cell = (value: string | number | boolean | null | undefined) => (value === null || value === undefined || value === "" ? "—" : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value));
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{report.title}</h2>
          <p className="text-[11px] text-muted-foreground">{report.description} Generated {new Date(report.generatedAt).toLocaleString()}.</p>
        </div>
        <div className="flex gap-1.5">
          {(["csv", "json", "md"] as const).map((format) => (
            <Button key={format} asChild size="sm" variant="outline" className="h-8 text-[11px]">
              <a href={reportsApi.downloadUrl(report.key, format)} download><Download className="mr-1 h-3 w-3" /> {format === "md" ? "Markdown" : format.toUpperCase()}</a>
            </Button>
          ))}
        </div>
      </div>
      {Object.keys(report.summary).length > 0 && (
        <dl className="mb-3 flex flex-wrap gap-2">
          {Object.entries(report.summary).map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border bg-card px-3 py-2">
              <dt className="text-[10px] text-muted-foreground">{label}</dt>
              <dd className="text-sm font-semibold">{cell(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {!report.rows.length ? (
        <EmptyState title="No rows in this report yet" />
      ) : (
        <div className="max-h-[65vh] overflow-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-border bg-card text-[11px] text-muted-foreground">
              <tr>{report.columns.map((column) => <th key={column.key} className="whitespace-nowrap px-3 py-2 font-medium">{column.label}</th>)}</tr>
            </thead>
            <tbody>
              {report.rows.map((row, index) => (
                <tr key={index} className="border-b border-border last:border-0">
                  {report.columns.map((column) => <td key={column.key} className="px-3 py-2 align-top">{cell(row[column.key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

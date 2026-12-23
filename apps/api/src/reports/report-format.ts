export type Cell = string | number | boolean | null;
export type Column = { key: string; label: string };
export type Report = {
  key: string;
  title: string;
  description: string;
  generatedAt: string;
  columns: Column[];
  rows: Record<string, Cell>[];
  /** Headline figures shown above the table, e.g. { "Open tasks": 12 }. */
  summary: Record<string, Cell>;
};

/**
 * CSV with RFC 4180 quoting. Cells that a spreadsheet would run as a formula
 * (= + - @, tab, carriage return) are prefixed with an apostrophe.
 */
export function toCsv(report: Report): string {
  const escape = (value: Cell) => {
    if (value === null || value === undefined) return "";
    let text = String(value);
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [report.columns.map((column) => escape(column.label)).join(",")];
  for (const row of report.rows) lines.push(report.columns.map((column) => escape(row[column.key] ?? null)).join(","));
  // BOM so Excel opens UTF-8 correctly.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function toMarkdown(report: Report): string {
  const cell = (value: Cell) => (value === null || value === undefined || value === "" ? "—" : String(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " "));
  const parts = [`# ${report.title}`, "", report.description, "", `Generated ${report.generatedAt.replace("T", " ").slice(0, 16)} UTC`, ""];
  const summary = Object.entries(report.summary);
  if (summary.length) {
    for (const [label, value] of summary) parts.push(`- **${label}:** ${cell(value)}`);
    parts.push("");
  }
  if (!report.rows.length) {
    parts.push("_No rows._");
  } else {
    parts.push(`| ${report.columns.map((column) => cell(column.label)).join(" | ")} |`);
    parts.push(`| ${report.columns.map(() => "---").join(" | ")} |`);
    for (const row of report.rows) parts.push(`| ${report.columns.map((column) => cell(row[column.key] ?? null)).join(" | ")} |`);
  }
  return `${parts.join("\n")}\n`;
}

/** "a: 1, b: 2" for per-currency totals. */
export const formatTotals = (totals: Record<string, number>) =>
  Object.entries(totals)
    .map(([currency, amount]) => `${currency} ${amount.toFixed(2)}`)
    .join(", ") || "0";

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { toCsv, toMarkdown, type Report } from "../reports/report-format";
import { chargeDates, costItems, costOverview, parseCycle } from "./cost-sources";
import { annualEquivalent, inspectReceipt, lastMonths, monthlyEquivalent, nextRenewal, recurringMonthly, sumByCurrency } from "./finance.rules";

describe("subscription costs", () => {
  it("normalises billing cycles to monthly and annual", () => {
    assert.equal(monthlyEquivalent(1200, "ANNUAL"), 100);
    assert.equal(monthlyEquivalent(300, "QUARTERLY"), 100);
    assert.equal(monthlyEquivalent(20, "MONTHLY"), 20);
    assert.equal(monthlyEquivalent(500, "ONE_TIME"), 0);
    assert.equal(monthlyEquivalent(null, "MONTHLY"), 0);
    assert.equal(annualEquivalent(10, "MONTHLY"), 120);
    assert.equal(recurringMonthly(90, "QUARTERLY"), 30);
    assert.equal(recurringMonthly(90, "NONE"), 0);
  });

  it("sums per currency without converting", () => {
    assert.deepEqual(sumByCurrency([{ amount: 10.1, currency: "USD" }, { amount: 0.2, currency: "USD" }, { amount: 500, currency: "INR" }]), { USD: 10.3, INR: 500 });
  });

  it("rolls a past renewal forward by its cycle", () => {
    const from = new Date("2026-12-22T00:00:00Z");
    assert.equal(nextRenewal(new Date("2026-01-15T00:00:00Z"), "MONTHLY", from)?.toISOString().slice(0, 10), "2027-01-15");
    assert.equal(nextRenewal(new Date("2025-03-01T00:00:00Z"), "ANNUAL", from)?.toISOString().slice(0, 10), "2027-03-01");
    assert.equal(nextRenewal(new Date("2027-02-01T00:00:00Z"), "MONTHLY", from)?.toISOString().slice(0, 10), "2027-02-01");
    assert.equal(nextRenewal(null, "MONTHLY", from), null);
  });

  it("lists the last months oldest first", () => {
    assert.deepEqual(lastMonths(3, new Date("2027-01-10T00:00:00Z")), ["2026-11", "2026-12", "2027-01"]);
  });

  it("recognises receipts by content", () => {
    assert.equal(inspectReceipt(Buffer.from("%PDF-1.7 ..."))?.extension, "pdf");
    assert.equal(inspectReceipt(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.extension, "png");
    assert.equal(inspectReceipt(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.extension, "jpg");
    assert.equal(inspectReceipt(Buffer.from("<svg onload=alert(1)>")), null);
  });
});

describe("report export", () => {
  const report: Report = {
    key: "t",
    title: "Test",
    description: "A test report",
    generatedAt: "2026-12-22T10:00:00.000Z",
    columns: [{ key: "name", label: "Name" }, { key: "amount", label: "Amount" }],
    rows: [{ name: "=HYPERLINK(\"http://x\")", amount: 5 }, { name: "Comma, \"quoted\"", amount: null }, { name: "a|b", amount: 1 }],
    summary: { Total: 6 },
  };

  it("writes CSV with a BOM, quoting and formula neutralising", () => {
    const csv = toCsv(report);
    assert.ok(csv.startsWith("\uFEFFName,Amount\r\n"));
    assert.ok(csv.includes(`"'=HYPERLINK(""http://x"")",5`));
    assert.ok(csv.includes(`"Comma, ""quoted""",`));
  });

  it("writes Markdown with escaped pipes and the summary", () => {
    const md = toMarkdown(report);
    assert.ok(md.startsWith("# Test"));
    assert.ok(md.includes("- **Total:** 6"));
    assert.ok(md.includes("a\\|b"));
  });
});

describe("live recurring costs", () => {
  const assertMatch = (actual: object | undefined, expected: Record<string, unknown>) => {
    assert.ok(actual);
    for (const [key, value] of Object.entries(expected)) assert.deepEqual((actual as Record<string, unknown>)[key], value, key);
  };
  const now = new Date("2026-12-23T10:00:00Z");
  const project = { id: "p1", projectCode: "CN-001", name: "Charge Near" };

  it("reads free-text hosting billing cycles", () => {
    assert.equal(parseCycle("ANNUAL"), "ANNUAL");
    assert.equal(parseCycle("12 months"), "ANNUAL");
    assert.equal(parseCycle("Yearly"), "ANNUAL");
    assert.equal(parseCycle("24 months"), "ANNUAL");
    assert.equal(parseCycle("monthly"), "MONTHLY");
    assert.equal(parseCycle("1 month"), "MONTHLY");
    assert.equal(parseCycle("Quarterly"), "QUARTERLY");
    assert.equal(parseCycle("6 months"), "SEMI_ANNUAL");
    assert.equal(parseCycle("one-time"), "ONE_TIME");
    assert.equal(parseCycle(null), null);
    assert.equal(parseCycle("whenever"), null);
  });

  const items = costItems(
    {
      hosting: [
        { id: "h1", name: "Business hosting", cost: "1200.00", currency: "INR", billingCycle: "ANNUAL", renewalDate: new Date("2027-06-18"), account: { provider: "Hostinger" }, projects: [{ project }] },
        { id: "h2", name: "No cycle", cost: 600, currency: "INR", billingCycle: null, renewalDate: null, account: null, projects: [] },
        { id: "h3", name: "No cost", cost: null, currency: "INR", billingCycle: "ANNUAL", renewalDate: null, account: null, projects: [] },
      ],
      domains: [{ id: "d1", name: "chargenear.in", registrar: "Hostinger", renewalCost: 899, currency: "INR", expiryDate: new Date("2027-01-05"), project }],
      subscriptions: [{ id: "s1", provider: "Anthropic", productName: "Claude Code", category: "DEVELOPER_TOOLS", amount: 20, currency: "USD", billingCycle: "MONTHLY", billingDate: null, renewalDate: new Date("2026-11-16"), projects: [] }],
      expenses: [
        { id: "e1", name: "Backup storage", provider: null, category: "HOSTING", amount: 300, currency: "INR", recurrence: "QUARTERLY", expenseDate: new Date("2026-10-01"), project: null },
        { id: "e2", name: "Laptop", provider: null, category: "HARDWARE", amount: 90000, currency: "INR", recurrence: "NONE", expenseDate: new Date("2026-10-01"), project: null },
      ],
    },
    now,
  );

  it("picks up hosting, domains, subscriptions and recurring expenses, not one-off ones", () => {
    assert.deepEqual(items.map((item) => item.id).sort(), ["d1", "e1", "h1", "h2", "h3", "s1"]);
    const hosting = items.find((item) => item.id === "h1")!;
    assertMatch(hosting, { source: "HOSTING", provider: "Hostinger", amount: 1200, monthly: 100, annual: 1200, nextCharge: "2027-06-18", cycleAssumed: false });
    assert.equal(hosting.projects[0].projectCode, "CN-001");
    assertMatch(items.find((item) => item.id === "h2"), { cycle: "ANNUAL", cycleAssumed: true, monthly: 50 });
    assertMatch(items.find((item) => item.id === "d1"), { source: "DOMAIN", category: "DOMAIN", annual: 899 });
    // A past renewal date rolls forward by the billing cycle.
    assertMatch(items.find((item) => item.id === "s1"), { category: "SOFTWARE", nextCharge: "2027-01-16" });
    assertMatch(items.find((item) => item.id === "e1"), { source: "EXPENSE", nextCharge: "2027-01-01", monthly: 100 });
  });

  it("projects charges and totals per currency without converting", () => {
    const overview = costOverview(items, now);
    assert.deepEqual(overview.monthly, { INR: 324.92, USD: 20 });
    assert.equal(overview.missingCost, 1);
    assert.equal(overview.upcoming.length, 12);
    assert.equal(overview.upcoming[0].month, "2026-12");
    const january = overview.upcoming.find((month) => month.month === "2027-01")!;
    assert.deepEqual(january.totals, { INR: 899 + 300, USD: 20 });
    assert.deepEqual(overview.upcoming.find((month) => month.month === "2027-06")!.totals, { INR: 1200, USD: 20 });
    // Due within 30 days of 23 Dec: the domain (5 Jan), the backup (1 Jan) and Claude (16 Jan).
    assert.deepEqual(overview.dueSoon, { totals: { INR: 1199, USD: 20 }, count: 3 });
    assert.deepEqual(overview.bySource, { HOSTING: 3, DOMAIN: 1, SUBSCRIPTION: 1, EXPENSE: 1 });
  });

  it("lists a monthly charge every month and skips items without a cost or date", () => {
    const monthly = items.find((item) => item.id === "s1")!;
    assert.deepEqual(chargeDates(monthly, new Date("2027-01-01"), new Date("2027-04-01")).map((date) => date.toISOString().slice(0, 10)), ["2027-01-16", "2027-02-16", "2027-03-16"]);
    assert.deepEqual(chargeDates(items.find((item) => item.id === "h3")!, new Date("2026-01-01"), new Date("2028-01-01")), []);
  });
});

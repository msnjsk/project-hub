import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { calculatedProgress, createsCycle, isTaskOverdue, milestoneRisk, outstandingMandatory, parseCriteria, phaseActualDates, phaseRisk, taskCompletedAt, today } from "./work.rules";

const NOW = new Date("2026-12-22T10:00:00Z");
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("task rules", () => {
  it("sets completedAt only for DONE and keeps the first one", () => {
    assert.equal(taskCompletedAt("IN_PROGRESS", null, NOW), null);
    assert.equal(taskCompletedAt("DONE", { status: "TODO", completedAt: null }, NOW), NOW);
    const earlier = new Date("2026-12-01T00:00:00Z");
    assert.equal(taskCompletedAt("DONE", { status: "DONE", completedAt: earlier }, NOW), earlier);
  });

  it("is overdue only when open and due before today", () => {
    assert.equal(isTaskOverdue({ status: "TODO", dueDate: day("2026-12-21") }, NOW), true);
    assert.equal(isTaskOverdue({ status: "TODO", dueDate: day("2026-12-22") }, NOW), false);
    assert.equal(isTaskOverdue({ status: "DONE", dueDate: day("2026-12-01") }, NOW), false);
    assert.equal(isTaskOverdue({ status: "CANCELLED", dueDate: day("2026-12-01") }, NOW), false);
    assert.equal(isTaskOverdue({ status: "TODO", dueDate: null }, NOW), false);
  });

  it("calculates progress without cancelled tasks", () => {
    assert.equal(calculatedProgress([]), null);
    assert.equal(calculatedProgress([{ status: "CANCELLED" }]), null);
    assert.equal(calculatedProgress([{ status: "DONE" }, { status: "TODO" }, { status: "CANCELLED" }]), 50);
    assert.equal(calculatedProgress([{ status: "DONE" }, { status: "DONE" }, { status: "REVIEW" }]), 67);
  });

  it("detects dependency cycles, including indirect ones", () => {
    const edges = new Map([["b", ["c"]], ["c", ["d"]]]);
    assert.equal(createsCycle("a", ["b"], edges), false);
    assert.equal(createsCycle("d", ["b"], edges), true);
    assert.equal(createsCycle("a", ["a"], edges), true);
  });
});

describe("phase and milestone rules", () => {
  it("fills actual dates once", () => {
    assert.deepEqual(phaseActualDates("IN_PROGRESS", { actualStart: null, actualEnd: null }, NOW), { actualStart: today(NOW) });
    assert.deepEqual(phaseActualDates("COMPLETED", { actualStart: day("2026-11-01"), actualEnd: null }, NOW), { actualEnd: today(NOW) });
    assert.deepEqual(phaseActualDates("PENDING", { actualStart: null, actualEnd: null }, NOW), {});
  });

  it("flags overdue and at-risk phases", () => {
    const base = { status: "IN_PROGRESS" as const, plannedStart: day("2026-12-01"), plannedEnd: day("2026-12-31"), progress: 60, blockers: null };
    assert.equal(phaseRisk({ ...base, plannedEnd: day("2026-12-20") }, NOW).level, "overdue");
    assert.equal(phaseRisk(base, NOW).level, null);
    assert.equal(phaseRisk({ ...base, progress: 10 }, NOW).level, "at_risk");
    assert.deepEqual(phaseRisk({ ...base, status: "BLOCKED" }, NOW).reasons, ["Blocked"]);
    assert.equal(phaseRisk({ ...base, status: "COMPLETED", plannedEnd: day("2026-12-01") }, NOW).level, null);
  });

  it("flags milestones due within a week with open tasks", () => {
    assert.equal(milestoneRisk({ status: "PENDING", dueDate: day("2026-12-20") }, 0, NOW).level, "overdue");
    assert.equal(milestoneRisk({ status: "PENDING", dueDate: day("2026-12-26") }, 2, NOW).level, "at_risk");
    assert.equal(milestoneRisk({ status: "PENDING", dueDate: day("2026-12-26") }, 0, NOW).level, null);
    assert.equal(milestoneRisk({ status: "COMPLETED", dueDate: day("2026-12-01") }, 3, NOW).level, null);
  });

  it("parses criteria defensively and lists open mandatory ones", () => {
    const criteria = parseCriteria([{ label: "Docs" }, { label: "Tests", done: true }, { label: "Nice", mandatory: false }, { nope: 1 }, "x"]);
    assert.equal(criteria.length, 3);
    assert.deepEqual(outstandingMandatory(criteria), ["Docs"]);
    assert.deepEqual(parseCriteria(null), []);
  });
});

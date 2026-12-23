import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BUILD_GUIDE_FIELDS, guideCompleteness, needsReview, packageIdError, stageTimestamps } from "./delivery.rules";

describe("mobile rules", () => {
  it("validates Android package names and iOS bundle ids", () => {
    assert.equal(packageIdError("ANDROID", "com.company.app"), null);
    assert.ok(packageIdError("ANDROID", "com.1company.app"));
    assert.ok(packageIdError("ANDROID", "app"));
    assert.equal(packageIdError("IOS", "com.company.my-app"), null);
    assert.ok(packageIdError("IOS", "com company"));
    assert.ok(packageIdError("ANDROID", `a.${"b".repeat(260)}`));
  });

  it("stamps submitted and released dates once", () => {
    const now = new Date("2026-12-22T00:00:00Z");
    assert.deepEqual(stageTimestamps("INTERNAL_TESTING", { submittedAt: null, releasedAt: null }, now), { submittedAt: null, releasedAt: null });
    assert.deepEqual(stageTimestamps("STORE_REVIEW", { submittedAt: null, releasedAt: null }, now), { submittedAt: now, releasedAt: null });
    assert.deepEqual(stageTimestamps("PUBLISHED", { submittedAt: null, releasedAt: null }, now), { submittedAt: now, releasedAt: now });
    const earlier = new Date("2026-12-01T00:00:00Z");
    assert.deepEqual(stageTimestamps("PRODUCTION", { submittedAt: earlier, releasedAt: null }, now), { submittedAt: earlier, releasedAt: now });
  });
});

describe("guides", () => {
  it("measures completeness by filled fields", () => {
    assert.equal(guideCompleteness(null, BUILD_GUIDE_FIELDS), 0);
    assert.equal(guideCompleteness({ runtime: "Node 22", prerequisites: "  ", buildCommands: "npm run build", buildOutput: "dist/" }, BUILD_GUIDE_FIELDS), 38);
  });

  it("asks for a review after 180 days", () => {
    const now = new Date("2026-12-22T00:00:00Z");
    assert.equal(needsReview(null, now), true);
    assert.equal(needsReview(new Date("2026-10-01T00:00:00Z"), now), false);
    assert.equal(needsReview(new Date("2026-06-01T00:00:00Z"), now), true);
  });
});

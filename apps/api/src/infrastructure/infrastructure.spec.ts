import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DOMAIN_PATTERN, IP_PATTERN, daysUntil, expiryState, reminderBucket, vaultAccessUrl } from "./infrastructure.rules";

const NOW = new Date("2026-12-22T15:00:00Z");
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("expiry", () => {
  it("counts whole days from today", () => {
    assert.equal(daysUntil(day("2026-12-22"), NOW), 0);
    assert.equal(daysUntil(day("2027-01-21"), NOW), 30);
    assert.equal(daysUntil(day("2026-12-20"), NOW), -2);
    assert.equal(daysUntil(null, NOW), null);
  });

  it("classifies dates", () => {
    assert.equal(expiryState(day("2026-12-21"), 30, NOW), "expired");
    assert.equal(expiryState(day("2027-01-21"), 30, NOW), "due_soon");
    assert.equal(expiryState(day("2027-01-22"), 30, NOW), "ok");
    assert.equal(expiryState(null, 30, NOW), "none");
  });

  it("puts renewals in the tightest reminder window", () => {
    assert.equal(reminderBucket(5, [30, 15, 7]), 7);
    assert.equal(reminderBucket(10, [7, 30, 15]), 15);
    assert.equal(reminderBucket(31, [30, 15, 7]), null);
    assert.equal(reminderBucket(-1, [30]), null);
  });
});

describe("vault links", () => {
  it("passes https references through and fills the template for ids", () => {
    assert.equal(vaultAccessUrl("https://vault.example.com/item/1", undefined), "https://vault.example.com/item/1");
    assert.equal(vaultAccessUrl("abc-123", "https://vault.example.com/#/vault?itemId={id}"), "https://vault.example.com/#/vault?itemId=abc-123");
    assert.equal(vaultAccessUrl("abc-123", undefined), null);
  });

  it("never links to unsafe schemes or plain http hosts", () => {
    assert.equal(vaultAccessUrl("javascript:alert(1)", "https://v/{id}"), null);
    assert.equal(vaultAccessUrl("http://evil.example.com/x", undefined), null);
    assert.equal(vaultAccessUrl("http://localhost:8080/item", undefined), "http://localhost:8080/item");
  });
});

describe("patterns", () => {
  it("accepts host names and rejects URLs", () => {
    assert.ok(DOMAIN_PATTERN.test("app.example.co.in"));
    assert.ok(!DOMAIN_PATTERN.test("https://example.com"));
    assert.ok(!DOMAIN_PATTERN.test("-bad.example.com"));
    assert.ok(!DOMAIN_PATTERN.test("example"));
  });

  it("accepts IPv4 and IPv6", () => {
    assert.ok(IP_PATTERN.test("10.0.0.12"));
    assert.ok(IP_PATTERN.test("2001:db8::1"));
    assert.ok(!IP_PATTERN.test("300.1.1.1"));
  });
});

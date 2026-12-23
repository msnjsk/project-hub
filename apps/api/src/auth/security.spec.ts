import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { csrfMiddleware } from "../common/middleware/csrf.middleware";
import { hashPassword, verifyAgainstDummy, verifyPassword } from "./password";
import { createSessionToken, hashSessionToken } from "./session-token";

describe("password hashing", () => {
  it("uses argon2id and verifies only the right password", async () => {
    const hash = await hashPassword("correct horse battery staple");
    assert.match(hash, /^\$argon2id\$/);
    assert.equal(await verifyPassword(hash, "correct horse battery staple"), true);
    assert.equal(await verifyPassword(hash, "wrong password"), false);
  });

  it("treats a malformed hash as a failed check", async () => {
    assert.equal(await verifyPassword("not-a-hash", "anything"), false);
    assert.equal(await verifyAgainstDummy("anything"), false);
  });
});

describe("session tokens", () => {
  it("are random and stored only as a SHA-256 hash", () => {
    const a = createSessionToken();
    const b = createSessionToken();
    assert.notEqual(a, b);
    assert.ok(a.length >= 43);
    assert.match(hashSessionToken(a), /^[0-9a-f]{64}$/);
    assert.notEqual(hashSessionToken(a), a);
  });
});

describe("csrf middleware", () => {
  const run = (method: string, headers: Record<string, string>, path = "/api/projects") => {
    let result: unknown = "not-called";
    const req = { method, path, get: (name: string) => headers[name.toLowerCase()] } as never;
    csrfMiddleware(["http://localhost:3000"])(req, {} as never, (err?: unknown) => {
      result = err;
    });
    return result;
  };

  it("lets safe methods through", () => assert.equal(run("GET", {}), undefined));
  it("rejects a POST without the header", () => assert.ok(run("POST", {}) instanceof Error));
  it("rejects a POST from another origin", () =>
    assert.ok(run("POST", { "x-cph-csrf": "1", origin: "https://evil.example" }) instanceof Error));
  it("accepts a POST with the header from the app origin", () =>
    assert.equal(run("POST", { "x-cph-csrf": "1", origin: "http://localhost:3000" }), undefined));
  it("skips only the bearer-token MCP endpoint", () => {
    assert.equal(run("POST", {}, "/api/mcp"), undefined);
    assert.equal(run("POST", {}, "/api/mcp/"), undefined);
    assert.ok(run("POST", {}, "/api/mcpx") instanceof Error);
    assert.ok(run("POST", {}, "/api/access-tokens") instanceof Error);
  });
});

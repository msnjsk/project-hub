import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { HostingerClient, type HostingerSnapshot } from "./hostinger.client";
import { billingCycle, buildPlan, dnsProviderFrom, matchDomainSubscriptions, matchEmailSubscriptions, megabytes, orderStatus, planLabel, projectForDomain, uniqueDomains, vpsStatus, type Existing } from "./hostinger.rules";

/** Responses shaped like the examples in Hostinger's OpenAPI spec (v10.2.0). */
export const FIXTURE = {
  "/api/billing/v1/subscriptions": [
    { id: "SubVps1", name: "KVM 2", status: "active", billing_period: 12, billing_period_unit: "month", currency_code: "INR", total_price: 719900, renewal_price: 899900, is_auto_renewed: true, created_at: "2025-02-27T11:54:22Z", expires_at: "2027-02-27T11:54:22Z", next_billing_at: "2027-02-20T11:54:22Z" },
    { id: "SubHost1", name: "Business Web Hosting", status: "active", billing_period: 1, billing_period_unit: "year", currency_code: "INR", total_price: 359900, renewal_price: 479900, is_auto_renewed: false, created_at: "2025-01-01T00:00:00Z", expires_at: "2027-01-01T00:00:00Z", next_billing_at: null },
    { id: "SubMail1", name: "Starter Business Email", status: "in_trial", billing_period: 1, billing_period_unit: "year", currency_code: "INR", total_price: 0, renewal_price: 46800, is_auto_renewed: true, created_at: "2025-01-02T10:00:05Z", expires_at: null, next_billing_at: "2026-01-02T10:00:05Z" },
    { id: "SubDom1", name: "Domain registration (acme-shop.com)", status: "active", billing_period: 1, billing_period_unit: "year", currency_code: "INR", total_price: 89900, renewal_price: 129900, is_auto_renewed: true, created_at: "2025-01-01T00:00:00Z", expires_at: "2027-01-05T00:00:00Z", next_billing_at: null },
  ],
  "/api/vps/v1/virtual-machines": [
    { id: 17923, firewall_group_id: null, subscription_id: "SubVps1", data_center_id: 29, plan: "KVM 2", hostname: "srv17923.hstgr.cloud", state: "running", actions_lock: "unlocked", cpus: 2, memory: 8192, disk: 102400, bandwidth: 8589934592, ns1: "1.1.1.1", ns2: "8.8.8.8", ipv4: [{ id: 1, address: "203.0.113.10", ptr: null }], ipv6: [{ id: 2, address: "2001:db8::10", ptr: null }], template: { id: 1, name: "Ubuntu 24.04 LTS", description: "", documentation: null }, created_at: "2025-02-27T11:54:22Z" },
  ],
  "/api/vps/v1/data-centers": [{ id: 29, name: "phx", location: "us", city: "Phoenix", continent: "North America" }],
  "/api/hosting/v1/orders": { data: [{ id: 12345, client_id: 67890, subscription_id: "SubHost1", created_at: "2025-01-01T00:00:00+00:00", plan: { name: "hostinger_business" }, status: "active" }], meta: { current_page: 1, per_page: 100, total: 1 } },
  "/api/hosting/v1/websites": {
    data: [
      { domain: "acme-shop.com", vhost_type: "main", is_enabled: true, username: "u1", client_id: 67890, order_id: 12345, created_at: "2025-01-01T00:00:00+00:00", root_directory: null, parent_domain: null, website_type: "wordpress", horizons_uuid: null },
      { domain: "blog.acme-shop.com", vhost_type: "subdomain", is_enabled: true, username: "u1", client_id: 67890, order_id: 12345, created_at: "2025-01-01T00:00:00+00:00", root_directory: null, parent_domain: "acme-shop.com", website_type: "wordpress", horizons_uuid: null },
    ],
    meta: { current_page: 1, per_page: 100, total: 2 },
  },
  "/api/domains/v1/portfolio": [
    { id: 1, domain: "acme-shop.com", type: "domain", status: "active", created_at: "2025-01-05T00:00:00Z", expires_at: "2027-01-05T00:00:00Z", verification: null, folders: [] },
    { id: 2, domain: "acme-api.dev", type: "domain", status: "active", created_at: "2025-03-01T00:00:00Z", expires_at: "2026-03-01T00:00:00Z", verification: null, folders: [] },
    { id: 3, domain: "old-thing.net", type: "domain", status: "deleted", created_at: "2020-01-01T00:00:00Z", expires_at: null, verification: null, folders: [] },
    { id: 4, domain: null, type: "domain", status: "pending_setup", created_at: "2026-01-01T00:00:00Z", expires_at: null, verification: null, folders: [] },
  ],
  "/api/mail/v1/orders": {
    data: [{ id: "OR1a2b3c", status: "active", is_trial: true, seats: 2, domain: { id: "DO1", name: "acme-shop.com" }, plan: { name: "starter_business", title: "Starter Business Email" }, has_pending_upgrade: false, created_at: "2025-01-02T10:00:00Z", expires_at: null }],
    meta: { current_page: 1, per_page: 100, total: 1 },
  },
  "/api/mail/v1/orders/OR1a2b3c/mailboxes": {
    data: [{ id: "AC1", address: "info@acme-shop.com", status: "active", status_reason: null, is_catchall: false, created_at: "2025-01-03T10:00:00Z", updated_at: "2025-01-03T10:00:00Z" }],
    meta: { current_page: 1, per_page: 100, total: 1 },
  },
  "/api/domains/v1/portfolio/acme-shop.com": { domain: "acme-shop.com", status: "active", name_servers: { ns1: "ns1.dns-parking.com", ns2: "ns2.dns-parking.com" }, registered_at: "2025-01-05T00:00:00Z", expires_at: "2027-01-05T00:00:00Z" },
  "/api/domains/v1/portfolio/acme-api.dev": { domain: "acme-api.dev", status: "active", name_servers: { ns1: "ada.ns.cloudflare.com", ns2: "bob.ns.cloudflare.com" }, registered_at: "2025-03-01T00:00:00Z", expires_at: "2026-03-01T00:00:00Z" },
} as const;

export function fixtureFetcher(requests: { url: string; method: string; auth: string | null }[] = []): typeof fetch {
  return (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const headers = new Headers(init?.headers);
    requests.push({ url: input, method: init?.method ?? "GET", auth: headers.get("authorization") });
    const body = (FIXTURE as Record<string, unknown>)[url.pathname];
    return body === undefined ? new Response("{}", { status: 404 }) : Response.json(body);
  }) as unknown as typeof fetch;
}

const empty: Existing = { accounts: [], services: [], domains: [], projects: [] };

async function snapshot(): Promise<HostingerSnapshot> {
  return new HostingerClient("test-token", fixtureFetcher()).snapshot();
}

describe("hostinger rules", () => {
  it("maps small values", () => {
    assert.equal(billingCycle({ billing_period: 12, billing_period_unit: "month" }), "ANNUAL");
    assert.equal(billingCycle({ billing_period: 1, billing_period_unit: "year" }), "ANNUAL");
    assert.equal(billingCycle({ billing_period: 3, billing_period_unit: "month" }), "QUARTERLY");
    assert.equal(billingCycle({ billing_period: 30, billing_period_unit: "day" }), null);
    assert.equal(megabytes(8192), "8 GB");
    assert.equal(megabytes(1536), "1.5 GB");
    assert.equal(megabytes(512), "512 MB");
    assert.equal(vpsStatus("running"), "ACTIVE");
    assert.equal(vpsStatus("stopped"), "INACTIVE");
    assert.equal(vpsStatus("suspended"), "SUSPENDED");
    assert.equal(vpsStatus("destroyed"), "DECOMMISSIONED");
    assert.equal(orderStatus("cancelled"), "DECOMMISSIONED");
    assert.equal(planLabel("hostinger_business"), "Business");
    assert.equal(dnsProviderFrom({ domain: "x", status: "active", name_servers: { ns1: "ns1.dns-parking.com" } }), "Hostinger");
    assert.equal(dnsProviderFrom({ domain: "x", status: "active", name_servers: { ns1: "ns-1.awsdns-01.org" } }), "Amazon Route 53");
    assert.equal(dnsProviderFrom(undefined), null);
  });

  it("matches projects to domains by their URLs", () => {
    const projects = [
      { id: "p1", projectCode: "SHOP", productionUrl: "https://www.acme-shop.com", stagingUrl: null },
      { id: "p2", projectCode: "BLOG", productionUrl: "https://blog.acme-shop.com/", stagingUrl: null },
      { id: "p3", projectCode: "API", productionUrl: null, stagingUrl: "https://staging.acme-api.dev" },
    ];
    assert.equal(projectForDomain("acme-shop.com", projects)?.id, "p1");
    assert.equal(projectForDomain("acme-api.dev", projects)?.id, "p3");
    assert.equal(projectForDomain("other.com", projects), null);
  });

  it("plans a first sync: one account, a VPS, a hosting plan and the live domains", async () => {
    const snap = await snapshot();
    const plan = buildPlan(snap, { ...empty, projects: [{ id: "p1", projectCode: "SHOP", productionUrl: "https://acme-shop.com", stagingUrl: null }] });
    assert.deepEqual(plan.items.map((item) => [item.kind, item.action, item.label]), [
      ["account", "create", "Hostinger"],
      ["service", "create", "srv17923.hstgr.cloud"],
      ["service", "create", "Business · acme-shop.com"],
      ["service", "create", "Starter Business Email · acme-shop.com"],
      ["domain", "create", "acme-shop.com"],
      ["domain", "create", "acme-api.dev"],
    ]);
    const vps = plan.items[1]!.data;
    assert.deepEqual(
      [vps.serverIp, vps.operatingSystem, vps.cpu, vps.ram, vps.storage, vps.status, vps.renewalDate, vps.cost, vps.currency, vps.billingCycle],
      ["203.0.113.10", "Ubuntu 24.04 LTS", "2 vCPU", "8 GB", "100 GB", "ACTIVE", "2027-02-20", 8999, "INR", "ANNUAL"],
    );
    assert.match(String(plan.items[1]!.createOnly.notes), /Phoenix, US/);
    const hosting = plan.items[2]!.data;
    assert.deepEqual([hosting.serviceType, hosting.domain, hosting.renewalDate, hosting.cost], ["SHARED_HOSTING", "acme-shop.com", "2027-01-01", 4799]);
    const mail = plan.items[3]!;
    assert.deepEqual(
      [mail.ref, mail.data.serviceType, mail.data.domain, mail.data.status, mail.data.cost, mail.data.renewalDate, mail.data.billingCycle],
      ["hostinger:email:OR1a2b3c", "EMAIL", "acme-shop.com", "ACTIVE", 468, "2026-01-02", "ANNUAL"],
    );
    assert.equal(mail.detail, "Email · 1 of 2 mailboxes in use · trial · active");
    assert.match(String(mail.createOnly.notes), /info@acme-shop\.com/);
    const shop = plan.items[4]!.data;
    assert.deepEqual(
      [shop.registrar, shop.serviceRef, shop.projectId, shop.registeredOn, shop.expiryDate, shop.autoRenew, shop.dnsProvider, shop.renewalCost],
      ["Hostinger", "hostinger:hosting:12345", "p1", "2025-01-05", "2027-01-05", true, "Hostinger", 1299],
    );
    const api = plan.items[5]!.data;
    assert.deepEqual([api.dnsProvider, api.autoRenew, api.serviceRef, api.projectId], ["Cloudflare", null, null, null]);
  });

  it("updates only what changed and never overrides links made by hand", async () => {
    const snap = await snapshot();
    const existing: Existing = {
      accounts: [{ id: "a1", provider: "hostinger", accountName: "Main Hostinger", accountIdentifier: null, externalRef: null }],
      services: [
        { id: "s1", name: "Production VPS", serviceType: "VPS", hostingAccountId: "a1", domain: null, serverIp: "203.0.113.10", operatingSystem: "Ubuntu 22.04", cpu: "2 vCPU", ram: "8 GB", storage: "100 GB", status: "ACTIVE", renewalDate: new Date("2027-02-20T00:00:00Z"), cost: { toString: () => "8999.00" }, currency: "INR", billingCycle: "ANNUAL", externalRef: null },
      ],
      domains: [
        { id: "d1", name: "acme-shop.com", registrar: "Hostinger", hostingAccountId: "a1", hostingServiceId: "s1", projectId: "pX", registeredOn: null, expiryDate: new Date("2026-01-05T00:00:00Z"), autoRenew: true, dnsProvider: "Hostinger", renewalCost: null, currency: "INR" },
      ],
      projects: [{ id: "p1", projectCode: "SHOP", productionUrl: "https://acme-shop.com", stagingUrl: null }],
    };
    const plan = buildPlan(snap, existing);
    const byRef = new Map(plan.items.map((item) => [item.ref, item]));
    const account = byRef.get("hostinger:account")!;
    assert.equal(account.existingId, "a1");
    assert.deepEqual(account.changes.map((c) => c.field), ["provider", "accountIdentifier"]);
    const vps = byRef.get("hostinger:vps:17923")!;
    assert.equal(vps.existingId, "s1", "adopted by IP");
    assert.deepEqual(vps.changes, [{ field: "operatingSystem", from: "Ubuntu 22.04", to: "Ubuntu 24.04 LTS" }]);
    const shop = byRef.get("hostinger:domain:acme-shop.com")!;
    assert.equal(shop.action, "update");
    assert.deepEqual(shop.changes.map((c) => c.field).sort(), ["expiryDate", "registeredOn", "renewalCost"]);
  });
});

describe("hostinger domain subscriptions", () => {
  const sub = (id: string, name: string, next: string) =>
    ({ id, name, status: "active", billing_period: 1, billing_period_unit: "year", currency_code: "INR", total_price: 100, renewal_price: 151644, is_auto_renewed: true, created_at: "2025-01-01T00:00:00Z", expires_at: null, next_billing_at: `${next}T10:00:00Z` }) as const;

  it("pairs extension-named subscriptions with the domain they renew", () => {
    // Hostinger bills each renewal some weeks before the domain expires.
    const subs = [sub("c1", ".COM Domain", "2027-11-04"), sub("c2", ".COM Domain", "2027-10-23"), sub("c3", ".COM Domain", "2027-06-05"), sub("i1", ".IN Domain", "2027-12-23"), sub("e1", "Starter Business Email", "2027-11-19")];
    const matched = matchDomainSubscriptions(
      [
        { name: "alpha.com", expiresAt: "2027-07-02T00:00:00Z" },
        { name: "beta.com", expiresAt: "2027-11-19T00:00:00Z" },
        { name: "gamma.com", expiresAt: "2027-12-01T00:00:00Z" },
        { name: "delta.in", expiresAt: "2027-12-23T00:00:00Z" },
        { name: "free.com", expiresAt: null },
        { name: "far.in", expiresAt: "2028-12-23T00:00:00Z" },
      ],
      subs,
    );
    assert.deepEqual(Object.fromEntries([...matched].map(([name, s]) => [name, s.id])), { "alpha.com": "c3", "beta.com": "c2", "gamma.com": "c1", "delta.in": "i1" });
  });

  it("keeps one entry per domain, preferring the registered one", () => {
    const unique = uniqueDomains([
      { id: 1, domain: "shop.com", type: "free_domain", status: "active", created_at: "2025-01-01T00:00:00Z", expires_at: null },
      { id: 2, domain: "shop.com", type: "domain", status: "active", created_at: "2025-06-01T00:00:00Z", expires_at: "2027-06-01T00:00:00Z" },
      { id: 3, domain: "Other.net.", type: "domain", status: "expired", created_at: "2020-01-01T00:00:00Z", expires_at: "2021-01-01T00:00:00Z" },
    ]);
    assert.deepEqual(unique.map(({ name, entry }) => [name, entry.id]), [["shop.com", 2], ["other.net", 3]]);
  });
});

describe("hostinger email subscriptions", () => {
  const sub = (id: string, created: string, next: string) =>
    ({ id, name: "Starter Business Email", status: "in_trial", billing_period: 1, billing_period_unit: "year", currency_code: "INR", total_price: 0, renewal_price: 46800, is_auto_renewed: true, created_at: created, expires_at: null, next_billing_at: next }) as const;

  it("pairs each email order with the subscription bought with it", () => {
    const subs = [sub("m1", "2026-10-01T08:00:00Z", "2027-10-01T08:00:00Z"), sub("m2", "2026-10-27T09:00:00Z", "2027-10-27T09:00:00Z"), sub("m3", "2026-11-19T07:00:00Z", "2027-11-19T07:00:00Z")];
    const matched = matchEmailSubscriptions(
      [
        { id: "B", createdAt: "2026-10-27T09:00:30Z", expiresAt: null },
        { id: "A", createdAt: "2026-10-01T08:01:00Z", expiresAt: null },
        { id: "C", createdAt: "2026-05-01T00:00:00Z", expiresAt: "2027-11-25T00:00:00Z" },
      ],
      [...subs, { ...sub("x", "2026-10-01T08:00:00Z", "2027-10-01T08:00:00Z"), name: ".COM Domain" }],
    );
    assert.deepEqual(Object.fromEntries([...matched].map(([order, s]) => [order, s.id])), { A: "m1", B: "m2", C: "m3" });
  });
});

describe("hostinger client", () => {
  it("only sends GET requests to Hostinger with the bearer token", async () => {
    const requests: { url: string; method: string; auth: string | null }[] = [];
    const snap = await new HostingerClient("test-token", fixtureFetcher(requests)).snapshot();
    assert.ok(requests.length >= 8);
    assert.ok(requests.every((request) => request.method === "GET" && request.url.startsWith("https://developers.hostinger.com/api/") && request.auth === "Bearer test-token"));
    assert.equal(snap.virtualMachines.length, 1);
    assert.equal(Object.keys(snap.domainDetails).length, 2, "no details call for deleted or unnamed domains");
  });

  it("explains a missing or rejected token and waits out a short rate limit", async () => {
    await assert.rejects(new HostingerClient(undefined).snapshot(), /HOSTINGER_API_TOKEN/);
    const rejected = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
    await assert.rejects(new HostingerClient("bad", rejected).snapshot(), /rejected HOSTINGER_API_TOKEN/);
    let calls = 0;
    const waits: number[] = [];
    const limited = (async () => (++calls === 1 ? new Response("{}", { status: 429, headers: { "retry-after": "3" } }) : Response.json([]))) as unknown as typeof fetch;
    const result = await new HostingerClient("t", limited, async (ms) => void waits.push(ms)).get<unknown[]>("/api/billing/v1/subscriptions");
    assert.deepEqual(result, []);
    assert.deepEqual(waits, [3000]);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hostOf, projectForDomain } from "./domain-links";

const project = (id: string, productionUrl: string | null, stagingUrl: string | null = null) => ({ id, projectCode: id.toUpperCase(), productionUrl, stagingUrl });

describe("domain to project links", () => {
  it("reads the host from a URL", () => {
    assert.equal(hostOf("https://WWW.ChargeNear.in/app?x=1"), "chargenear.in");
    assert.equal(hostOf("not a url"), null);
    assert.equal(hostOf(null), null);
  });

  it("prefers the production URL, exact hosts, then subdomains", () => {
    const projects = [project("cn", "https://chargenear.in"), project("app", "https://app.billsynix.com"), project("stage", null, "https://zutbot.com")];
    assert.equal(projectForDomain("chargenear.in", projects)?.id, "cn");
    assert.equal(projectForDomain("billsynix.com", projects)?.id, "app");
    assert.equal(projectForDomain("zutbot.com", projects)?.id, "stage");
    assert.equal(projectForDomain("peoplecity.in", projects), null);
    assert.equal(projectForDomain("near.in", projects), null, "a suffix that is not a whole label does not match");
  });

  it("leaves a domain alone when two projects match equally", () => {
    assert.equal(projectForDomain("shop.com", [project("a", "https://shop.com"), project("b", "https://shop.com/admin")]), null);
    assert.equal(projectForDomain("shop.com", [project("a", "https://a.shop.com"), project("b", "https://b.shop.com")]), null);
    assert.equal(projectForDomain("shop.com", [project("a", "https://shop.com"), project("b", "https://b.shop.com")])?.id, "a");
  });
});

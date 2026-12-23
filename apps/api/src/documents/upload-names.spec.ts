import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decodeUploadName } from "./document-files";
import { scanForSecrets } from "./secret-scan";

describe("upload file names", () => {
  it("re-decodes UTF-8 names that multer read as Latin-1", () => {
    const original = "Rechnung März – 2026.pdf";
    const mangled = Buffer.from(original, "utf8").toString("latin1");
    assert.equal(decodeUploadName(mangled), original);
  });

  it("leaves plain and already-decoded names alone", () => {
    assert.equal(decodeUploadName("invoice.pdf"), "invoice.pdf");
    assert.equal(decodeUploadName("ünïcode ✓.pdf"), "ünïcode ✓.pdf");
    // Genuine Latin-1 that is not valid UTF-8 stays as it was.
    assert.equal(decodeUploadName("caf\u00e9.pdf"), "caf\u00e9.pdf");
  });
});

describe("secret scan: camelCase assignments", () => {
  // Assembled at run time so this file does not look like it holds a secret.
  const value = "Xy7" + "q".repeat(10) + "9z";

  it("finds signing passwords written in build files", () => {
    assert.equal(scanForSecrets(`storePassword = "${value}"`).length, 1);
    assert.equal(scanForSecrets(`keyPassword: '${value}'`).length, 1);
    assert.equal(scanForSecrets(`clientSecret=${value}`).length, 1);
  });

  it("ignores values read from the environment or properties", () => {
    assert.equal(scanForSecrets('storePassword = System.getenv("STORE_PASSWORD")').length, 0);
    assert.equal(scanForSecrets('keyPassword = project.findProperty("KEY_PASSWORD")').length, 0);
    assert.equal(scanForSecrets("storePassword = keystoreProperties['storePassword']").length, 0);
    assert.equal(scanForSecrets("apiToken: providers.environmentVariable(\"TOKEN\")").length, 0);
  });
});

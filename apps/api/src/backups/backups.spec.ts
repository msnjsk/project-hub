import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { after, before, describe, it } from "node:test";

import { readArchive, writeArchive, type ArchiveEntry } from "./archive";
import { ARCHIVE_NAME, archiveName, backupsToKeep, compareCounts, dailyRunDue, keyFingerprint, safeToolError, splitCommand, toolConnection } from "./backup.rules";

const entry = (name: string, content: string | Buffer): ArchiveEntry => {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
  return { name, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), open: () => Readable.from([bytes]) };
};

describe("backup rules", () => {
  it("splits command settings without a shell", () => {
    assert.deepEqual(splitCommand("pg_dump"), ["pg_dump"]);
    assert.deepEqual(splitCommand('docker exec -i "my db" pg_dump'), ["docker", "exec", "-i", "my db", "pg_dump"]);
    assert.deepEqual(splitCommand("a ''  b"), ["a", "", "b"]);
    assert.deepEqual(splitCommand("x; rm -rf /"), ["x;", "rm", "-rf", "/"]);
    assert.throws(() => splitCommand('a "b'));
    assert.throws(() => splitCommand("   "));
  });

  it("builds tool connections without the password and without Prisma-only parameters", () => {
    const db = toolConnection("postgresql://cph:s%40cret@localhost:5433/cph?schema=public&sslmode=require&connection_limit=5");
    assert.equal(db.password, "s@cret");
    assert.equal(db.database, "cph");
    assert.equal(db.url(), "postgresql://cph@localhost:5433/cph?sslmode=require");
    assert.equal(db.url("scratch"), "postgresql://cph@localhost:5433/scratch?sslmode=require");
    assert.equal(toolConnection("postgresql://cph:x@db/cph", "127.0.0.1", 5432).url(), "postgresql://cph@127.0.0.1:5432/cph");
    assert.throws(() => toolConnection("mysql://a:b@c/d"));
  });

  it("names archives so only the app's own files match", () => {
    const name = archiveName("FULL", new Date("2026-12-22T04:42:36.076Z"), "44e0a7a87ba0");
    assert.equal(name, "cph-full-20261222T044236Z-44e0a7.cphbak");
    assert.ok(ARCHIVE_NAME.test(name));
    assert.ok(!ARCHIVE_NAME.test("../cph-full-20261222T044236Z-44e0a7.cphbak"));
    assert.ok(!ARCHIVE_NAME.test("cph-full-20261222T044236Z-44e0a7.cphbak/../../etc"));
  });

  it("fingerprints keys without revealing them", () => {
    const key = randomBytes(32);
    const id = keyFingerprint(key);
    assert.match(id, /^[0-9a-f]{12}$/);
    assert.equal(id, keyFingerprint(Buffer.from(key)));
    assert.notEqual(id, keyFingerprint(randomBytes(32)));
    assert.ok(!key.toString("hex").includes(id));
  });

  it("keeps daily, weekly and monthly backups and always the newest", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const backups = [];
    // Two backups a day for 400 days.
    for (let day = 0; day < 400; day++) {
      for (const hour of [2, 14]) backups.push({ id: `${day}-${hour}`, startedAt: new Date(Date.UTC(2026, 11, 22 - day, hour)) });
    }
    const keep = backupsToKeep(backups, now);
    // Newest of each of the last 14 days.
    for (let day = 0; day < 14; day++) assert.ok(keep.has(`${day}-14`), `day ${day}`);
    assert.ok(!keep.has("0-2"), "older backup of the same day is pruned");
    // Nothing older than about 12 months survives.
    assert.ok([...keep].every((id) => Number(id.split("-")[0]) <= 372));
    // Roughly 14 daily + 8 weekly + 12 monthly, with overlaps.
    assert.ok(keep.size >= 20 && keep.size <= 34, `kept ${keep.size}`);
    // The single newest backup survives even when ancient.
    assert.deepEqual([...backupsToKeep([{ id: "old", startedAt: new Date("2020-01-01T00:00:00Z") }], now)], ["old"]);
    assert.equal(backupsToKeep([], now).size, 0);
  });

  it("compares restored row counts", () => {
    assert.deepEqual(compareCounts({ a: 1, b: 2, backups: 9 }, { a: 1, b: 3 }, ["backups"]), { missing: [], differences: [{ table: "b", expected: 2, actual: 3 }] });
    assert.deepEqual(compareCounts({ a: 1, c: 0 }, { a: 1 }).missing, ["c"]);
  });

  it("decides when the daily run is due", () => {
    const at = "02:30";
    const morning = new Date(2026, 11, 22, 1, 0);
    const later = new Date(2026, 11, 22, 3, 0);
    assert.equal(dailyRunDue(at, morning, null), false);
    assert.equal(dailyRunDue(at, later, null), true);
    assert.equal(dailyRunDue(at, later, new Date(2026, 11, 22, 2, 31)), false);
    assert.equal(dailyRunDue(at, later, new Date(2026, 11, 21, 2, 31)), true);
  });

  it("masks passwords in tool errors", () => {
    const message = safeToolError("connection to postgresql://cph:hunter2@db:5432/cph failed; password=hunter2");
    assert.ok(!message.includes("hunter2"));
    assert.ok(message.includes("postgresql://cph:***@db"));
  });
});

describe("encrypted archive", () => {
  let dir = "";
  const key = randomBytes(32);
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "cph-archive-"));
  });
  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("round-trips entries, including empty and binary ones", async () => {
    const big = randomBytes(300_000);
    const path = join(dir, "a.cphbak");
    const written = await writeArchive(path, key, [entry("manifest.json", '{"format":1}'), entry("files/empty.txt", ""), entry("files/big.bin", big), entry("files/ü.txt", "ünïcode")]);
    assert.match(written.checksum, /^[0-9a-f]{64}$/);
    const received: Record<string, Buffer> = {};
    const result = await readArchive(path, key, (header) => {
      const sink = new PassThrough();
      const chunks: Buffer[] = [];
      sink.on("data", (chunk: Buffer) => chunks.push(chunk));
      sink.on("end", () => (received[header.name] = Buffer.concat(chunks)));
      return sink;
    });
    assert.deepEqual(result.entries.map((item) => item.name), ["manifest.json", "files/empty.txt", "files/big.bin", "files/ü.txt"]);
    assert.ok(received["files/big.bin"]!.equals(big));
    assert.equal(received["files/ü.txt"]!.toString("utf8"), "ünïcode");
    assert.equal(received["files/empty.txt"]!.length, 0);
  });

  it("does not contain the plaintext", async () => {
    const path = join(dir, "b.cphbak");
    await writeArchive(path, key, [entry("database.dump", "-- PostgreSQL database dump\nINSERT INTO users VALUES ('owner@example.com');")]);
    const bytes = await readFile(path);
    assert.equal(bytes.subarray(0, 8).toString(), "CPHBAK01");
    assert.ok(!bytes.includes(Buffer.from("owner@example.com")));
  });

  it("rejects a wrong key and any changed byte", async () => {
    const path = join(dir, "c.cphbak");
    await writeArchive(path, key, [entry("files/a.txt", "hello world ".repeat(1000))]);
    await assert.rejects(readArchive(path, randomBytes(32)));
    const original = await readFile(path);
    for (const index of [10, 30, Math.floor(original.length / 2), original.length - 1]) {
      const copy = Buffer.from(original);
      copy[index]! ^= 0x01;
      const tampered = join(dir, `t${index}.cphbak`);
      await writeFile(tampered, copy);
      await assert.rejects(readArchive(tampered, key), `byte ${index}`);
    }
    await writeFile(join(dir, "short.cphbak"), original.subarray(0, 20));
    await assert.rejects(readArchive(join(dir, "short.cphbak"), key), /too small/);
  });

  it("refuses an entry that changes while it is written", async () => {
    const path = join(dir, "d.cphbak");
    const lying: ArchiveEntry = { ...entry("files/x.txt", "abc"), open: () => Readable.from([Buffer.from("abd")]) };
    await assert.rejects(writeArchive(path, key, [lying]), /changed/);
    await assert.rejects(readFile(path));
    await assert.rejects(readFile(`${path}.partial`));
  });
});

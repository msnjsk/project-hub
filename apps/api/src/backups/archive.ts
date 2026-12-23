import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, rename, rm, stat } from "node:fs/promises";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";

/**
 * Backup archive format, version 1.
 *
 *   file      = MAGIC (8) | IV (12) | AES-256-GCM ciphertext | auth tag (16)
 *   plaintext = gzip( "CPHARC01\n" entry* end )
 *   entry     = JSON header line {"name","size","sha256"} "\n" then `size` raw bytes
 *   end       = {"end":true} "\n"
 *
 * MAGIC is the GCM additional data, so a changed header fails authentication.
 * Every entry also carries its own SHA-256, checked on every read.
 */
export const MAGIC = Buffer.from("CPHBAK01", "ascii");
const INNER_MAGIC = "CPHARC01\n";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + IV_BYTES;
const MAX_HEADER_LINE = 64 * 1024;

export type EntryHeader = { name: string; size: number; sha256: string };
export type ArchiveEntry = EntryHeader & { open: () => Readable };

/** Writes a chunk and waits for the sink to accept it, without hanging if the sink dies. */
async function writeTo(sink: Writable, chunk: Buffer) {
  if (sink.destroyed || sink.writableEnded) return;
  if (sink.write(chunk)) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      sink.off("drain", done);
      sink.off("close", done);
      sink.off("error", done);
      resolve();
    };
    sink.on("drain", done);
    sink.on("close", done);
    sink.on("error", done);
  });
}

async function endSink(sink: Writable) {
  if (sink.destroyed || sink.writableFinished) return;
  await new Promise<void>((resolve) => {
    sink.once("finish", resolve);
    sink.once("close", resolve);
    sink.once("error", () => resolve());
    sink.end();
  });
}

/**
 * Encrypts the entries into `destination`. The file is written next to it
 * under a temporary name and renamed when complete, so a failed run never
 * leaves something that looks like a finished archive.
 */
export async function writeArchive(destination: string, key: Buffer, entries: ArchiveEntry[]) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(MAGIC);
  const partial = `${destination}.partial`;

  async function* plaintext() {
    yield Buffer.from(INNER_MAGIC, "ascii");
    for (const entry of entries) {
      yield Buffer.from(`${JSON.stringify({ name: entry.name, size: entry.size, sha256: entry.sha256 })}\n`, "utf8");
      const hash = createHash("sha256");
      let size = 0;
      for await (const chunk of entry.open()) {
        const buffer = chunk as Buffer;
        size += buffer.length;
        if (size > entry.size) throw new Error(`${entry.name} grew while it was being backed up`);
        hash.update(buffer);
        yield buffer;
      }
      if (size !== entry.size || hash.digest("hex") !== entry.sha256) {
        throw new Error(`${entry.name} changed while it was being backed up`);
      }
    }
    yield Buffer.from(`${JSON.stringify({ end: true })}\n`, "utf8");
  }

  async function* framed(source: AsyncIterable<Buffer>) {
    yield Buffer.concat([MAGIC, iv]);
    for await (const chunk of source) yield chunk;
    yield cipher.getAuthTag();
  }

  try {
    await pipeline(Readable.from(plaintext()), createGzip({ level: 6 }), cipher, framed, createWriteStream(partial, { mode: 0o600 }));
    await rename(partial, destination);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  const info = await stat(destination);
  return { sizeBytes: info.size, checksum: await sha256File(destination) };
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

export type ReadResult = { entries: EntryHeader[] };

/**
 * Decrypts and walks an archive, checking every entry's size and checksum.
 * `onEntry` may return a sink that receives the entry's bytes; return null
 * to only check it. Throws if anything fails, including the GCM tag, which is
 * only known at the very end: callers that change state (a restore) must
 * read the archive once to verify it before reading it again to apply it.
 */
export async function readArchive(
  path: string,
  key: Buffer,
  onEntry: (header: EntryHeader) => Writable | null | Promise<Writable | null> = () => null,
): Promise<ReadResult> {
  const { size } = await stat(path);
  if (size < HEADER_BYTES + TAG_BYTES) throw new Error("The file is too small to be a backup archive");

  const handle = await open(path, "r");
  const head = Buffer.alloc(HEADER_BYTES);
  const tag = Buffer.alloc(TAG_BYTES);
  try {
    await handle.read(head, 0, HEADER_BYTES, 0);
    await handle.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
  } finally {
    await handle.close();
  }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Not a Company Project Hub backup archive");

  const decipher = createDecipheriv("aes-256-gcm", key, head.subarray(MAGIC.length));
  decipher.setAAD(MAGIC);
  decipher.setAuthTag(tag);

  const entries: EntryHeader[] = [];
  let finished = false;

  async function consume(source: AsyncIterable<Buffer>) {
    let buffer: Buffer = Buffer.alloc(0);
    let state: "magic" | "header" | "body" | "done" = "magic";
    let current: { header: EntryHeader; remaining: number; hash: ReturnType<typeof createHash>; sink: Writable | null } | null = null;

    const finishEntry = async () => {
      if (!current) return;
      const digest = current.hash.digest("hex");
      if (current.sink) await endSink(current.sink);
      if (digest !== current.header.sha256) throw new Error(`Checksum mismatch in ${current.header.name}`);
      entries.push(current.header);
      current = null;
    };

    for await (const chunk of source) {
      buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;
      let progressed = true;
      while (progressed && buffer.length) {
        progressed = false;
        if (state === "magic") {
          if (buffer.length < INNER_MAGIC.length) break;
          if (buffer.subarray(0, INNER_MAGIC.length).toString("ascii") !== INNER_MAGIC) throw new Error("Archive contents are not in the expected format");
          buffer = buffer.subarray(INNER_MAGIC.length);
          state = "header";
          progressed = true;
        } else if (state === "header") {
          const newline = buffer.indexOf(0x0a);
          if (newline === -1) {
            if (buffer.length > MAX_HEADER_LINE) throw new Error("Archive entry header is too long");
            break;
          }
          const line = JSON.parse(buffer.subarray(0, newline).toString("utf8")) as Partial<EntryHeader> & { end?: boolean };
          buffer = buffer.subarray(newline + 1);
          progressed = true;
          if (line.end) {
            state = "done";
            finished = true;
            continue;
          }
          if (typeof line.name !== "string" || !Number.isSafeInteger(line.size) || (line.size as number) < 0 || !/^[0-9a-f]{64}$/.test(line.sha256 ?? "")) {
            throw new Error("Archive entry header is invalid");
          }
          const header = { name: line.name, size: line.size as number, sha256: line.sha256 as string };
          current = { header, remaining: header.size, hash: createHash("sha256"), sink: await onEntry(header) };
          state = "body";
          if (header.size === 0) {
            await finishEntry();
            state = "header";
          }
        } else if (state === "body" && current) {
          const take = Math.min(current.remaining, buffer.length);
          const part = buffer.subarray(0, take);
          buffer = buffer.subarray(take);
          current.hash.update(part);
          current.remaining -= take;
          if (current.sink) await writeTo(current.sink, part);
          progressed = true;
          if (current.remaining === 0) {
            await finishEntry();
            state = "header";
          }
        } else if (state === "done") {
          throw new Error("Unexpected data after the end of the archive");
        }
      }
    }
    if (!finished || current) throw new Error("The archive ends early");
  }

  await pipeline(createReadStream(path, { start: HEADER_BYTES, end: size - TAG_BYTES - 1 }), decipher, createGunzip(), consume);
  return { entries };
}

/** A sink that keeps only the first and last bytes of what it receives. */
export class EdgeSink {
  head: Buffer = Buffer.alloc(0);
  tail: Buffer = Buffer.alloc(0);
  constructor(private readonly keep = 512) {}
  writable(): Writable {
    return new Writable({
      write: (chunk: Buffer, _encoding, callback) => {
        if (this.head.length < this.keep) this.head = Buffer.concat([this.head, chunk.subarray(0, this.keep - this.head.length)]);
        this.tail = Buffer.concat([this.tail, chunk]).subarray(-this.keep);
        callback();
      },
    });
  }
}

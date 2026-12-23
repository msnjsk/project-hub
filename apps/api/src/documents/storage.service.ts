import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

import { Injectable, Logger } from "@nestjs/common";

import { env } from "../config/env";

export type StoredExtension = "pdf" | "png" | "jpg";

/**
 * Stores uploaded files under STORAGE_DIR. File names on disk are generated
 * UUIDs, never the uploaded name, and every path is checked to stay inside
 * the storage folder.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly root = env.STORAGE_DIR;

  /** Writes the bytes and returns the relative storage path and SHA-256. */
  async save(projectId: string, extension: StoredExtension, bytes: Buffer) {
    if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new Error("Invalid project id for storage.");
    return this.saveIn(["projects", projectId], extension, bytes);
  }

  /** Same as save, under a fixed folder such as ["finance", "invoices"]. */
  async saveIn(folder: string[], extension: StoredExtension, bytes: Buffer) {
    if (!folder.every((part) => /^[a-z0-9-]{1,64}$/i.test(part))) throw new Error("Invalid storage folder.");
    const storagePath = [...folder, `${randomUUID()}.${extension}`].join("/");
    const absolute = this.resolveInside(storagePath);
    await mkdir(dirname(absolute), { recursive: true });
    // "wx" fails rather than overwrite an existing file.
    await writeFile(absolute, bytes, { flag: "wx" });
    return { storagePath, sha256: createHash("sha256").update(bytes).digest("hex") };
  }

  read(storagePath: string): Promise<Buffer> {
    return readFile(this.resolveInside(storagePath));
  }

  /** Removes a file; a missing file is not an error. */
  async remove(storagePath: string): Promise<void> {
    try {
      await rm(this.resolveInside(storagePath), { force: true });
    } catch (error) {
      this.logger.warn(`Could not remove a stored file: ${(error as Error).message}`);
    }
  }

  private resolveInside(storagePath: string): string {
    const absolute = resolve(this.root, storagePath);
    const rel = relative(this.root, absolute);
    if (!rel || rel.startsWith("..") || isAbsolute(rel) || rel.split(sep).includes("..")) {
      throw new Error("Storage path escapes the storage folder.");
    }
    return absolute;
  }
}

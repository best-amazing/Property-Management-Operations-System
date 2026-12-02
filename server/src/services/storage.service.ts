import crypto from "crypto";
import fs from "fs/promises";
import path from "path";

const LOCAL_UPLOAD_DIR = path.resolve(process.cwd(), "uploads");

function sanitizeFileName(name: string): string {
  return path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
}

export interface StoredFileResult {
  storageKey: string;
  data: Buffer;
}

/**
 * Storage service for ticket notes and attachments.
 * Persists file bytes in Postgres (safe across ephemeral Render deploys) while
 * keeping a clean abstraction so external object storage (S3/R2) can be
 * plugged in later without changing callers.
 */
export const storageService = {
  async saveFile(params: { buffer: Buffer; fileName: string }): Promise<StoredFileResult> {
    const safeName = sanitizeFileName(params.fileName || "attachment");
    const storageKey = `tickets/${crypto.randomUUID()}-${safeName}`;
    return {
      storageKey,
      data: params.buffer,
    };
  },

  async getFileBuffer(attachment: { storage_key: string; data: Uint8Array | Buffer | null }): Promise<Buffer> {
    if (attachment.data) {
      return Buffer.from(attachment.data);
    }
    const localPath = path.join(LOCAL_UPLOAD_DIR, attachment.storage_key);
    return fs.readFile(localPath);
  },

  async deleteFile(attachment: { storage_key: string; data: Uint8Array | Buffer | null }): Promise<void> {
    if (!attachment.data) {
      const localPath = path.join(LOCAL_UPLOAD_DIR, attachment.storage_key);
      await fs.unlink(localPath).catch(() => {});
    }
  },
};


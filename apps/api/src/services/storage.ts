import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export interface StorageService {
  saveFile(userId: string, originalName: string, buffer: Buffer): Promise<string>;
  readFile(storageKey: string): Promise<Buffer>;
  deleteFile(storageKey: string): Promise<void>;
}

const DEFAULT_UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

function sanitizeFilename(filename: string): string {
  const base = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 100) || 'document.pdf';
}

export class LocalStorageService implements StorageService {
  private readonly rootDir: string;

  constructor(rootDir: string = DEFAULT_UPLOADS_ROOT) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(storageKey: string): string {
    const normalized = storageKey.replace(/\\/g, '/').replace(/^\/+/, '');
    const resolved = path.resolve(this.rootDir, normalized);
    if (!resolved.startsWith(this.rootDir + path.sep)) {
      throw new Error('Invalid storage key path');
    }
    return resolved;
  }

  async saveFile(userId: string, originalName: string, buffer: Buffer): Promise<string> {
    const safeUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeUserId) {
      throw new Error('Invalid userId for storage');
    }

    const uniquePrefix = `${Date.now()}-${crypto.randomUUID()}`;
    const safeName = sanitizeFilename(originalName);
    const storageKey = `${safeUserId}/${uniquePrefix}-${safeName}`;
    const targetPath = this.resolveSafePath(storageKey);

    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer);

    return storageKey;
  }

  async readFile(storageKey: string): Promise<Buffer> {
    const targetPath = this.resolveSafePath(storageKey);
    return fs.readFile(targetPath);
  }

  async deleteFile(storageKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    try {
      await fs.unlink(targetPath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw err;
      }
    }
  }
}

export const storageService: StorageService = new LocalStorageService();

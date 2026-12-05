import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { paths } from '../../config/paths.js';
import { log, errMsg } from '../../shared/logger/index.js';

const SCREENSHOTS_DIR = path.join(paths.dataDir, 'payments');

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export interface StoredScreenshot {
  storagePath: string;
  originalName: string;
  mimeType: string;
}

export function isAllowedScreenshotMime(mime: string): boolean {
  return ALLOWED_MIME_TYPES.has(mime);
}

export function maxScreenshotBytes(): number {
  return MAX_SCREENSHOT_BYTES;
}

export function saveScreenshot(buffer: Buffer, originalName: string, mimeType: string): StoredScreenshot {
  if (buffer.length === 0) throw new Error('Empty screenshot');
  if (buffer.length > MAX_SCREENSHOT_BYTES) throw new Error('Screenshot exceeds 5 MB limit');
  if (!isAllowedScreenshotMime(mimeType)) throw new Error('Unsupported screenshot type');

  const sha256 = createHash('sha256').update(buffer).digest('hex');
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  const storagePath = path.join(SCREENSHOTS_DIR, sha256);
  fs.writeFileSync(storagePath, buffer);
  return { storagePath, originalName: originalName || 'screenshot', mimeType };
}

export function screenshotExists(storagePath: string): boolean {
  try {
    return fs.statSync(storagePath).isFile();
  } catch {
    return false;
  }
}

export function removeScreenshots(storagePaths: string[]): number {
  let removed = 0;
  for (const p of storagePaths) {
    try {
      if (path.dirname(p) !== SCREENSHOTS_DIR) continue;
      fs.unlinkSync(p);
      removed++;
    } catch (err) {
      log.warn(`Failed to remove screenshot: ${errMsg(err)}`);
    }
  }
  return removed;
}

import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { paths } from '../../config/paths.js';
import { log } from '../../shared/logger/index.js';

const FILES_ROOT = path.join(paths.dataDir, 'files');
const BUILDER_ROOT = path.join(paths.dataDir, 'builder');

const SAFE_NAME = /^[A-Za-z0-9._-]{1,128}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

function safeSegment(name: string): string {
  return SAFE_NAME.test(name) ? name : createHash('sha256').update(name).digest('hex').slice(0, 32);
}

function hashFile(filePath: string): string {
  const h = createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let bytes = 0;
    while ((bytes = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      h.update(buf.subarray(0, bytes));
    }
  } finally {
    fs.closeSync(fd);
  }
  return h.digest('hex');
}

export function deviceDir(deviceId: string): string {
  return path.join(FILES_ROOT, safeSegment(deviceId));
}

export function objectPath(deviceId: string, objectKey: string): string {
  return path.join(deviceDir(deviceId), safeSegment(objectKey));
}

function renameWithFallback(src: string, dst: string): void {
  try {
    fs.renameSync(src, dst);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EXDEV') {
      fs.copyFileSync(src, dst);
      try {
        fs.unlinkSync(src);
      } catch {}
    } else if (code === 'ENOTEMPTY' || fs.existsSync(dst)) {
      try {
        fs.unlinkSync(src);
      } catch {}
    } else {
      throw err;
    }
  }
}

export function writeBufferObject(deviceId: string, buffer: Buffer): { storagePath: string; sha256: string } {
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const target = objectPath(deviceId, sha256);
  if (fs.existsSync(target)) return { storagePath: target, sha256 };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = path.join(FILES_ROOT, `.tmp-${randomBytes(12).toString('hex')}`);
  fs.writeFileSync(tmp, buffer);
  renameWithFallback(tmp, target);
  return { storagePath: target, sha256 };
}

export function statObject(storagePath: string): { size: number } | null {
  try {
    const s = fs.statSync(storagePath);
    return s.isFile() ? { size: s.size } : null;
  } catch {
    return null;
  }
}

export function removeObjects(storagePaths: string[]): number {
  let removed = 0;
  for (const p of storagePaths) {
    try {
      fs.unlinkSync(p);
      removed++;
    } catch {}
  }
  return removed;
}

export function isSha256Hex(value: string): boolean {
  return SHA256_HEX.test(value);
}

export function builderApkPath(userId: string): string {
  return path.join(BUILDER_ROOT, `${safeSegment(userId)}.apk`);
}

export function commitApk(sourcePath: string, userId: string): { storagePath: string; sha256: string } {
  const target = builderApkPath(userId);
  fs.mkdirSync(BUILDER_ROOT, { recursive: true });
  const sha256 = hashFile(sourcePath);
  renameWithFallback(sourcePath, target);
  return { storagePath: target, sha256 };
}

export function removeApk(userId: string): void {
  try {
    fs.unlinkSync(builderApkPath(userId));
  } catch {}
}

export function sweepOrphanApks(activeUserIds: Set<string>): number {
  try {
    if (!fs.existsSync(BUILDER_ROOT)) return 0;
    const keep = new Set(Array.from(activeUserIds, safeSegment));
    let swept = 0;
    for (const name of fs.readdirSync(BUILDER_ROOT)) {
      if (!name.endsWith('.apk') || keep.has(name.slice(0, -4))) continue;
      try {
        fs.unlinkSync(path.join(BUILDER_ROOT, name));
        swept++;
      } catch {}
    }
    if (swept > 0) log.info(`Swept ${swept} orphan APK(s)`);
    return swept;
  } catch {
    return 0;
  }
}

export function sweepBuildWorkDirs(): number {
  try {
    const workDir = path.join(paths.dataDir, 'build', 'work');
    if (!fs.existsSync(workDir)) return 0;
    let swept = 0;
    for (const name of fs.readdirSync(workDir)) {
      if (!name.startsWith('build-')) continue;
      try {
        fs.rmSync(path.join(workDir, name), { recursive: true, force: true });
        swept++;
      } catch {}
    }
    if (swept > 0) log.info(`Swept ${swept} orphan build dir(s)`);
    return swept;
  } catch {
    return 0;
  }
}

export { BUILDER_ROOT };

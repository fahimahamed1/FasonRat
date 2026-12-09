import fs from 'node:fs';
import { HttpError } from '../../shared/errors/index.js';
import path from 'node:path';
import type { FastifyRequest, FastifyReply } from 'fastify';
import AdmZip from 'adm-zip';
import { paths, ensureDataDir, createBuildDir } from '../../config/paths.js';
import { getConfig, env } from '../../config/index.js';
import { log, errMsg } from '../../shared/logger/index.js';
import { parseRangeHeader, getLanIp } from '../../shared/utils/index.js';
import type { SessionUser } from '../../shared/types/index.js';
import { commitApk, removeApk, statObject, BUILDER_ROOT } from '../../core/storage/index.js';
import { getOrCreateUserDeviceSecret } from '../users/user-repository.js';
import {
  startBuildRecord,
  saveBuildRecord,
  failBuildRecord,
  getBuildRecord,
  getLatestBuildRecord,
} from './builder-repository.js';
import type { BuildProgress, BuildState, CapabilityToggles } from './builder-types.js';
import { addStoredFile, patchAppNameInArsc, replaceIconsInApk, APP_NAME_MAX_BYTES } from './apk-patcher/index.js';
import { signApk, type SigningOptions } from './apk-signer/index.js';

export const FORM_DEFAULT_SERVER_URL = `http://127.0.0.1:${env.port}`;
export const FORM_DEFAULT_HOME_URL = 'https://google.com';
export const MAX_ICON_SIZE = 5 * 1024 * 1024;
const MAX_CONCURRENT_BUILDS = 2;
const PROGRESS_TTL_MS = 60_000;

const FALLBACK_BUILD_TIMEOUT_MS = 5 * 60_000;
function getBuildTimeoutMs(): number {
  const configured = getConfig().build.timeout;
  return Number.isFinite(configured) && configured > 0 ? configured : FALLBACK_BUILD_TIMEOUT_MS;
}

export { APP_NAME_MAX_BYTES, getLanIp };

export const buildState: BuildState = {
  inProgress: new Set(),
  progress: new Map<string, BuildProgress & { _buildToken?: number }>(),
};

let buildTokenCounter = 0;

const buildCancellations = new Map<string, { cancelled: boolean }>();

export function setProgress(
  step: string,
  message: string,
  complete = false,
  error: string | null = null,
  appName?: string,
  builderUserId?: string,
): void {
  const progress: BuildProgress & { _buildToken?: number } = {
    step,
    message,
    complete,
    error,
    time: new Date().toISOString(),
    appName,
  };
  if (builderUserId) {
    buildState.progress.set(builderUserId, progress);
  }
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'Fason';
}

function parseHttpUrl(raw: string): URL | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export async function buildApkAsync(
  serverUrl: string,
  homePageUrl: string,
  appName: string,
  iconBuffer: Buffer | null,
  builderUser: SessionUser,
  signingOptions?: SigningOptions,
  capabilities?: CapabilityToggles,
): Promise<void> {
  let buildDir: string | null = null;
  let currentStep = 'init';
  const buildId = startBuildRecord(builderUser.userId, serverUrl, homePageUrl, appName);
  log.info(`Builder: build started for ${builderUser.username}`);

  const cancellation = { cancelled: false };
  buildCancellations.set(builderUser.userId, cancellation);
  const cancelled = (): boolean => cancellation.cancelled;
  try {
    setProgress('checking', 'Checking build prerequisites', false, null, appName, builderUser.userId);
    if (cancelled()) throw new Error('Build cancelled (timed out)');
    if (!fs.existsSync(paths.baseApkPath)) {
      throw new Error(`Base APK not found at: ${paths.baseApkPath}`);
    }
    ensureDataDir();
    buildDir = createBuildDir();
    const outputApk = path.join(buildDir, 'build.apk');

    currentStep = 'configuring';
    setProgress(currentStep, 'Copying base APK', false, null, appName, builderUser.userId);
    fs.copyFileSync(paths.baseApkPath, outputApk);
    const zip = new AdmZip(outputApk);

    setProgress(currentStep, 'Removing old signatures', false, null, appName, builderUser.userId);
    const sigEntries = zip
      .getEntries()
      .filter((e: { entryName: string }) => /^META-INF\//.test(e.entryName) && /\.(SF|RSA|MF|DSA)$/i.test(e.entryName));
    for (const e of sigEntries) zip.deleteFile(e.entryName);

    if (cancelled()) throw new Error('Build cancelled (timed out)');
    setProgress(
      currentStep,
      `Patching config (server=${serverUrl}, name=${appName})`,
      false,
      null,
      appName,
      builderUser.userId,
    );
    const deviceSecret = getOrCreateUserDeviceSecret(builderUser.userId);
    const configLines = [
      `server_url=${serverUrl}`,
      `home_page_url=${homePageUrl}`,
      `device_secret=${deviceSecret}`,
    ];
    for (const [key, enabled] of Object.entries(capabilities ?? {})) {
      configLines.push(`capability.${key}=${enabled}`);
    }
    addStoredFile(zip, 'assets/config.properties', Buffer.from(configLines.join('\n') + '\n', 'utf-8'));

    setProgress(currentStep, 'Patching app name', false, null, appName, builderUser.userId);
    patchAppNameInArsc(zip, appName);

    if (iconBuffer) {
      setProgress(currentStep, 'Replacing icons', false, null, appName, builderUser.userId);
      await replaceIconsInApk(zip, iconBuffer);
    }

    if (cancelled()) throw new Error('Build cancelled (timed out)');
    currentStep = 'patching';
    setProgress(currentStep, 'Writing patched APK', false, null, appName, builderUser.userId);
    zip.writeZip(outputApk);

    if (cancelled()) throw new Error('Build cancelled (timed out)');
    currentStep = 'signing';
    setProgress(currentStep, 'Signing APK', false, null, appName, builderUser.userId);
    await signApk(outputApk, paths.keystoreDir, signingOptions ?? {});
    if (cancelled()) throw new Error('Build cancelled (timed out)');
    if (!fs.existsSync(outputApk)) throw new Error('Built APK file not found after signing');

    const { storagePath, sha256 } = commitApk(outputApk, builderUser.userId);
    const fileSize = fs.statSync(storagePath).size;
    log.info(`Builder: build completed for ${builderUser.username} (${(fileSize / 1024 / 1024).toFixed(2)} MB)`);
    try {
      saveBuildRecord(builderUser.userId, buildId, { serverUrl, homePageUrl, appName, storagePath, fileSize, sha256 });
    } catch (err) {
      removeApk(builderUser.userId);
      throw err;
    }
    try {
      if (fs.existsSync(buildDir)) fs.rmSync(buildDir, { recursive: true, force: true });
    } catch {}
    buildDir = null;
    setProgress(currentStep, 'Build completed', true, null, appName, builderUser.userId);
  } catch (err: unknown) {
    const message = errMsg(err);
    log.error(`Builder: build failed at ${currentStep}: ${message}`);
    setProgress(currentStep, `Build failed: ${message}`, true, message, appName, builderUser.userId);
    try {
      failBuildRecord(buildId, message);
    } catch (e) {
      log.error(`Builder: failBuildRecord error: ${errMsg(e)}`);
    }
  } finally {
    if (buildDir) {
      try {
        fs.rmSync(buildDir, { recursive: true, force: true });
      } catch {}
    }
    buildState.inProgress.delete(builderUser.userId);
    buildCancellations.delete(builderUser.userId);
    const buildToken = ++buildTokenCounter;
    const current = buildState.progress.get(builderUser.userId);
    if (current) current._buildToken = buildToken;
    setTimeout(() => {
      const cur = buildState.progress.get(builderUser.userId);
      if (cur?._buildToken === buildToken) {
        buildState.progress.delete(builderUser.userId);
      }
    }, PROGRESS_TTL_MS).unref();
  }
}

export interface ServerUrlInfo {
  detected: string;
  lanIp: string | null;
  port: number;
  protocol: string;
  alternatives: string[];
  showServerUrl: boolean;
}

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])$/i;

function detectProtocol(request: FastifyRequest): 'https' | 'http' {
  const xfp = request.headers['x-forwarded-proto'];
  if (typeof xfp === 'string') {
    const first = xfp.split(',')[0]?.trim().toLowerCase();
    if (first === 'https' || first === 'http') return first as 'https' | 'http';
  }

  return request.protocol === 'https' ? 'https' : 'http';
}

function detectHost(request: FastifyRequest): string | null {
  const xfh = request.headers['x-forwarded-host'];
  if (typeof xfh === 'string' && xfh.trim()) {
    return xfh.split(',')[0].trim();
  }
  const host = request.headers.host;
  return typeof host === 'string' && host ? host : null;
}

export function getServerUrlInfo(request: FastifyRequest): ServerUrlInfo {
  const config = getConfig();
  const lanIp = getLanIp();

  let detected = '';
  let protocol: 'https' | 'http' = 'http';

  const host = detectHost(request);
  if (host && !LOOPBACK_HOST.test(host)) {
    protocol = detectProtocol(request);
    detected = `${protocol}://${host}`;
  }

  if (!detected && lanIp) {
    detected = `http://${lanIp}:${config.port}`;
  }
  if (!detected) {
    detected = `http://localhost:${config.port}`;
  }

  const alternatives: string[] = [detected];
  if (lanIp && !detected.includes(lanIp)) {
    alternatives.push(`http://${lanIp}:${config.port}`);
  }
  alternatives.push(`http://localhost:${config.port}`);
  if (!detected.includes('127.0.0.1')) {
    alternatives.push(`http://127.0.0.1:${config.port}`);
  }

  return {
    detected,
    lanIp: lanIp || null,
    port: config.port,
    protocol,
    alternatives: [...new Set(alternatives)],
    showServerUrl: config.build.showServerUrl !== false,
  };
}

export interface StartBuildParams {
  serverUrl: string;
  homePageUrl: string;
  appName: string;
  iconBuffer: Buffer | null;
  signingOptions?: SigningOptions;
  capabilities?: CapabilityToggles;
}

export function startBuild(builderUser: SessionUser, params: StartBuildParams): { success: true; message: string } {
  if (buildState.inProgress.has(builderUser.userId)) {
    throw new HttpError(409, 'You already have a build in progress');
  }
  if (buildState.inProgress.size >= MAX_CONCURRENT_BUILDS) {
    throw new HttpError(429, `Maximum ${MAX_CONCURRENT_BUILDS} concurrent builds reached. Please try again shortly.`);
  }
  const { serverUrl, homePageUrl, iconBuffer } = params;
  const appName = params.appName.trim();
  if (!parseHttpUrl(serverUrl)) {
    throw new HttpError(400, 'Invalid server URL');
  }
  if (!parseHttpUrl(homePageUrl)) {
    throw new HttpError(400, 'Invalid home page URL');
  }
  if (/[\r\n=!#\\]/.test(serverUrl)) {
    throw new HttpError(400, 'Server URL must not contain newlines, backslashes, or special characters');
  }
  if (/[\r\n=!#\\]/.test(homePageUrl)) {
    throw new HttpError(400, 'Home page URL cannot contain newlines, backslashes or special characters');
  }
  if (!appName) {
    throw new HttpError(400, 'App name is required');
  }
  if (Buffer.byteLength(appName, 'utf-8') > APP_NAME_MAX_BYTES) {
    throw new HttpError(400, `App name must be ${APP_NAME_MAX_BYTES} bytes or less`);
  }
  if (/[\r\n=!#\\]/.test(appName)) {
    throw new HttpError(400, 'App name cannot contain newlines, backslashes, "=", "#" or "!"');
  }
  buildState.inProgress.add(builderUser.userId);
  const buildPromise = buildApkAsync(
    serverUrl,
    homePageUrl,
    appName,
    iconBuffer,
    builderUser,
    params.signingOptions,
    params.capabilities,
  );
  const timeoutMs = getBuildTimeoutMs();
  const timeoutId = setTimeout(() => {
    if (!buildState.inProgress.has(builderUser.userId)) return;
    buildState.inProgress.delete(builderUser.userId);

    const cancellation = buildCancellations.get(builderUser.userId);
    if (cancellation) cancellation.cancelled = true;
    setProgress(
      'signing',
      `Build timed out after ${timeoutMs / 1000}s`,
      true,
      'Build timed out',
      appName,
      builderUser.userId,
    );
    log.error(`Builder: timed out for ${builderUser.username}`);
  }, timeoutMs);
  timeoutId.unref();
  buildPromise.finally(() => clearTimeout(timeoutId)).catch((err) => log.error(`Builder: async error: ${errMsg(err)}`));
  return { success: true, message: 'Build started' };
}

export function getBuildStatus(builderUser: SessionUser): { success: true; data: BuildProgress | null } {
  const live = buildState.progress.get(builderUser.userId);
  if (live) {
    const { _buildToken: _ignored, ...publicProgress } = live;
    void _ignored;
    return { success: true, data: publicProgress };
  }
  const latest = getLatestBuildRecord(builderUser.userId);
  if (latest && (latest.status === 'failed' || latest.status === 'interrupted')) {
    return {
      success: true,
      data: {
        step: 'signing',
        message:
          latest.status === 'interrupted'
            ? 'Build interrupted (server restarted)'
            : `Build failed: ${latest.error ?? 'unknown error'}`,
        complete: true,
        error: latest.error,
        time: new Date().toISOString(),
        appName: latest.appName,
      },
    };
  }
  return { success: true, data: null };
}

export function downloadApk(builderUser: SessionUser, request: FastifyRequest, reply: FastifyReply): FastifyReply {
  const record = getBuildRecord(builderUser.userId);
  if (!record) {
    throw new HttpError(404, 'No APK built yet');
  }
  const resolvedPath = path.resolve(record.storagePath);
  const builderRoot = path.resolve(BUILDER_ROOT);
  if (!resolvedPath.startsWith(builderRoot + path.sep)) {
    throw new HttpError(500, 'APK storage path is outside the builder directory');
  }
  const stat = statObject(record.storagePath);
  if (!stat) throw new HttpError(404, 'APK object missing on disk');
  const size = stat.size;
  const downloadName = sanitizeFileName(record.appName || 'Fason') + '.apk';
  const etag = record.sha256 ? `"${record.sha256}"` : `"${size}"`;
  const ifNoneMatch = request.headers['if-none-match'];
  if (ifNoneMatch && ifNoneMatch === etag) {
    reply.code(304);
    return reply.send();
  }
  reply.header('Content-Type', 'application/vnd.android.package-archive');
  const asciiName = downloadName.replace(/[^\x20-\x7E]/g, '_');
  const utf8Name = encodeURIComponent(downloadName);
  reply.header('Content-Disposition', `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`);
  reply.header('Accept-Ranges', 'bytes');
  reply.header('Cache-Control', 'no-cache');
  reply.header('ETag', etag);
  const rangeHeader = request.headers.range;
  if (rangeHeader) {
    const range = parseRangeHeader(Array.isArray(rangeHeader) ? rangeHeader[0] : rangeHeader, size);
    if (!range) {
      reply.code(416).header('Content-Range', `bytes */${size}`).send();
      return reply;
    }
    reply
      .code(206)
      .header('Content-Range', `bytes ${range.start}-${range.end}/${size}`)
      .header('Content-Length', range.end - range.start + 1);
    return reply.send(fs.createReadStream(record.storagePath, { start: range.start, end: range.end }));
  }
  reply.header('Content-Length', size);
  return reply.send(fs.createReadStream(record.storagePath));
}

export { HttpError } from '../../shared/errors/index.js';

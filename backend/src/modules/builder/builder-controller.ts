import type { FastifyRequest, FastifyReply } from 'fastify';
import { getRequestUser } from '../../core/auth/index.js';
import { errMsg } from '../../shared/logger/index.js';
import { HttpError } from '../../shared/errors/index.js';
import {
  getServerUrlInfo,
  startBuild,
  getBuildStatus,
  downloadApk,
  FORM_DEFAULT_SERVER_URL,
  FORM_DEFAULT_HOME_URL,
  MAX_ICON_SIZE,
} from './builder-service.js';
import { buildFieldsSchema } from './builder-dto.js';
import { validateAlias, type SigningOptions } from './apk-signer/index.js';
import { CAPABILITY_KEYS, DEFAULT_CAPABILITIES, type CapabilityKey, type CapabilityToggles } from './builder-types.js';

export async function getServerUrl(request: FastifyRequest, _reply: FastifyReply) {
  const data = getServerUrlInfo(request);
  return { success: true, data };
}

const ACCEPTED_ICON_MIME = ['image/png', 'image/jpeg', 'image/webp'];

export async function buildApk(request: FastifyRequest, _reply: FastifyReply) {
  const builderUser = getRequestUser(request);
  let serverUrl = FORM_DEFAULT_SERVER_URL;
  let homePageUrl = FORM_DEFAULT_HOME_URL;
  let appName = 'Fason';
  let iconBuffer: Buffer | null = null;
  let v1Enabled = true;
  let v2Enabled = true;
  let v3Enabled = true;
  let v31Enabled = false;
  let v1Alias = 'CERT';
  const capabilities: CapabilityToggles = { ...DEFAULT_CAPABILITIES };
  try {
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'field') {
        const field = part as { fieldname: string; value: string };
        switch (field.fieldname) {
          case 'serverUrl':
            serverUrl = String(field.value) || FORM_DEFAULT_SERVER_URL;
            break;
          case 'homePageUrl':
            homePageUrl = String(field.value) || FORM_DEFAULT_HOME_URL;
            break;
          case 'appName':
            appName = String(field.value) || 'Fason';
            break;
          case 'v1Enabled':
            v1Enabled = parseBool(field.value, true);
            break;
          case 'v2Enabled':
            v2Enabled = parseBool(field.value, true);
            break;
          case 'v3Enabled':
            v3Enabled = parseBool(field.value, true);
            break;
          case 'v31Enabled':
            v31Enabled = parseBool(field.value, false);
            break;
          case 'v1Alias':
            v1Alias = String(field.value) || 'CERT';
            break;
          default:
            if (field.fieldname.startsWith('cap_')) {
              const key = field.fieldname.slice(4) as CapabilityKey;
              if (CAPABILITY_KEYS.includes(key)) {
                capabilities[key] = parseBool(field.value, true);
              }
            }
        }
      } else if (part.type === 'file') {
        const file = part as { fieldname: string; mimetype?: string; file: NodeJS.ReadableStream };
        if (file.fieldname === 'appIcon') {
          if (!file.mimetype || !ACCEPTED_ICON_MIME.includes(file.mimetype)) {
            throw new HttpError(400, 'Icon must be a PNG, JPEG, or WebP image');
          }
          try {
            const chunks: Buffer[] = [];
            let total = 0;
            for await (const chunk of file.file) {
              total += (chunk as Buffer).length;
              if (total > MAX_ICON_SIZE) {
                throw new HttpError(400, `Icon file too large. Maximum is ${MAX_ICON_SIZE / 1024 / 1024}MB.`);
              }
              chunks.push(chunk as Buffer);
            }
            iconBuffer = Buffer.concat(chunks);
          } catch (err) {
            if (err instanceof HttpError) throw err;
            throw new HttpError(400, `Icon read failed: ${errMsg(err)}`);
          }
        }
      }
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'Failed to parse form data');
  }

  const fieldValidation = buildFieldsSchema.safeParse({ serverUrl, homePageUrl, appName });
  if (!fieldValidation.success) {
    const firstIssue = fieldValidation.error.issues[0];
    throw new HttpError(
      400,
      firstIssue ? `${firstIssue.path.join('.')}: ${firstIssue.message}` : 'Invalid build fields',
    );
  }

  try {
    validateAlias(v1Alias);
  } catch (err) {
    throw new HttpError(400, errMsg(err));
  }

  const signingOptions: SigningOptions = {
    v1Enabled,
    v2Enabled,
    v3Enabled,
    v31Enabled,
    v1Alias,
  };

  return startBuild(builderUser, { serverUrl, homePageUrl, appName, iconBuffer, signingOptions, capabilities });
}

function parseBool(value: string, fallback: boolean): boolean {
  if (!value) return fallback;
  const v = value.toLowerCase().trim();
  if (v === 'true' || v === '1' || v === 'yes' || v === 'on') return true;
  if (v === 'false' || v === '0' || v === 'no' || v === 'off') return false;
  return fallback;
}

export async function getBuildStatusHandler(request: FastifyRequest, _reply: FastifyReply) {
  const builderUser = getRequestUser(request);
  return getBuildStatus(builderUser);
}

export async function downloadApkHandler(request: FastifyRequest, reply: FastifyReply) {
  const builderUser = getRequestUser(request);
  return downloadApk(builderUser, request, reply);
}

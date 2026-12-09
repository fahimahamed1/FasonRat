import type { FastifyRequest, FastifyReply } from 'fastify';
import { HttpError } from '../../../../shared/errors/index.js';
import { addLog } from '../../../../shared/audit/index.js';
import { log, errMsg } from '../../../../shared/logger/index.js';
import { socketService } from '../../socket-service.js';
import { writeBufferObject, removeObjects } from '../../../storage/index.js';
import { addClientFileSafe, findFileBySha256 } from '../../../../modules/devices/file-repository.js';
import { getDeviceOwnerId } from '../../../../modules/devices/client-repository.js';

type DeviceUploadKind =
  'camera_capture' | 'camera_record' | 'mic_record' | 'file_download' | 'file_thumbnail' | 'app_icon';

interface KindDispatch {
  fileType: string;
  action: string;
  type: string;
  logCategory: string;
}

const KIND_DISPATCH: Record<DeviceUploadKind, KindDispatch> = {
  camera_capture: { fileType: 'photo', action: 'capture_end', type: 'camera', logCategory: 'CAMERA' },
  camera_record: { fileType: 'video', action: 'record_end', type: 'camera', logCategory: 'CAMERA' },
  mic_record: { fileType: 'recording', action: 'stop', type: 'mic', logCategory: 'MIC' },
  file_download: { fileType: 'download', action: 'download_end', type: 'files', logCategory: 'FILES' },
  file_thumbnail: { fileType: 'download', action: 'thumbnail_end', type: 'files', logCategory: 'FILES' },
  app_icon: { fileType: 'download', action: 'icon_end', type: 'apps', logCategory: 'APPS' },
};

function isDeviceUploadKind(value: string | undefined): value is DeviceUploadKind {
  return !!value && Object.prototype.hasOwnProperty.call(KIND_DISPATCH, value);
}

export async function deviceUpload(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<{ success: true; fileId: number }> {
  const deviceAuth = request.deviceAuth;
  if (!deviceAuth) throw new HttpError(401, 'Device auth required');
  const deviceId = deviceAuth.deviceId;
  const ownerId = getDeviceOwnerId(deviceId);

  let fileBuffer: Buffer | null = null;
  let fileName = 'file';
  let mimeType = 'application/octet-stream';
  let kind: string | undefined;
  const extra: Record<string, unknown> = {};

  try {
    const parts = request.parts();
    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'file') {
        fileBuffer = await part.toBuffer();
        fileName = part.filename || 'file';
        continue;
      }
      if (part.type !== 'field') continue;
      const value = part.value as string;
      switch (part.fieldname) {
        case 'kind':
          kind = value;
          break;
        case 'name':
          fileName = value || fileName;
          break;
        case 'mimeType':
          mimeType = value || mimeType;
          break;
        default:
          extra[part.fieldname] = value;
          break;
      }
    }
  } catch (err: unknown) {
    throw new HttpError(400, `Failed to parse multipart: ${errMsg(err)}`);
  }

  if (!fileBuffer || fileBuffer.length === 0) throw new HttpError(400, 'No file data received');
  if (!isDeviceUploadKind(kind))
    throw new HttpError(400, `Invalid or missing kind. Must be one of: ${Object.keys(KIND_DISPATCH).join(', ')}`);

  const dispatch = KIND_DISPATCH[kind];

  let stored: { storagePath: string; sha256: string };
  try {
    stored = writeBufferObject(deviceId, fileBuffer);
  } catch (err: unknown) {
    log.error(`Device upload store failed for ${deviceId}: ${errMsg(err)}`);
    throw new HttpError(500, 'Failed to store upload');
  }

  const existingFileId = findFileBySha256(deviceId, stored.sha256, dispatch.fileType);
  let fileId: number;
  let deduped = false;
  if (existingFileId != null) {
    removeObjects([stored.storagePath]);
    fileId = existingFileId;
    deduped = true;
  } else {
    try {
      const metaExtra: { durationMs?: number; width?: number; height?: number } = {};
      const coerceNum = (v: unknown): number | undefined => {
        if (v == null) return undefined;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? n : undefined;
      };
      const d = coerceNum(extra.durationMs);
      const w = coerceNum(extra.width);
      const h = coerceNum(extra.height);
      if (d != null) metaExtra.durationMs = d;
      if (w != null) metaExtra.width = w;
      if (h != null) metaExtra.height = h;
      fileId = addClientFileSafe(
        deviceId,
        dispatch.fileType,
        fileName,
        mimeType,
        stored.storagePath,
        fileBuffer.length,
        stored.sha256,
        metaExtra,
      );
    } catch (err: unknown) {
      log.error(`Device upload row insert failed for ${deviceId}: ${errMsg(err)}`);
      removeObjects([stored.storagePath]);
      throw new HttpError(500, 'Failed to store upload');
    }
  }

  addLog(
    'DATA',
    dispatch.logCategory,
    `${fileName} from ${deviceId}`,
    JSON.stringify({ size: fileBuffer.length, fileId, sha256: stored.sha256, kind, deduped }),
  );

  const safeExtra: Record<string, unknown> = {};
  if (extra.durationMs != null) safeExtra.durationMs = extra.durationMs;
  if (extra.width != null) safeExtra.width = extra.width;
  if (extra.height != null) safeExtra.height = extra.height;
  if (extra.path != null) safeExtra.path = String(extra.path);
  if (extra.packageName != null) safeExtra.packageName = String(extra.packageName);

  socketService.broadcastToOwner(deviceId, ownerId, 'client:data', {
    id: deviceId,
    type: dispatch.type,
    action: dispatch.action,
    fileId,
    name: fileName,
    size: fileBuffer.length,
    sha256: stored.sha256,
    mimeType,
    deduped,
    ...safeExtra,
  });

  return { success: true, fileId };
}

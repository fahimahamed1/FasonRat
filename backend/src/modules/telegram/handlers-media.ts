import fs from 'node:fs';
import path from 'node:path';
import type { SessionUser } from '../../shared/types/index.js';
import { PAGE_PERMISSIONS } from '../../shared/types/index.js';
import { setGpsInterval } from '../devices/device-service.js';
import { listLocations } from '../devices/location-repository.js';
import { getClientFileRowsForTransfer, type ClientFileTransferRow } from '../devices/file-repository.js';
import { getState } from '../devices/client-repository.js';
import { runDeviceCommand, commandOutcomeMessage } from './command-wait.js';
import { esc, na, fmtBytes, fmtDate } from './bot-views.js';
import { setList, getList, setMode } from './bot-state.js';
import { requireDevice } from './handlers-devices.js';
import { hasPerm, permDenied } from './handlers-data.js';
import type { BotContext, Screen } from './bot-context.js';
import type { InlineKeyboard } from './telegram-api.js';
import {
  sendMessage,
  sendPhoto,
  sendVideo,
  sendAudio,
  sendDocument,
  sendLocation,
  sendChatAction,
  type TelegramApiError,
} from './telegram-api.js';

type Item = Record<string, unknown>;

interface Sender {
  photo(file: { filename: string; contentType: string; data: Buffer }, caption?: string): Promise<void>;
  video(file: { filename: string; contentType: string; data: Buffer }, caption?: string): Promise<void>;
  audio(file: { filename: string; contentType: string; data: Buffer }, caption?: string): Promise<void>;
  document(file: { filename: string; contentType: string; data: Buffer }, caption?: string): Promise<void>;
  location(latitude: number, longitude: number): Promise<void>;
  action(): Promise<void>;
}

export function makeSender(ctx: BotContext, token: string, chatId: string): Sender {
  return {
    photo: (file, caption) => sendPhoto(token, chatId, file, caption).then(() => undefined),
    video: (file, caption) => sendVideo(token, chatId, file, caption).then(() => undefined),
    audio: (file, caption) => sendAudio(token, chatId, file, caption).then(() => undefined),
    document: (file, caption) => sendDocument(token, chatId, file, caption).then(() => undefined),
    location: (latitude, longitude) => sendLocation(token, chatId, latitude, longitude).then(() => undefined),
    action: () => sendChatAction(token, chatId, 'upload_photo').then(() => undefined),
  };
}

function mimeFor(name: string, mimeType?: string | null): string {
  if (mimeType) return mimeType;
  const ext = path.extname(name).toLowerCase();
  const map: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.mp4': 'video/mp4',
    '.m4a': 'audio/mp4',
    '.mp3': 'audio/mpeg',
    '.aac': 'audio/aac',
    '.txt': 'text/plain',
  };
  return map[ext] ?? 'application/octet-stream';
}

type FileRow = ClientFileTransferRow;

function readStoredFile(row: FileRow, maxSizeBytes: number): { filename: string; contentType: string; data: Buffer } | null {
  try {
    const stat = fs.statSync(row.storagePath);
    if (stat.size > maxSizeBytes) return null;
    return {
      filename: row.originalName,
      contentType: mimeFor(row.originalName, row.mimeType),
      data: fs.readFileSync(row.storagePath),
    };
  } catch {
    return null;
  }
}

interface CameraInfo {
  id?: number;
  name?: string;
  facing?: string;
}

interface CameraStatusShape {
  capturing?: boolean;
  recording?: boolean;
  streaming?: boolean;
  providerReady?: boolean;
  hasPermission?: boolean;
}

function storedCameras(deviceId: string): CameraInfo[] {
  return getState<CameraInfo[]>(deviceId, 'cameras') ?? [];
}

function cameraLabel(cam: CameraInfo): string {
  const name = String(cam.name ?? '').trim();
  if (name) return name;
  return cam.facing === 'front' ? 'Front' : cam.facing === 'back' ? 'Back' : `Camera ${cam.id ?? '?'}`;
}

function cameraStatusLine(status: CameraStatusShape | null): string {
  if (!status) return 'Status: unknown (tap 📊 Status)';
  const parts: string[] = [];
  if (status.capturing) parts.push('capturing');
  if (status.recording) parts.push('recording');
  if (status.streaming) parts.push('streaming');
  if (status.hasPermission != null) parts.push(status.hasPermission ? 'permission granted' : 'no permission');
  return `Status: ${parts.length > 0 ? parts.join(', ') : 'idle'}`;
}

export function cameraScreen(ctx: BotContext, deviceId: string): Screen {
  if (!hasPerm(ctx.session.sessionUser, 'camera')) return permDenied('camera');
  const flash = ctx.state.data.cameraFlash === true ? 'on' : 'off';
  const quality = String(ctx.state.data.cameraQuality ?? 'high');
  const audio = ctx.state.data.videoAudio === true ? 'on' : 'off';
  const zoom = Number(ctx.state.data.cameraZoom ?? 1);
  const cameras = storedCameras(deviceId);
  const status = getState<CameraStatusShape>(deviceId, 'camera_status') ?? null;
  return {
    text: [
      '<b>📷 Camera</b>',
      '',
      cameraStatusLine(status),
      `Cameras known: ${cameras.length > 0 ? cameras.length : 'none yet (tap 🔄 List cameras)'}`,
      '',
      `Flash: ${flash}`,
      `Quality: ${quality}`,
      `Video audio: ${audio}`,
      `Zoom: ${zoom.toFixed(1)}x`,
      '',
      'Captures arrive here as messages.',
      'Live streaming is a web-panel feature and stays off in the bot.',
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [
          { text: '🤳 Front photo', callback_data: `camcap:${deviceId}:front` },
          { text: '📷 Back photo', callback_data: `camcap:${deviceId}:back` },
        ],
        [{ text: '🎯 Camera list', callback_data: `camlist:${deviceId}` }, { text: '📊 Status', callback_data: `camstat:${deviceId}` }],
        [
          { text: '🎬 Record video', callback_data: `camrec:${deviceId}:start` },
          { text: '⏹️ Stop recording', callback_data: `camrec:${deviceId}:stop` },
        ],
        [
          { text: '➖ Zoom out', callback_data: `camzoom:${deviceId}:out` },
          { text: '➕ Zoom in', callback_data: `camzoom:${deviceId}:in` },
        ],
        [
          { text: '🔥/🌙 Flash', callback_data: `camflash:${deviceId}` },
          { text: '🎚️ Quality', callback_data: `camq:${deviceId}` },
          { text: '🔊/🔇 Audio', callback_data: `camaud:${deviceId}` },
        ],
        [{ text: '🔦 Torch on', callback_data: `camtorch:${deviceId}:1` }, { text: 'Torch off', callback_data: `camtorch:${deviceId}:0` }],
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export async function cameraListScreen(ctx: BotContext, deviceId: string): Promise<Screen> {
  if (!hasPerm(ctx.session.sessionUser, 'camera')) return permDenied('camera');
  let cameras = storedCameras(deviceId);
  if (cameras.length === 0) {
    const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'camera', 'list', {}, 15_000);
    if (outcome.data && Array.isArray((outcome.data as Item).cameras)) {
      cameras = (outcome.data as Item).cameras as CameraInfo[];
    }
  }
  if (cameras.length === 0) {
    return {
      text: [
        '<b>🎯 Cameras</b>',
        '',
        'No camera list yet. The device reports cameras when it answers a list request.',
        '',
        'Front and Back photo buttons still work with the default cameras.',
      ].join('\n'),
      keyboard: {
        inline_keyboard: [
          [{ text: '🔄 Refresh list', callback_data: `camlist:${deviceId}` }],
          [{ text: '⬅️ Camera', callback_data: `tab:camera:${deviceId}:0` }],
        ],
      },
    };
  }
  setList(ctx.state, `cams:${deviceId}`, cameras);
  const rows = cameras.slice(0, 10).map((cam, i) => [
    { text: `📸 ${cameraLabel(cam).slice(0, 26)}`, callback_data: `camcapl:${deviceId}:${i}` },
  ]);
  return {
    text: [`<b>🎯 Cameras</b> (${cameras.length})`, '', 'Tap a camera to take a photo with it.'].join('\n'),
    keyboard: {
      inline_keyboard: [
        ...rows,
        [{ text: '🔄 Refresh list', callback_data: `camlist:${deviceId}` }],
        [{ text: '⬅️ Camera', callback_data: `tab:camera:${deviceId}:0` }],
      ],
    },
  };
}

export async function cameraStatus(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'camera', 'status', {}, 12_000);
  const data = (outcome.data ?? {}) as CameraStatusShape;
  const stored = getState<CameraStatusShape>(deviceId, 'camera_status');
  const merged = outcome.status === 'responded' ? data : (stored ?? data);
  return {
    text: [
      '<b>📊 Camera status</b>',
      '',
      cameraStatusLine(outcome.status === 'responded' ? data : merged),
      outcome.ok ? '' : commandOutcomeMessage(outcome, 'Camera status', 'Device offline. Status queued.', 'Status requested'),
    ]
      .filter(Boolean)
      .join('\n'),
    keyboard: { inline_keyboard: [[{ text: '🔄 Refresh', callback_data: `camstat:${deviceId}` }], [{ text: '⬅️ Camera', callback_data: `tab:camera:${deviceId}:0` }]] },
  };
}

export async function cameraZoom(ctx: BotContext, deviceId: string, direction: string): Promise<Screen> {
  const current = Number(ctx.state.data.cameraZoom ?? 1);
  const next = direction === 'in' ? Math.min(10, current + 0.5) : Math.max(1, current - 0.5);
  ctx.state.data.cameraZoom = next;
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'camera', 'zoom', { ratio: next }, 12_000);
  const note = commandOutcomeMessage(outcome, `Zoom ${next.toFixed(1)}x`, 'Device offline. Zoom queued.', `Zoom set to ${next.toFixed(1)}x`);
  const screen = cameraScreen(ctx, deviceId);
  return { text: `${note}\n\n${screen.text}`, keyboard: screen.keyboard };
}

async function sendNewestFile(
  ctx: BotContext,
  deviceId: string,
  fileType: string,
  since: Date,
  sender: Sender,
  caption: string,
): Promise<string | null> {
  const rows = getClientFileRowsForTransfer(deviceId, fileType, 1, 0);
  if (rows.length === 0) return null;
  const row = rows[0];
  if (row.createdAt && row.createdAt.getTime() < since.getTime() - 2000) return null;
  const file = readStoredFile(row, 45 * 1024 * 1024);
  if (!file) return `Captured, but the file is too large for Telegram (${fmtBytes(row.fileSize)}). Download it from the web panel.`;
  await sender.action();
  if (fileType === 'photo') await sender.photo(file, caption);
  else if (fileType === 'video') await sender.video(file, caption);
  else await sender.audio(file, caption);
  return null;
}

export async function cameraCapture(ctx: BotContext, deviceId: string, camera: string, sender: Sender): Promise<Screen> {
  const startedAt = new Date();
  const flash = ctx.state.data.cameraFlash === true;
  const quality = String(ctx.state.data.cameraQuality ?? 'high');
  const outcome = await runDeviceCommand(
    ctx.session.sessionUser,
    deviceId,
    'camera',
    'capture',
    { camera, flash, quality },
    30_000,
  );
  if (!outcome.ok && outcome.status !== 'delivered') {
    return { text: commandOutcomeMessage(outcome, 'Capture', 'Device offline. Capture queued. Media lands in Downloads.', 'Capturing…') };
  }
  const error = await sendNewestFile(ctx, deviceId, 'photo', startedAt, sender, `📷 Camera capture`);
  if (error) return { text: error };
  if (outcome.status === 'delivered') return { text: 'Capturing… the photo will arrive shortly.' };
  return { text: '✅ Photo captured and delivered.' };
}

export async function cameraCaptureFromList(ctx: BotContext, deviceId: string, index: number, sender: Sender): Promise<Screen | null> {
  const cameras = getList(ctx.state, `cams:${deviceId}`) as CameraInfo[];
  const cam = cameras[index];
  if (!cam) return { text: '⚠️ Camera no longer available. Open the camera list again.' };
  const cameraId = cam.id != null ? String(cam.id) : cameraLabel(cam);
  return cameraCapture(ctx, deviceId, cameraId, sender);
}

export async function cameraRecord(ctx: BotContext, deviceId: string, action: string, sender: Sender): Promise<Screen> {
  if (action === 'start') {
    const quality = String(ctx.state.data.cameraQuality ?? 'high');
    const audio = ctx.state.data.videoAudio === true;
    const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'camera', 'record_start', { quality, audio }, 15_000);
    return { text: commandOutcomeMessage(outcome, 'Recording started', 'Device offline. Record queued.', 'Recording started. Tap Stop when done.') };
  }
  const startedAt = new Date();
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'camera', 'record_stop', {}, 30_000);
  if (!outcome.ok && outcome.status !== 'delivered') {
    return { text: commandOutcomeMessage(outcome, 'Stop recording', 'Device offline. Stop queued.', 'Stopping…') };
  }
  const error = await sendNewestFile(ctx, deviceId, 'video', startedAt, sender, '🎬 Video recording');
  if (error) return { text: error };
  if (outcome.status === 'delivered') return { text: 'Recording stopped. The video arrives shortly.' };
  return { text: '✅ Video captured and delivered.' };
}

export function cameraFlashToggle(ctx: BotContext, deviceId: string): Screen {
  ctx.state.data.cameraFlash = ctx.state.data.cameraFlash !== true;
  return cameraScreen(ctx, deviceId);
}

export function cameraQualityToggle(ctx: BotContext, deviceId: string): Screen {
  const current = String(ctx.state.data.cameraQuality ?? 'high');
  ctx.state.data.cameraQuality = current === 'high' ? 'medium' : 'high';
  return cameraScreen(ctx, deviceId);
}

export function cameraAudioToggle(ctx: BotContext, deviceId: string): Screen {
  ctx.state.data.videoAudio = ctx.state.data.videoAudio !== true;
  return cameraScreen(ctx, deviceId);
}

export async function cameraTorch(ctx: BotContext, deviceId: string, enabled: boolean): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'camera', 'torch', { enabled }, 12_000);
  return { text: commandOutcomeMessage(outcome, `Torch ${enabled ? 'on' : 'off'}`, 'Device offline. Torch queued.', `Torch ${enabled ? 'on' : 'off'}`) };
}

export function micScreen(ctx: BotContext, deviceId: string): Screen {
  if (!hasPerm(ctx.session.sessionUser, 'mic')) return permDenied('mic');
  const seconds = Number(ctx.state.data.micSeconds ?? 30);
  return {
    text: [
      '<b>🎙️ Microphone</b>',
      '',
      `Recording length: <b>${seconds}s</b>`,
      '',
      'Recordings arrive here as voice messages.',
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [{ text: '🎙️ Record now', callback_data: `micrec:${deviceId}` }],
        [
          { text: '10s', callback_data: `micsec:${deviceId}:10` },
          { text: '30s', callback_data: `micsec:${deviceId}:30` },
          { text: '60s', callback_data: `micsec:${deviceId}:60` },
          { text: 'Custom', callback_data: `micsec:${deviceId}:custom` },
        ],
        [
          { text: '⏹️ Stop', callback_data: `micstop:${deviceId}` },
          { text: '📊 Status', callback_data: `micstat:${deviceId}` },
        ],
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export function micSecondsSet(ctx: BotContext, deviceId: string, value: string): Screen {
  if (value === 'custom') {
    setMode(ctx.chatId, 'mic_seconds', { deviceId });
    return {
      text: '🎙️ Recording length\n\nSend seconds between 5 and 300.',
      keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `mic:${deviceId}` }]] },
    };
  }
  ctx.state.data.micSeconds = Number(value);
  return micScreen(ctx, deviceId);
}

export async function micRecord(ctx: BotContext, deviceId: string, sender: Sender): Promise<Screen> {
  const seconds = Math.min(300, Math.max(5, Number(ctx.state.data.micSeconds ?? 30)));
  const bitrate = 128000;
  const startedAt = new Date();
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'mic', 'start', { seconds, bitrate }, 15_000);
  if (!outcome.ok) {
    return { text: commandOutcomeMessage(outcome, `Recording (${seconds}s)`, 'Device offline. Recording queued.', 'Recording started') };
  }
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  const error = await sendNewestFile(ctx, deviceId, 'recording', startedAt, sender, `🎙️ ${seconds}s recording`);
  if (error) return { text: error };
  return { text: `✅ ${seconds}s recording delivered.` };
}

export async function micStop(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'mic', 'stop', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'Stop recording', 'Device offline. Stop queued.', 'Recording stopped') };
}

export async function micStatus(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'mic', 'status', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'Mic status', 'Device offline. Status queued.', 'Status requested') };
}

interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number | null;
  modified: string | null;
}

export async function filesListScreen(ctx: BotContext, deviceId: string, dirPath: string): Promise<Screen> {
  if (!hasPerm(ctx.session.sessionUser, 'files')) return permDenied('files');
  await requireDevice(ctx, deviceId);
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', 'list', { path: dirPath }, 20_000);
  if (!outcome.ok || !outcome.data) {
    return {
      text: [
        '<b>📁 Files</b>',
        '',
        commandOutcomeMessage(outcome, 'Listing', 'Device offline. Listing queued. Tap Try again shortly.', 'Listing…'),
        '',
        `Path: <code>${esc(dirPath || '/')}</code>`,
      ].join('\n'),
      keyboard: {
        inline_keyboard: [
          [{ text: '🔄 Try again', callback_data: `fl:${deviceId}:${encodeURIComponent(dirPath)}` }],
          [{ text: '🔍 Search', callback_data: `fsearch:${deviceId}` }],
          [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
        ],
      },
    };
  }
  const entries = Array.isArray(outcome.data.entries) ? (outcome.data.entries as Item[]) : [];
  const mapped: FileEntry[] = entries.map((e) => ({
    name: String(e.name ?? ''),
    path: String(e.path ?? ''),
    isDir: e.isDir === true || e.isDirectory === true,
    size: (e.size as number | null) ?? null,
    modified: (e.modified as string | null) ?? null,
  }));
  mapped.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
  setList(ctx.state, `files:${deviceId}`, mapped);
  ctx.state.data.filePath = dirPath;
  const rows = mapped.slice(0, 12).map((entry, i) => [
    { text: `${entry.isDir ? '📂' : '📄'} ${entry.name.slice(0, 28)}`, callback_data: `fe:${deviceId}:${i}` },
  ]);
  const parent = dirPath && dirPath !== '/' ? dirPath.replace(/\/[^/]*\/?$/, '') || '/' : null;
  const nav: InlineKeyboard = {
    inline_keyboard: [
      ...(parent !== null ? [[{ text: '⬆️ Up', callback_data: `fl:${deviceId}:${encodeURIComponent(parent)}` }]] : []),
      [
        { text: '🔄 Refresh', callback_data: `fl:${deviceId}:${encodeURIComponent(dirPath)}` },
        { text: '🔍 Search', callback_data: `fsearch:${deviceId}` },
        { text: '📂 New folder', callback_data: `fmkdir:${deviceId}` },
      ],
      [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
    ],
  };
  return {
    text: [
      `<b>📁 Files</b>`,
      `Path: <code>${esc(dirPath || '/')}</code>`,
      `${entries.length} entries`,
    ].join('\n'),
    keyboard: { inline_keyboard: [...rows, ...nav.inline_keyboard] },
  };
}

export async function fileDetailScreen(ctx: BotContext, deviceId: string, index: number): Promise<Screen> {
  const entries = getList(ctx.state, `files:${deviceId}`);
  const entry = entries[index] as FileEntry | undefined;
  if (!entry) return { text: '⚠️ Entry no longer available. Refresh the folder.' };
  if (entry.isDir) {
    return filesListScreen(ctx, deviceId, entry.path);
  }
  setList(ctx.state, `fentry:${deviceId}`, [entry]);
  return {
    text: [
      '<b>📄 File</b>',
      '',
      `Name: <b>${esc(entry.name)}</b>`,
      `Path: <code>${esc(entry.path)}</code>`,
      `Size: ${fmtBytes(entry.size)}`,
      `Modified: ${fmtDate(entry.modified)}`,
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [
          { text: '📤 Download', callback_data: `fdl:${deviceId}:${index}` },
          { text: '📖 Read', callback_data: `frd:${deviceId}:${index}` },
        ],
        [
          { text: 'ℹ️ Info', callback_data: `finfo:${deviceId}:${index}` },
          { text: '📝 Rename', callback_data: `frn:${deviceId}:${index}` },
        ],
        [
          { text: '🗑️ Delete', callback_data: `fdel:${deviceId}:${index}` },
          { text: '🔒 Encrypt', callback_data: `fenc:${deviceId}:${index}` },
        ],
        [{ text: '🔑 Decrypt', callback_data: `fdec:${deviceId}:${index}` }],
        [
          { text: '⬆️ Up', callback_data: `fl:${deviceId}:${encodeURIComponent(parentOf(entry.path))}` },
          { text: '⬅️ Device', callback_data: `dev:${deviceId}` },
        ],
      ],
    },
  };
}

function parentOf(filePath: string): string {
  const parent = filePath.replace(/\/[^/]*\/?$/, '');
  return parent === '' ? '/' : parent;
}

export async function fileDownload(ctx: BotContext, deviceId: string, index: number, sender: Sender): Promise<Screen | null> {
  const entries = getList(ctx.state, `files:${deviceId}`);
  const entry = entries[index] as FileEntry | undefined;
  if (!entry) return { text: '⚠️ Entry no longer available.' };
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', 'download', { path: entry.path }, 45_000);
  if (!outcome.ok && outcome.status !== 'delivered') {
    return { text: commandOutcomeMessage(outcome, 'Download', 'Device offline. Download queued.', 'Downloading…') };
  }
  const startedAt = new Date(Date.now() - 60_000);
  const types = ['download', 'upload'];
  for (const fileType of types) {
    const rows = getClientFileRowsForTransfer(deviceId, fileType, 5, 0);
    const match = rows.find((row) => row.createdAt && row.createdAt.getTime() >= startedAt.getTime());
    if (match) {
      const file = readStoredFile(match, 45 * 1024 * 1024);
      if (!file) return { text: `⚠️ File too large for Telegram (${fmtBytes(match.fileSize)}).` };
      await sender.action();
      await sender.document(file, `📄 ${entry.name}`);
      return null;
    }
  }
  return { text: '📥 Download delivered. The file appears in Downloads when the transfer completes.' };
}

export async function fileRead(ctx: BotContext, deviceId: string, index: number, sender: Sender): Promise<Screen | null> {
  const entries = getList(ctx.state, `files:${deviceId}`);
  const entry = entries[index] as FileEntry | undefined;
  if (!entry) return { text: '⚠️ Entry no longer available.' };
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', 'read', { path: entry.path, maxBytes: 262144 }, 20_000);
  if (!outcome.ok || !outcome.data) {
    return { text: commandOutcomeMessage(outcome, 'Read', 'Device offline. Read queued.', 'Reading…') };
  }
  const content = String(outcome.data.content ?? outcome.data.text ?? '');
  if (!content) return { text: '⚠️ Empty file or binary content.' };
  const file = {
    filename: entry.name.slice(0, 40),
    contentType: 'text/plain',
    data: Buffer.from(content, 'utf8'),
  };
  await sender.document(file, `📖 ${entry.name}`);
  return null;
}

export async function fileInfo(ctx: BotContext, deviceId: string, index: number): Promise<Screen> {
  const entries = getList(ctx.state, `files:${deviceId}`);
  const entry = entries[index] as FileEntry | undefined;
  if (!entry) return { text: '⚠️ Entry no longer available.' };
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', 'info', { path: entry.path }, 15_000);
  if (!outcome.ok || !outcome.data) {
    return { text: commandOutcomeMessage(outcome, 'File info', 'Device offline. Info queued.', 'Requesting info…') };
  }
  const d = outcome.data as Item;
  const lines = [
    '<b>ℹ️ File info</b>',
    '',
    `Name: <b>${esc(na(d.name ?? entry.name))}</b>`,
    `Path: <code>${esc(String(d.path ?? entry.path))}</code>`,
    `Type: ${d.isDirectory === true || d.isDir === true ? 'Folder' : 'File'}`,
    `Size: ${fmtBytes(Number(d.size ?? entry.size ?? 0))}`,
  ];
  if (d.modified) lines.push(`Modified: ${fmtDate(d.modified)}`);
  if (d.created) lines.push(`Created: ${fmtDate(d.created)}`);
  if (d.readable != null) lines.push(`Readable: ${d.readable === true ? 'yes' : 'no'}`);
  if (d.writable != null) lines.push(`Writable: ${d.writable === true ? 'yes' : 'no'}`);
  if (d.executable != null) lines.push(`Executable: ${d.executable === true ? 'yes' : 'no'}`);
  if (d.hidden != null) lines.push(`Hidden: ${d.hidden === true ? 'yes' : 'no'}`);
  if (d.mimeType) lines.push(`MIME: ${esc(String(d.mimeType))}`);
  if (d.owner) lines.push(`Owner: ${esc(String(d.owner))}`);
  if (d.permissions) lines.push(`Mode: ${esc(String(d.permissions))}`);
  const known = ['name', 'path', 'isDirectory', 'isDir', 'size', 'modified', 'created', 'readable', 'writable', 'executable', 'hidden', 'mimeType', 'owner', 'permissions'];
  const extras = Object.keys(d).filter((k) => !known.includes(k) && d[k] != null && typeof d[k] !== 'object');
  for (const key of extras.slice(0, 8)) lines.push(`${esc(key)}: ${esc(String(d[key]))}`);
  return {
    text: lines.join('\n'),
    keyboard: {
      inline_keyboard: [
        [{ text: '🔄 Refresh', callback_data: `finfo:${deviceId}:${index}` }],
        [{ text: '⬅️ Folder', callback_data: `fl:${deviceId}:${encodeURIComponent(parentOf(entry.path))}` }],
      ],
    },
  };
}

export function fileRenamePrompt(ctx: BotContext, deviceId: string, index: number): Screen {
  const entries = getList(ctx.state, `files:${deviceId}`);
  const entry = entries[index] as FileEntry | undefined;
  if (!entry) return { text: '⚠️ Entry no longer available.' };
  setMode(ctx.chatId, 'file_rename', { deviceId, filePath: entry.path });
  return {
    text: `📝 Rename <code>${esc(entry.name)}</code>\n\nSend the new name.`,
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `fl:${deviceId}:${encodeURIComponent(parentOf(entry.path))}` }]] },
  };
}

export async function fileRenameSubmit(ctx: BotContext, deviceId: string, newPath: string, newName: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', 'rename', { path: newPath, newName }, 15_000);
  return { text: commandOutcomeMessage(outcome, 'Rename', 'Device offline. Rename queued.', `Renamed to ${esc(newName)}`) };
}

export async function fileDelete(ctx: BotContext, deviceId: string, index: number): Promise<Screen> {
  const entries = getList(ctx.state, `files:${deviceId}`);
  const entry = entries[index] as FileEntry | undefined;
  if (!entry) return { text: '⚠️ Entry no longer available.' };
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', 'delete', { path: entry.path }, 15_000);
  return { text: commandOutcomeMessage(outcome, `Delete ${esc(entry.name)}`, 'Device offline. Delete queued.', `Deleted ${esc(entry.name)}`) };
}

export function fileMkdirPrompt(ctx: BotContext, deviceId: string): Screen {
  setMode(ctx.chatId, 'file_mkdir', { deviceId });
  return {
    text: '📂 New folder\n\nSend the folder path.',
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `dev:${deviceId}` }]] },
  };
}

export async function fileMkdirSubmit(ctx: BotContext, deviceId: string, newPath: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', 'mkdir', { path: newPath }, 15_000);
  return { text: commandOutcomeMessage(outcome, 'Create folder', 'Device offline. Folder queued.', `Folder ${esc(newPath)} created`) };
}

export function fileSearchPrompt(ctx: BotContext, deviceId: string): Screen {
  setMode(ctx.chatId, 'file_search', { deviceId });
  return {
    text: '🔍 Search files\n\nSend the search term.',
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `dev:${deviceId}` }]] },
  };
}

export async function fileSearchSubmit(ctx: BotContext, deviceId: string, query: string): Promise<Screen> {
  const currentPath = String(ctx.state.data.filePath ?? '/');
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', 'search', { path: currentPath, query }, 25_000);
  if (!outcome.ok || !outcome.data) {
    return { text: commandOutcomeMessage(outcome, 'Search', 'Device offline. Search queued.', 'Searching…') };
  }
  const results = Array.isArray(outcome.data.results) ? (outcome.data.results as Item[]) : [];
  const mapped: FileEntry[] = results.slice(0, 10).map((e) => ({
    name: String(e.name ?? ''),
    path: String(e.path ?? ''),
    isDir: e.isDir === true || e.isDirectory === true,
    size: (e.size as number | null) ?? null,
    modified: null,
  }));
  setList(ctx.state, `files:${deviceId}`, mapped);
  const rows = mapped.map((entry, i) => [{ text: `${entry.isDir ? '📂' : '📄'} ${entry.name.slice(0, 30)}`, callback_data: `fe:${deviceId}:${i}` }]);
  return {
    text: `<b>🔍 Search "${esc(query)}"</b> (${results.length})`,
    keyboard: { inline_keyboard: [...rows, [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }]] },
  };
}

export function fileCryptPrompt(ctx: BotContext, deviceId: string, index: number, mode: 'encrypt' | 'decrypt'): Screen {
  const entries = getList(ctx.state, `files:${deviceId}`);
  const entry = entries[index] as FileEntry | undefined;
  if (!entry) return { text: '⚠️ Entry no longer available.' };
  setMode(ctx.chatId, mode === 'encrypt' ? 'file_encrypt' : 'file_decrypt', { deviceId, filePath: entry.path });
  return {
    text: `${mode === 'encrypt' ? '🔒 Encrypt' : '🔑 Decrypt'} <code>${esc(entry.name)}</code>\n\nSend the password.`,
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `fl:${deviceId}:${encodeURIComponent(parentOf(entry.path))}` }]] },
  };
}

export async function fileCryptSubmit(ctx: BotContext, deviceId: string, filePath: string, mode: 'encrypt' | 'decrypt', password: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'files', mode, { path: filePath, password }, 20_000);
  return { text: commandOutcomeMessage(outcome, mode === 'encrypt' ? 'Encrypt' : 'Decrypt', 'Device offline. Command queued.', 'Done') };
}

export async function gpsScreen(ctx: BotContext, deviceId: string): Promise<Screen> {
  if (!hasPerm(ctx.session.sessionUser, 'location')) return permDenied('location');
  let intervalLine = 'Interval: unknown';
  let streamingLine = '';
  try {
    const device = await requireDevice(ctx, deviceId);
    if (typeof device.gpsInterval === 'number' && device.gpsInterval >= 0) {
      intervalLine = device.gpsInterval > 0 ? `Reconnect interval: ${device.gpsInterval}s` : 'Reconnect interval: off';
    }
  } catch {
    intervalLine = '';
  }
  if (liveGpsTasks.has(`${ctx.chatId}:${deviceId}`)) {
    streamingLine = '📡 Live delivery is running. Tap ⏹️ Stop to end it.';
  }
  return {
    text: [
      '<b>📍 GPS</b>',
      '',
      'Request a fix or run a live burst. Fixes arrive as map messages.',
      streamingLine,
      '',
      intervalLine,
    ]
      .filter(Boolean)
      .join('\n'),
    keyboard: {
      inline_keyboard: [
        [
          { text: '📍 Get location', callback_data: `gpsget:${deviceId}` },
          { text: '📊 Status', callback_data: `gpsstat:${deviceId}` },
        ],
        [
          { text: '▶️ Live 30s', callback_data: `gpsstream:${deviceId}:30000` },
          { text: '60s', callback_data: `gpsstream:${deviceId}:60000` },
        ],
        [
          { text: '⏹️ Stop live', callback_data: `gpsstream:${deviceId}:0` },
          { text: '⚙️ Set interval', callback_data: `gpsint:${deviceId}` },
        ],
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export async function gpsGet(ctx: BotContext, deviceId: string, sender: Sender): Promise<Screen> {
  const startedCount = listLocations(deviceId, 1).total;
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'location', 'get', {}, 25_000);
  if (!outcome.ok && outcome.status !== 'delivered') {
    return { text: commandOutcomeMessage(outcome, 'Location request', 'Device offline. Request queued. The fix arrives when the device reconnects.', 'Locating…') };
  }
  const { items } = listLocations(deviceId, 1);
  const latest = items[0] as Item | undefined;
  if (latest && listLocations(deviceId, 1).total > startedCount) {
    const latitude = Number(latest.latitude);
    const longitude = Number(latest.longitude);
    if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
      await sender.location(latitude, longitude);
      return { text: `📍 Fix received: ${latitude.toFixed(6)}, ${longitude.toFixed(6)} (±${na(latest.accuracy)}m, ${esc(na(latest.provider))})` };
    }
  }
  return { text: commandOutcomeMessage(outcome, 'Location request', 'Device offline. Request queued.', 'Locating…') };
}

interface LiveGpsTask {
  cancel: boolean;
}

const liveGpsTasks = new Map<string, LiveGpsTask>();

function locationRowTime(row: Item): number {
  const raw = row.fixTime ?? row.time ?? row.createdAt;
  const t = new Date(String(raw ?? '')).getTime();
  return Number.isFinite(t) ? t : 0;
}

async function deliverLiveFixes(
  ctx: BotContext,
  deviceId: string,
  sender: Sender,
  task: LiveGpsTask,
  startedAtMs: number,
  durationMs: number,
): Promise<void> {
  const key = `${ctx.chatId}:${deviceId}`;
  let sent = 0;
  let lastSentMs = startedAtMs - 1_000;
  const endAt = Date.now() + durationMs;
  try {
    while (Date.now() < endAt && !task.cancel && sent < 20) {
      await sleepSeconds(5);
      const { items } = listLocations(deviceId, 50);
      const fresh = (items as Item[])
        .filter((row) => locationRowTime(row) > lastSentMs)
        .sort((a, b) => locationRowTime(a) - locationRowTime(b));
      for (const fix of fresh) {
        const latitude = Number(fix.latitude);
        const longitude = Number(fix.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
        if (task.cancel || sent >= 20) break;
        await sender.location(latitude, longitude);
        lastSentMs = Math.max(lastSentMs, locationRowTime(fix));
        sent += 1;
      }
    }
  } catch {
  } finally {
    liveGpsTasks.delete(key);
    if (!task.cancel) {
      await runDeviceCommand(ctx.session.sessionUser, deviceId, 'location', 'stream_stop', {}, 8_000).catch(() => undefined);
      await sendMessage(
        ctx.token,
        ctx.chatId,
        sent > 0 ? `📡 Live GPS ended. ${sent} fix${sent === 1 ? '' : 'es'} delivered.` : '📡 Live GPS ended. No fixes arrived while it was running.',
      ).catch(() => undefined);
    }
  }
}

function sleepSeconds(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

export async function gpsStream(ctx: BotContext, deviceId: string, intervalMs: number): Promise<Screen> {
  const key = `${ctx.chatId}:${deviceId}`;
  if (intervalMs <= 0) {
    const task = liveGpsTasks.get(key);
    if (task) task.cancel = true;
    const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'location', 'stream_stop', {}, 12_000);
    return { text: commandOutcomeMessage(outcome, 'Live stop', 'Device offline. Stop queued.', 'Live GPS stopped') };
  }
  if (liveGpsTasks.has(key)) {
    return { text: '⚠️ Live GPS is already running for this device. Tap ⏹️ Stop live first.' };
  }
  const startedAtMs = Date.now();
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'location', 'stream_start', { intervalMs: 5_000 }, 12_000);
  if (!outcome.ok && outcome.status !== 'delivered') {
    return { text: commandOutcomeMessage(outcome, 'Live GPS', 'Device offline. Live command queued.', 'Live GPS starting…') };
  }
  const task: LiveGpsTask = { cancel: false };
  liveGpsTasks.set(key, task);
  void deliverLiveFixes(ctx, deviceId, makeSender(ctx, ctx.token, ctx.chatId), task, startedAtMs, intervalMs);
  return {
    text: `📡 Live GPS started. Fixes arrive as map messages for the next ${Math.round(intervalMs / 1000)}s.\n\nTap ⏹️ Stop live to end early.`,
    keyboard: { inline_keyboard: [[{ text: '⏹️ Stop live', callback_data: `gpsstream:${deviceId}:0` }], [{ text: '⬅️ GPS', callback_data: `gps:${deviceId}` }]] },
  };
}

export async function gpsStatus(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'location', 'status', {}, 12_000);
  const streaming = outcome.data?.streaming === true;
  const intervalMs = Number(outcome.data?.intervalMs ?? 0);
  const live = liveGpsTasks.has(`${ctx.chatId}:${deviceId}`);
  const state = outcome.status === 'responded' ? (streaming ? '🟢 Streaming on device' : '⚪ Idle on device') : commandOutcomeMessage(outcome, 'GPS status', 'Device offline. Status queued.', 'Status requested');
  return {
    text: [
      '<b>📊 GPS status</b>',
      '',
      state,
      outcome.status === 'responded' && intervalMs > 0 ? `Device interval: ${Math.round(intervalMs / 1000)}s` : '',
      live ? '📡 Live delivery running in this chat' : '',
    ]
      .filter(Boolean)
      .join('\n'),
    keyboard: { inline_keyboard: [[{ text: '🔄 Refresh', callback_data: `gpsstat:${deviceId}` }], [{ text: '⬅️ GPS', callback_data: `gps:${deviceId}` }]] },
  };
}

export function gpsIntervalPrompt(ctx: BotContext, deviceId: string): Screen {
  setMode(ctx.chatId, 'gps_interval', { deviceId });
  return {
    text: '⚙️ GPS interval\n\nSend seconds, 0 stops streaming.',
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `gps:${deviceId}` }]] },
  };
}

export function gpsIntervalSubmit(ctx: BotContext, deviceId: string, seconds: number): Screen {
  setGpsInterval(ctx.session.sessionUser, deviceId, seconds);
  ctx.state.data.gpsInterval = seconds;
  return { text: `⚙️ GPS interval set to ${seconds}s (0 = streaming off).` };
}

const DOWNLOAD_TYPES = [
  { key: 'photo', label: '🖼️ Photos' },
  { key: 'video', label: '🎬 Videos' },
  { key: 'recording', label: '🎙️ Recordings' },
  { key: 'download', label: '📥 Downloads' },
  { key: 'upload', label: '📤 Uploads' },
] as const;

export function downloadsScreen(ctx: BotContext, deviceId: string): Screen {
  const user = ctx.session.sessionUser;
  if (!user.permissions.includes(PAGE_PERMISSIONS.downloads)) {
    return { text: '⚠️ This feature requires the files:download permission.' };
  }
  const rows: { text: string; callback_data: string }[][] = DOWNLOAD_TYPES.map((t) => [{ text: t.label, callback_data: `dl:${t.key}:${deviceId}:0` }]);
  rows.push([{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }]);
  return {
    text: '<b>📥 Downloads</b>\n\nPick a category. Files arrive as messages.',
    keyboard: { inline_keyboard: rows },
  };
}

const DL_PAGE_SIZE = 6;

export function downloadsTypeScreen(ctx: BotContext, deviceId: string, fileType: string, page: number): Screen {
  const items = getClientFileRowsForTransfer(deviceId, fileType, DL_PAGE_SIZE, page * DL_PAGE_SIZE);
  const total = getClientFileRowsForTransfer(deviceId, fileType).length;
  setList(ctx.state, `dl:${fileType}:${deviceId}`, items);
  const typeLabel = DOWNLOAD_TYPES.find((t) => t.key === fileType)?.label ?? fileType;
  const canDelete = ctx.session.sessionUser.permissions.includes('device:delete');
  const rows = items.map((row, i) => {
    const cells = [{ text: `📄 ${row.originalName.slice(0, 28)} (${fmtBytes(row.fileSize)})`, callback_data: `dlopen:${fileType}:${deviceId}:${i}` }];
    if (canDelete) cells.push({ text: '🗑️', callback_data: `dldel:${fileType}:${deviceId}:${i}` });
    return cells;
  });
  const pages = Math.max(1, Math.ceil(total / DL_PAGE_SIZE));
  const nav: { text: string; callback_data: string }[][] = [];
  if (pages > 1) {
    const p: { text: string; callback_data: string }[] = [];
    if (page > 0) p.push({ text: '◀️ Prev', callback_data: `dlp:${fileType}:${deviceId}:${page - 1}` });
    if (page < pages - 1) p.push({ text: 'Next ▶️', callback_data: `dlp:${fileType}:${deviceId}:${page + 1}` });
    nav.push(p);
  }
  nav.push([{ text: '⬅️ Downloads', callback_data: `tab:downloads:${deviceId}:0` }]);
  return {
    text: `<b>${typeLabel}</b> (${total})${pages > 1 ? ` (page ${page + 1}/${pages})` : ''}`,
    keyboard: { inline_keyboard: [...rows, ...nav] },
  };
}

export function downloadDeleteConfirm(ctx: BotContext, deviceId: string, fileType: string, index: number): Screen {
  if (!ctx.session.sessionUser.permissions.includes('device:delete')) {
    return { text: '⚠️ You need the device:delete permission to remove files.' };
  }
  const rows = getList(ctx.state, `dl:${fileType}:${deviceId}`) as unknown as FileRow[];
  const row = rows[index];
  if (!row) return { text: '⚠️ File no longer available.' };
  return {
    text: `🗑️ Delete <b>${esc(row.originalName)}</b> from panel storage?`,
    keyboard: {
      inline_keyboard: [
        [{ text: '🗑️ Yes, delete', callback_data: `dldelyes:${fileType}:${deviceId}:${index}` }],
        [{ text: '❌ Cancel', callback_data: `dlp:${fileType}:${deviceId}:0` }],
      ],
    },
  };
}

export async function downloadDeleteGo(ctx: BotContext, deviceId: string, fileType: string, index: number): Promise<Screen> {
  if (!ctx.session.sessionUser.permissions.includes('device:delete')) {
    return { text: '⚠️ You need the device:delete permission to remove files.' };
  }
  const rows = getList(ctx.state, `dl:${fileType}:${deviceId}`) as unknown as FileRow[];
  const row = rows[index];
  if (!row) return { text: '⚠️ File no longer available.' };
  const result = await downloadsDelete(ctx, ctx.session.sessionUser, deviceId, row.id);
  return {
    text: result.text,
    keyboard: { inline_keyboard: [[{ text: '⬅️ Back', callback_data: `dlp:${fileType}:${deviceId}:0` }]] },
  };
}

export async function downloadsSend(ctx: BotContext, deviceId: string, fileType: string, index: number, sender: Sender): Promise<Screen | null> {
  const rows = getList(ctx.state, `dl:${fileType}:${deviceId}`) as unknown as FileRow[];
  const row = rows[index];
  if (!row) return { text: '⚠️ File no longer available.' };
  const file = readStoredFile(row, 45 * 1024 * 1024);
  if (!file) return { text: `⚠️ File too large for Telegram (${fmtBytes(row.fileSize)}).` };
  await sender.action();
  if (fileType === 'photo') await sender.photo(file);
  else if (fileType === 'video') await sender.video(file);
  else if (fileType === 'recording') await sender.audio(file);
  else await sender.document(file);
  return null;
}

export async function downloadsDelete(ctx: BotContext, user: SessionUser, deviceId: string, fileId: number): Promise<Screen> {
  const { deleteDeviceFile } = await import('../devices/device-service.js');
  try {
    deleteDeviceFile(user, deviceId, fileId);
    return { text: '🗑️ File deleted from panel storage.' };
  } catch {
    return { text: '⚠️ Could not delete the file.' };
  }
}

export type { TelegramApiError };

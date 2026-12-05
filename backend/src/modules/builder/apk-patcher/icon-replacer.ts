import AdmZip from 'adm-zip';
import { Jimp } from 'jimp';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { log } from '../../../shared/logger/index.js';
import { addStoredFile } from './arsc-patcher.js';
import webpEncodeFn, { init as initWebpEncode } from '@jsquash/webp/encode.js';
import webpDecodeFn, { init as initWebpDecode } from '@jsquash/webp/decode.js';

declare const WebAssembly: {
  compile: (buf: ArrayBuffer | Uint8Array) => Promise<unknown>;
};

type WebpInitFn = (module?: unknown, opts?: unknown) => Promise<unknown>;
const webpEncodeInit = initWebpEncode as unknown as WebpInitFn;
const webpDecodeInit = initWebpDecode as unknown as WebpInitFn;

type WebpEncodeFn = (data: {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}) => Promise<ArrayBuffer | Uint8Array>;
type WebpDecodeFn = (
  buf: ArrayBuffer | Uint8Array,
) => Promise<{ data: Uint8ClampedArray | Uint8Array; width: number; height: number }>;
const webpEncode = webpEncodeFn as unknown as WebpEncodeFn;
const webpDecode = webpDecodeFn as unknown as WebpDecodeFn;

const require = createRequire(import.meta.url);

let webpEncodeReady: Promise<void> | null = null;
let webpDecodeReady: Promise<void> | null = null;

function ensureWebpEncode(): Promise<void> {
  if (!webpEncodeReady) {
    webpEncodeReady = (async () => {
      const wasmPath = require.resolve('@jsquash/webp/codec/enc/webp_enc_simd.wasm');
      const wasm = await readFile(wasmPath);
      const mod = await WebAssembly.compile(wasm);
      await webpEncodeInit(mod);
    })().catch((err) => {
      webpEncodeReady = null;
      throw err;
    });
  }
  return webpEncodeReady;
}

function ensureWebpDecode(): Promise<void> {
  if (!webpDecodeReady) {
    webpDecodeReady = (async () => {
      const wasmPath = require.resolve('@jsquash/webp/codec/dec/webp_dec.wasm');
      const wasm = await readFile(wasmPath);
      const mod = await WebAssembly.compile(wasm);
      await webpDecodeInit(mod);
    })().catch((err) => {
      webpDecodeReady = null;
      throw err;
    });
  }
  return webpDecodeReady;
}

function isWebp(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  );
}

type JimpImage = Awaited<ReturnType<typeof Jimp.read>>;
function asJimp(img: unknown): JimpImage {
  return img as JimpImage;
}

async function readImage(buffer: Buffer): Promise<JimpImage> {
  if (isWebp(buffer)) {
    await ensureWebpDecode();
    const decoded = await webpDecode(new Uint8Array(buffer));
    const img = asJimp(new Jimp({ width: decoded.width, height: decoded.height, color: 0x00000000 }));
    img.bitmap.data = Buffer.from(decoded.data);
    return img;
  }
  return await Jimp.read(buffer);
}

async function encodeImage(img: JimpImage, format: 'png' | 'webp'): Promise<Buffer> {
  if (format === 'webp') {
    await ensureWebpEncode();
    const rgba = new Uint8ClampedArray(img.bitmap.data);
    const result = await webpEncode({ data: rgba, width: img.width, height: img.height });
    return Buffer.from(result as Uint8Array);
  }
  return await img.getBuffer('image/png');
}

const DENSITY_SIZES: Record<string, number> = {
  'mipmap-mdpi': 48,
  'mipmap-hdpi': 72,
  'mipmap-xhdpi': 96,
  'mipmap-xxhdpi': 144,
  'mipmap-xxxhdpi': 192,
  'mipmap-xxxhdpi-v4': 192,
};

const FOREGROUND_SIZE = 432;
const SAFE_ZONE = 288;

const ICON_FILE_REGEX = /^res\/(mipmap-[^/]+)\/(ic_launcher(?:_foreground|_background)?)\.(png|webp)$/;

interface IconTarget {
  entryName: string;
  dir: string;
  base: string;
  ext: 'png' | 'webp';
}

export async function replaceIconsInApk(zip: AdmZip, iconBuffer: Buffer): Promise<void> {
  const targets: IconTarget[] = [];
  for (const e of zip.getEntries()) {
    const m = e.entryName.match(ICON_FILE_REGEX);
    if (!m) continue;
    targets.push({
      entryName: e.entryName,
      dir: m[1],
      base: m[2],
      ext: m[3] as 'png' | 'webp',
    });
  }

  if (targets.length === 0) {
    log.warn('Builder: no mipmap icons found, skipping icon replacement');
    return;
  }

  const avgColor = await computeAverageColor(iconBuffer).catch(() => ({ r: 255, g: 255, b: 255 }));

  for (const target of targets) {
    try {
      const data = await renderIcon(target, iconBuffer, avgColor);
      addStoredFile(zip, target.entryName, data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      log.warn(`Builder: ${target.entryName} failed: ${msg}`);
    }
  }

  log.info(`Builder: replaced ${targets.length} icon entries`);
}

async function renderIcon(
  target: IconTarget,
  iconBuffer: Buffer,
  avg: { r: number; g: number; b: number },
): Promise<Buffer> {
  const format = target.ext;
  if (target.base === 'ic_launcher_background') {
    const size = DENSITY_SIZES[target.dir] ?? 192;
    const color = ((avg.r << 24) | (avg.g << 16) | (avg.b << 8) | 255) >>> 0;
    const img = asJimp(new Jimp({ width: size, height: size, color }));
    return encodeImage(img, format);
  }
  if (target.base === 'ic_launcher_foreground') {
    const size = DENSITY_SIZES[target.dir] ?? 192;
    const scaled = Math.round(size * (SAFE_ZONE / FOREGROUND_SIZE));
    const inner = await readImage(iconBuffer);
    inner.contain({ w: scaled, h: scaled });
    const canvas = asJimp(new Jimp({ width: size, height: size, color: 0x00000000 }));
    canvas.composite(inner, Math.floor((size - inner.width) / 2), Math.floor((size - inner.height) / 2));
    return encodeImage(canvas, format);
  }
  const size = DENSITY_SIZES[target.dir] ?? 192;
  const img = await readImage(iconBuffer);
  img.cover({ w: size, h: size });
  return encodeImage(img, format);
}

async function computeAverageColor(iconBuffer: Buffer): Promise<{ r: number; g: number; b: number }> {
  const sample = await readImage(iconBuffer);
  sample.cover({ w: 64, h: 64 });
  const data = sample.bitmap.data;
  let rSum = 0,
    gSum = 0,
    bSum = 0,
    count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a <= 128) continue;
    rSum += data[i];
    gSum += data[i + 1];
    bSum += data[i + 2];
    count++;
  }
  if (count === 0) return { r: 255, g: 255, b: 255 };
  return {
    r: Math.round(rSum / count),
    g: Math.round(gSum / count),
    b: Math.round(bSum / count),
  };
}

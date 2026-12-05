import { readFileSync, writeFileSync } from 'node:fs';

const LFH_SIGNATURE = 0x04034b50;
const CDH_SIGNATURE = 0x02014b50;
const EOCD_SIGNATURE = 0x06054b50;

const DEFAULT_ALIGNMENT = 4;
const SO_FILE_ALIGNMENT = 4096;
const MAX_EOCD_SEARCH = 0xffff + 22;

interface ParsedEntry {
  name: string;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  data: Buffer;
  externalAttrs: number;
  internalAttrs: number;
  modTime: number;
  modDate: number;
  versionMadeBy: number;
  versionNeeded: number;
  flags: number;
  diskNumberStart: number;
  comment: Buffer;
  extra: Buffer;
}

export function alignApk(apkPath: string): void {
  const original = readFileSync(apkPath);
  const entries = parseZip(original);
  const rewritten = serializeZip(entries);
  writeFileSync(apkPath, rewritten);
}

function parseZip(data: Buffer): ParsedCdEntry[] {
  const eocdOffset = findEocd(data);
  if (eocdOffset < 0) throw new Error('zip-align: EOCD record not found');
  if (data.readUInt32LE(eocdOffset) !== EOCD_SIGNATURE) {
    throw new Error('zip-align: EOCD signature mismatch');
  }
  const cdEntriesTotal = data.readUInt16LE(eocdOffset + 10);
  const cdOffset = data.readUInt32LE(eocdOffset + 16);

  if (cdOffset + 46 > data.length) {
    throw new Error(`zip-align: CD offset ${cdOffset} out of bounds (len ${data.length})`);
  }

  const entries: ParsedCdEntry[] = [];
  let pos = cdOffset;
  for (let i = 0; i < cdEntriesTotal; i++) {
    if (data.readUInt32LE(pos) !== CDH_SIGNATURE) {
      throw new Error(`zip-align: bad CD signature at offset ${pos}`);
    }
    const entry = parseCdEntry(data, pos);
    pos += 46 + entry.name.length + entry.extra.length + entry.comment.length;
    entries.push(entry);
  }

  for (const entry of entries) {
    const lfh = parseLocalFileHeader(data, entry.localHeaderOffset);
    if (lfh.name !== entry.name) {
      throw new Error(`zip-align: LFH name mismatch (${lfh.name} vs CD ${entry.name})`);
    }
    const dataStart = entry.localHeaderOffset + 30 + lfh.name.length + lfh.extra.length;
    entry.data = data.subarray(dataStart, dataStart + entry.compressedSize);
    if (entry.data.length !== entry.compressedSize) {
      throw new Error(
        `zip-align: entry "${entry.name}" data short (got ${entry.data.length}, expected ${entry.compressedSize})`,
      );
    }
  }

  return entries;
}

interface ParsedLocalHeader {
  name: string;
  extra: Buffer;
}

function parseLocalFileHeader(data: Buffer, offset: number): ParsedLocalHeader {
  if (data.readUInt32LE(offset) !== LFH_SIGNATURE) {
    throw new Error(`zip-align: bad LFH signature at offset ${offset}`);
  }
  const nameLen = data.readUInt16LE(offset + 26);
  const extraLen = data.readUInt16LE(offset + 28);
  const name = data.subarray(offset + 30, offset + 30 + nameLen).toString('latin1');
  const extra = Buffer.from(data.subarray(offset + 30 + nameLen, offset + 30 + nameLen + extraLen));
  return { name, extra };
}

interface ParsedCdEntry extends ParsedEntry {
  localHeaderOffset: number;
}

function parseCdEntry(data: Buffer, offset: number): ParsedCdEntry {
  const versionMadeBy = data.readUInt16LE(offset + 4);
  const versionNeeded = data.readUInt16LE(offset + 6);
  const flags = data.readUInt16LE(offset + 8);
  const method = data.readUInt16LE(offset + 10);
  const modTime = data.readUInt16LE(offset + 12);
  const modDate = data.readUInt16LE(offset + 14);
  const crc32 = data.readUInt32LE(offset + 16);
  const compressedSize = data.readUInt32LE(offset + 20);
  const uncompressedSize = data.readUInt32LE(offset + 24);
  const nameLen = data.readUInt16LE(offset + 28);
  const extraLen = data.readUInt16LE(offset + 30);
  const commentLen = data.readUInt16LE(offset + 32);
  const diskNumberStart = data.readUInt16LE(offset + 34);
  const internalAttrs = data.readUInt16LE(offset + 36);
  const externalAttrs = data.readUInt32LE(offset + 38);
  const localHeaderOffset = data.readUInt32LE(offset + 42);

  const name = data.subarray(offset + 46, offset + 46 + nameLen).toString('latin1');
  const extra = Buffer.from(data.subarray(offset + 46 + nameLen, offset + 46 + nameLen + extraLen));
  const comment = Buffer.from(
    data.subarray(offset + 46 + nameLen + extraLen, offset + 46 + nameLen + extraLen + commentLen),
  );

  return {
    name,
    method,
    crc32,
    compressedSize,
    uncompressedSize,
    data: Buffer.alloc(0),
    externalAttrs,
    internalAttrs,
    modTime,
    modDate,
    versionMadeBy,
    versionNeeded,
    flags,
    diskNumberStart,
    comment,
    extra,
    localHeaderOffset,
  };
}

function findEocd(data: Buffer): number {
  const maxSearch = Math.min(data.length, MAX_EOCD_SEARCH);
  for (let i = data.length - 22; i >= data.length - maxSearch; i--) {
    if (data.readUInt32LE(i) === EOCD_SIGNATURE) {
      const commentLen = data.readUInt16LE(i + 20);
      if (i + 22 + commentLen === data.length) return i;
    }
  }
  return -1;
}

function serializeZip(entries: ParsedCdEntry[]): Buffer {
  type Slot = { entry: ParsedCdEntry; padding: number; lfhSize: number; dataOffset: number };
  const slots: Slot[] = [];
  let cursor = 0;
  for (const entry of entries) {
    const nameLen = Buffer.byteLength(entry.name, 'latin1');
    const headerSize = 30 + nameLen;
    let extraLen = entry.extra.length;
    if (entry.method === 0) {
      const alignment = entry.name.endsWith('.so') ? SO_FILE_ALIGNMENT : DEFAULT_ALIGNMENT;
      const dataOffsetUnaligned = cursor + headerSize + extraLen;
      const padding = (alignment - (dataOffsetUnaligned % alignment)) % alignment;
      extraLen += padding;
    }
    const lfhSize = headerSize + extraLen;
    slots.push({ entry, padding: extraLen - entry.extra.length, lfhSize, dataOffset: cursor + lfhSize });
    cursor += lfhSize + entry.data.length;
  }

  const chunks: Buffer[] = [];
  for (const slot of slots) {
    const { entry, padding } = slot;
    const nameBuf = Buffer.from(entry.name, 'latin1');
    const newExtra = Buffer.concat([entry.extra, Buffer.alloc(padding, 0)]);
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(LFH_SIGNATURE, 0);
    lfh.writeUInt16LE(entry.versionNeeded, 4);
    lfh.writeUInt16LE(entry.flags, 6);
    lfh.writeUInt16LE(entry.method, 8);
    lfh.writeUInt16LE(entry.modTime, 10);
    lfh.writeUInt16LE(entry.modDate, 12);
    lfh.writeUInt32LE(entry.crc32, 14);
    lfh.writeUInt32LE(entry.compressedSize, 18);
    lfh.writeUInt32LE(entry.uncompressedSize, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(newExtra.length, 28);
    chunks.push(lfh, nameBuf, newExtra, entry.data);
  }

  const cdStart = cursor;
  for (let i = 0; i < entries.length; i++) {
    const slot = slots[i];
    const entry = slot.entry;
    const nameBuf = Buffer.from(entry.name, 'latin1');
    const newExtra = Buffer.concat([entry.extra, Buffer.alloc(slot.padding, 0)]);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(CDH_SIGNATURE, 0);
    cd.writeUInt16LE(entry.versionMadeBy, 4);
    cd.writeUInt16LE(entry.versionNeeded, 6);
    cd.writeUInt16LE(entry.flags, 8);
    cd.writeUInt16LE(entry.method, 10);
    cd.writeUInt16LE(entry.modTime, 12);
    cd.writeUInt16LE(entry.modDate, 14);
    cd.writeUInt32LE(entry.crc32, 16);
    cd.writeUInt32LE(entry.compressedSize, 20);
    cd.writeUInt32LE(entry.uncompressedSize, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(newExtra.length, 30);
    cd.writeUInt16LE(entry.comment.length, 32);
    cd.writeUInt16LE(entry.diskNumberStart, 34);
    cd.writeUInt16LE(entry.internalAttrs, 36);
    cd.writeUInt32LE(entry.externalAttrs, 38);
    cd.writeUInt32LE(slot.dataOffset - slot.lfhSize, 42);
    chunks.push(cd, nameBuf, newExtra, entry.comment);
  }
  const cdEnd = chunks.reduce((sum, c) => sum + c.length, 0);
  const cdSize = cdEnd - cdStart;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIGNATURE, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(cdStart, 16);
  eocd.writeUInt16LE(0, 20);
  chunks.push(eocd);

  return Buffer.concat(chunks);
}

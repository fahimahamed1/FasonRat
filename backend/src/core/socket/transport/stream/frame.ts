export const FRAME_HEADER_LEN = 32;
export const FRAME_MAGIC = 0xf5a0;
export const FRAME_VERSION = 3;

export const FLAG_DATA = 0x01;
export const FLAG_END = 0x04;
export const FLAG_KEYFRAME = 0x08;
export const FLAG_CONFIG = 0x10;
export const FLAG_DISCONTINUITY = 0x20;

export interface ParsedFrame {
  streamId: number;
  seq: number;
  flags: number;
  ptsUs: number;
  generation: number;
  payload: Buffer;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

function crc32(buf: Buffer, offset = 0, length = buf.length - offset): number {
  let c = 0xffffffff;
  for (let i = offset; i < offset + length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function parseFrame(frame: Buffer): ParsedFrame | null {
  if (frame.length < FRAME_HEADER_LEN) return null;
  if (frame.readUInt16BE(0) !== FRAME_MAGIC) return null;
  if (frame.readUInt8(2) !== FRAME_VERSION) return null;

  const flags = frame.readUInt8(3);
  const streamId = frame.readUInt32BE(4);
  const seq = frame.readUInt32BE(8);
  const ptsUs = Number(frame.readBigUInt64BE(12));
  const generation = frame.readUInt32BE(20);
  const payloadLen = frame.readUInt32BE(24);

  if (frame.length < FRAME_HEADER_LEN + payloadLen) return null;

  const payload = frame.subarray(FRAME_HEADER_LEN, FRAME_HEADER_LEN + payloadLen);

  const storedCrc = frame.readUInt32BE(28);
  const payloadCrc = crc32(payload);
  if (payloadCrc !== storedCrc) {
    const combined = Buffer.concat([frame.subarray(0, FRAME_HEADER_LEN - 4), payload]);
    if (crc32(combined) !== storedCrc) return null;
  }

  return { streamId, seq, flags, ptsUs, generation, payload };
}

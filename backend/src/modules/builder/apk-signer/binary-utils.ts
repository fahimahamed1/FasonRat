export function concat(parts: readonly Uint8Array[]): Buffer {
  return Buffer.concat(parts);
}

export function uint32LE(value: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(value >>> 0, 0);
  return b;
}

export function uint64LE(value: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(value, 0);
  return b;
}

export function lenPrefixed(data: Uint8Array): Buffer {
  return concat([uint32LE(data.length), Buffer.from(data)]);
}

export function lenPrefixed64(data: Uint8Array): Buffer {
  return concat([uint64LE(BigInt(data.length)), Buffer.from(data)]);
}

export class BinaryWriter {
  private chunks: Buffer[] = [];

  push(buf: Uint8Array): void {
    this.chunks.push(Buffer.from(buf));
  }

  pushUint32(value: number): void {
    this.push(uint32LE(value));
  }

  pushUint64(value: bigint): void {
    this.push(uint64LE(value));
  }

  pushLenPrefixed(data: Uint8Array): void {
    this.push(lenPrefixed(data));
  }

  toBuffer(): Buffer {
    return Buffer.concat(this.chunks);
  }

  get length(): number {
    return this.chunks.reduce((sum, c) => sum + c.length, 0);
  }
}

export const APK_SIG_BLOCK_MAGIC = Buffer.from('APK Sig Block 42', 'latin1');
if (APK_SIG_BLOCK_MAGIC.length !== 16) {
  throw new Error('APK Signing Block magic must be 16 bytes');
}

export const APK_SIGNATURE_SCHEME_V2_ID = 0x7109871a;
export const APK_SIGNATURE_SCHEME_V3_ID = 0xf05368c0;
export const APK_SIGNATURE_SCHEME_V31_ID = 0x1b93ad61;

export const SIG_ALG_RSA_PSS_SHA256 = 0x0101;
export const SIG_ALG_RSA_PKCS1_SHA256 = 0x0103;

export const SIG_ALGORITHMS = [SIG_ALG_RSA_PSS_SHA256, SIG_ALG_RSA_PKCS1_SHA256] as const;

export const ALG_DIGEST_TYPE: Record<number, 'sha256'> = {
  [SIG_ALG_RSA_PSS_SHA256]: 'sha256',
  [SIG_ALG_RSA_PKCS1_SHA256]: 'sha256',
};

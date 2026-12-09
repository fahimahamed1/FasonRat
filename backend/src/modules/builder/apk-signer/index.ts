import { readFileSync, writeFileSync } from 'node:fs';
import AdmZip from 'adm-zip';
import { alignApk } from './zip-align.js';
import { signV1, validateAlias } from './v1-signer.js';
import {
  computeApkDigest,
  buildV2SignerBlock,
  wrapInSigningBlock,
  insertSigningBlock,
  type SigningBlockEntry,
} from './v2-signer.js';
import { buildV3SignerBlock } from './v3-signer.js';
import { buildV31SignerBlock } from './v31-signer.js';
import { loadBundledKeypair, type SigningKeypair } from './keystore.js';
import { buildLineage, type LineageEntry } from './lineage.js';
import {
  APK_SIG_BLOCK_MAGIC,
  APK_SIGNATURE_SCHEME_V2_ID,
  APK_SIGNATURE_SCHEME_V3_ID,
  APK_SIGNATURE_SCHEME_V31_ID,
} from './binary-utils.js';

export { validateAlias };

function findEocdInBuffer(buf: Buffer): number {
  const maxSearch = Math.min(buf.length, 0xffff + 22);
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - maxSearch); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) return i;
    }
  }
  return -1;
}

export interface SigningOptions {
  v1Enabled?: boolean;
  v2Enabled?: boolean;
  v3Enabled?: boolean;
  v31Enabled?: boolean;
  v1Alias?: string;
  keypair?: SigningKeypair;
  lineage?: LineageEntry[];
}

const DEFAULT_OPTIONS: Required<Omit<SigningOptions, 'keypair' | 'lineage'>> = {
  v1Enabled: true,
  v2Enabled: true,
  v3Enabled: true,
  v31Enabled: false,
  v1Alias: 'CERT',
};

export async function signApk(apkPath: string, keystoreDir: string, options: SigningOptions = {}): Promise<void> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  if (!opts.v1Enabled && !opts.v2Enabled && !opts.v3Enabled && !opts.v31Enabled) {
    throw new Error('apk-signer: at least one signing scheme must be enabled');
  }
  if (opts.v1Alias) validateAlias(opts.v1Alias);
  alignApk(apkPath);

  const keypair = opts.keypair ?? loadBundledKeypair(keystoreDir);

  if (opts.v1Enabled) {
    const zip = new AdmZip(apkPath);
    signV1(zip, keypair, opts.v1Alias);
    zip.writeZip(apkPath);
    alignApk(apkPath);
  }

  const apkBytes = readFileSync(apkPath);
  const eocdOffset = findEocdInBuffer(apkBytes);
  if (eocdOffset < 0) throw new Error('apk-signer: EOCD not found after alignment');
  const cdOffset = apkBytes.readUInt32LE(eocdOffset + 16);

  const blockEntries: SigningBlockEntry[] = [];

  let encodedLineage: Buffer | undefined;
  if (opts.lineage && opts.lineage.length > 0) {
    if (!opts.v3Enabled) {
      throw new Error('apk-signer: lineage requires v3 signing to be enabled');
    }
    const lastEntry = opts.lineage[opts.lineage.length - 1];
    if (lastEntry.keypair.privateKeyPem !== keypair.privateKeyPem) {
      throw new Error("apk-signer: lineage's last entry keypair must match the signing keypair");
    }
    encodedLineage = buildLineage(opts.lineage);
  }

  let apkDigest: Buffer | null = null;
  if (opts.v2Enabled || opts.v3Enabled || opts.v31Enabled) {
    apkDigest = computeApkDigest(apkBytes, cdOffset, eocdOffset);

    if (opts.v3Enabled) {
      blockEntries.push({
        id: APK_SIGNATURE_SCHEME_V3_ID,
        value: buildV3SignerBlock(apkDigest, keypair, encodedLineage),
      });
    }
    if (opts.v31Enabled) {
      blockEntries.push({
        id: APK_SIGNATURE_SCHEME_V31_ID,
        value: buildV31SignerBlock(apkDigest, keypair, encodedLineage),
      });
    }
    if (opts.v2Enabled) {
      blockEntries.push({
        id: APK_SIGNATURE_SCHEME_V2_ID,
        value: buildV2SignerBlock(apkDigest, keypair),
      });
    }
  }

  const signingBlock = wrapInSigningBlock(blockEntries);

  const signedApk = insertSigningBlock(apkBytes, signingBlock, cdOffset, eocdOffset);
  writeFileSync(apkPath, signedApk);
  verifySignedApk(apkPath, opts);
}

function verifySignedApk(apkPath: string, opts: Required<Omit<SigningOptions, 'keypair' | 'lineage'>>): void {
  const data = readFileSync(apkPath);
  const eocdOffset = findEocdInBuffer(data);
  if (eocdOffset < 0) throw new Error('apk-signer: verify failed, EOCD not found');
  const cdOffset = data.readUInt32LE(eocdOffset + 16);
  if (cdOffset >= eocdOffset)
    throw new Error(`apk-signer: verify failed, CD offset ${cdOffset} >= EOCD offset ${eocdOffset}`);
  if (cdOffset < 32) throw new Error(`apk-signer: verify failed, no room for signing block before CD at ${cdOffset}`);

  const blockSize = Number(data.readBigUInt64LE(cdOffset - 24));
  const magic = data.subarray(cdOffset - 16, cdOffset);
  if (!magic.equals(APK_SIG_BLOCK_MAGIC)) {
    throw new Error('apk-signer: verify failed, signing block magic missing');
  }
  const blockStart = cdOffset - blockSize - 8;
  if (blockStart < 0) throw new Error('apk-signer: verify failed, signing block start underflow');

  const v2Needed = opts.v2Enabled;
  const v3Needed = opts.v3Enabled || opts.v31Enabled;
  if (v2Needed || v3Needed) {
    const pairIds = new Set<number>();
    let cursor = blockStart + 8;
    const pairsEnd = cdOffset - 24;
    while (cursor + 8 <= pairsEnd) {
      const pairLen = Number(data.readBigUInt64LE(cursor));
      cursor += 8;
      if (cursor + 4 > pairsEnd) break;
      const id = data.readUInt32LE(cursor);
      pairIds.add(id);
      cursor += pairLen;
    }
    if (v2Needed && !pairIds.has(APK_SIGNATURE_SCHEME_V2_ID)) {
      throw new Error('apk-signer: verify failed, v2 scheme missing from signing block');
    }
    if (opts.v3Enabled && !pairIds.has(APK_SIGNATURE_SCHEME_V3_ID)) {
      throw new Error('apk-signer: verify failed, v3 scheme missing from signing block');
    }
    if (opts.v31Enabled && !pairIds.has(APK_SIGNATURE_SCHEME_V31_ID)) {
      throw new Error('apk-signer: verify failed, v3.1 scheme missing from signing block');
    }
  }

  if (opts.v1Enabled) {
    const zip = new AdmZip(apkPath);
    const manifest = zip.getEntry('META-INF/MANIFEST.MF');
    const sf = zip.getEntry(`META-INF/${opts.v1Alias}.SF`);
    const rsa = zip.getEntry(`META-INF/${opts.v1Alias}.RSA`);
    if (!manifest || !sf || !rsa) {
      throw new Error(`apk-signer: verify failed, v1 META-INF files missing (alias=${opts.v1Alias})`);
    }
  }
}

export type { SigningKeypair };

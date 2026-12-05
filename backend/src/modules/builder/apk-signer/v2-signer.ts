import { createHash, sign as cryptoSign, constants as cryptoConstants } from 'node:crypto';
import {
  BinaryWriter,
  concat,
  lenPrefixed,
  lenPrefixed64,
  uint32LE,
  uint64LE,
  APK_SIG_BLOCK_MAGIC,
  SIG_ALG_RSA_PSS_SHA256,
  SIG_ALG_RSA_PKCS1_SHA256,
  SIG_ALGORITHMS,
  ALG_DIGEST_TYPE,
} from './binary-utils.js';
import type { SigningKeypair } from './keystore.js';

const CHUNK_SIZE = 1024 * 1024;
const CHUNK_DIGEST_PREFIX_BYTE = 0xa5;
const TOP_DIGEST_PREFIX_BYTE = 0x5a;

export interface SigningBlockEntry {
  id: number;
  value: Buffer;
}

export function buildV2SignerBlock(digest: Buffer, keypair: SigningKeypair): Buffer {
  const signedData = buildV2SignedData(digest, keypair);
  const signatures = buildV2Signatures(signedData, keypair);
  const publicKey = keypair.publicKeyDer;

  const signer = new BinaryWriter();
  signer.pushLenPrefixed(signedData);
  signer.pushLenPrefixed(signatures);
  signer.pushLenPrefixed(publicKey);

  const signersSeq = lenPrefixed(signer.toBuffer());
  return lenPrefixed(signersSeq);
}

function buildV2SignedData(digest: Buffer, keypair: SigningKeypair): Buffer {
  const w = new BinaryWriter();
  const digests = new BinaryWriter();
  for (const algId of SIG_ALGORITHMS) {
    const entry = concat([uint32LE(algId), lenPrefixed(digest)]);
    digests.pushLenPrefixed(entry);
  }
  w.pushLenPrefixed(digests.toBuffer());
  const certs = new BinaryWriter();
  certs.pushLenPrefixed(keypair.certificateDer);
  w.pushLenPrefixed(certs.toBuffer());
  w.pushLenPrefixed(Buffer.alloc(0));
  return w.toBuffer();
}

export function buildV2Signatures(signedData: Buffer, keypair: SigningKeypair): Buffer {
  const w = new BinaryWriter();
  for (const algId of SIG_ALGORITHMS) {
    const sig = signWithAlgorithm(signedData, algId, keypair);
    const entry = concat([uint32LE(algId), lenPrefixed(sig)]);
    w.pushLenPrefixed(entry);
  }
  return w.toBuffer();
}

export function signWithAlgorithm(data: Buffer, algId: number, keypair: SigningKeypair): Buffer {
  const digest = ALG_DIGEST_TYPE[algId];
  if (algId === SIG_ALG_RSA_PSS_SHA256) {
    return cryptoSign(digest, data, {
      key: keypair.privateKey,
      padding: cryptoConstants.RSA_PKCS1_PSS_PADDING,
      saltLength: cryptoConstants.RSA_PSS_SALTLEN_DIGEST,
    });
  }
  if (algId === SIG_ALG_RSA_PKCS1_SHA256) {
    return cryptoSign(digest, data, {
      key: keypair.privateKey,
      padding: cryptoConstants.RSA_PKCS1_PADDING,
    });
  }
  throw new Error(`v2-signer: unsupported algorithm 0x${algId.toString(16)}`);
}

export function computeApkDigest(apkBytes: Buffer, cdOffset: number, eocdOffset: number): Buffer {
  const eocdModified = patchEocdCdOffset(apkBytes.subarray(eocdOffset), cdOffset);

  const chunks: { data: Buffer }[] = [
    { data: apkBytes.subarray(0, cdOffset) },
    { data: apkBytes.subarray(cdOffset, eocdOffset) },
    { data: eocdModified },
  ];

  const pieceDigests: Buffer[] = [];
  for (const chunk of chunks) {
    const data = chunk.data;
    let offset = 0;
    while (offset < data.length) {
      const pieceLen = Math.min(CHUNK_SIZE, data.length - offset);
      const h = createHash('sha256');
      h.update(Buffer.from([CHUNK_DIGEST_PREFIX_BYTE]));
      h.update(uint32LE(pieceLen));
      h.update(data.subarray(offset, offset + pieceLen));
      pieceDigests.push(h.digest());
      offset += pieceLen;
    }
  }

  if (pieceDigests.length === 0) {
    const h = createHash('sha256');
    h.update(Buffer.from([CHUNK_DIGEST_PREFIX_BYTE, 0, 0, 0, 0]));
    pieceDigests.push(h.digest());
  }

  const final = createHash('sha256');
  final.update(Buffer.from([TOP_DIGEST_PREFIX_BYTE]));
  final.update(uint32LE(pieceDigests.length));
  for (const d of pieceDigests) final.update(d);
  return final.digest();
}

function patchEocdCdOffset(eocd: Buffer, cdOffset: number): Buffer {
  if (eocd.length < 22) throw new Error('v2-signer: EOCD too short');
  const patched = Buffer.from(eocd);
  patched.writeUInt32LE(cdOffset >>> 0, 16);
  return patched;
}

export function wrapInSigningBlock(entries: SigningBlockEntry[]): Buffer {
  const pairsBuf = concat(
    entries.map((e) => {
      const pairValue = concat([uint32LE(e.id), e.value]);
      return lenPrefixed64(pairValue);
    }),
  );
  const blockSizeFieldValue = BigInt(pairsBuf.length + 24);
  return concat([uint64LE(blockSizeFieldValue), pairsBuf, uint64LE(blockSizeFieldValue), APK_SIG_BLOCK_MAGIC]);
}

export function insertSigningBlock(
  apkBytes: Buffer,
  signingBlock: Buffer,
  cdOffset: number,
  eocdOffset: number,
): Buffer {
  const beforeCd = apkBytes.subarray(0, cdOffset);
  const cdAndEocd = apkBytes.subarray(cdOffset);
  const newCdOffset = cdOffset + signingBlock.length;

  const newCdAndEocd = Buffer.from(cdAndEocd);
  const eocdOffsetInSlice = eocdOffset - cdOffset;
  newCdAndEocd.writeUInt32LE(newCdOffset >>> 0, eocdOffsetInSlice + 16);

  return concat([beforeCd, signingBlock, newCdAndEocd]);
}

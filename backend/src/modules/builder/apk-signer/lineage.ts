import { BinaryWriter, concat, lenPrefixed, uint32LE, SIG_ALG_RSA_PKCS1_SHA256 } from './binary-utils.js';
import { signWithAlgorithm } from './v2-signer.js';
import type { SigningKeypair } from './keystore.js';

export const PROOF_OF_ROTATION_ATTR_ID = 0x3b9ac214;

export const LINEAGE_VERSION = 1;

export const enum SignerCapabilityFlags {
  INSTALLED_DATA = 1,
  SHARED_USER_ID = 2,
  PERMISSION = 4,
  ALL = 0x7fffffff,
}

export interface LineageNode {
  certificateDer: Buffer;
  parentSignatureAlgorithmId: number;
  flags: number;
  signatureAlgorithmId: number;
  signature: Buffer;
}

export interface LineageEntry {
  keypair: SigningKeypair;
  flags?: number;
}

export function buildLineage(entries: LineageEntry[]): Buffer {
  if (entries.length === 0) {
    throw new Error('lineage: at least one entry is required');
  }
  if (entries.length === 1) {
    throw new Error(
      'lineage: at least two entries are required to form a chain ' +
        '(one cert with no rotation is a normal v3 signature)',
    );
  }

  const nodes: LineageNode[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const isRoot = i === 0;
    const parent = isRoot ? null : entries[i - 1].keypair;

    const signedData = concat([
      lenPrefixed(entry.keypair.certificateDer),
      uint32LE(isRoot ? 0 : SIG_ALG_RSA_PKCS1_SHA256),
    ]);

    let signature: Buffer;
    let signatureAlgorithmId: number;
    if (isRoot) {
      signature = Buffer.alloc(0);
      signatureAlgorithmId = 0;
    } else {
      signature = signWithAlgorithm(signedData, SIG_ALG_RSA_PKCS1_SHA256, parent!);
      signatureAlgorithmId = SIG_ALG_RSA_PKCS1_SHA256;
    }

    nodes.push({
      certificateDer: entry.keypair.certificateDer,
      parentSignatureAlgorithmId: isRoot ? 0 : SIG_ALG_RSA_PKCS1_SHA256,
      flags: entry.flags ?? SignerCapabilityFlags.ALL,
      signatureAlgorithmId,
      signature,
    });
  }

  const encodedNodes = nodes.map((node) => {
    const w = new BinaryWriter();
    w.pushLenPrefixed(concat([lenPrefixed(node.certificateDer), uint32LE(node.parentSignatureAlgorithmId)]));
    w.pushUint32(node.flags);
    w.pushUint32(node.signatureAlgorithmId);
    w.pushLenPrefixed(node.signature);
    return w.toBuffer();
  });

  const nodesSeq = concat(encodedNodes.map((n) => lenPrefixed(n)));
  const nodesSeqWrapped = lenPrefixed(nodesSeq);
  return concat([uint32LE(LINEAGE_VERSION), nodesSeqWrapped]);
}

export function wrapLineageAsAttribute(encodedLineage: Buffer): Buffer {
  const totalLen = 4 + encodedLineage.length;
  return concat([uint32LE(totalLen), uint32LE(PROOF_OF_ROTATION_ATTR_ID), encodedLineage]);
}

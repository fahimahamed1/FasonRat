import { BinaryWriter, lenPrefixed, uint32LE, SIG_ALGORITHMS } from './binary-utils.js';
import { buildV2Signatures } from './v2-signer.js';
import { wrapLineageAsAttribute } from './lineage.js';
import type { SigningKeypair } from './keystore.js';

export const V31_MIN_SDK = 33;
export const V31_MAX_SDK = 0x7fffffff;

export function buildV31SignerBlock(digest: Buffer, keypair: SigningKeypair, lineage?: Buffer): Buffer {
  const signedData = buildV31SignedData(digest, keypair, lineage);
  const signatures = buildV2Signatures(signedData, keypair);
  const publicKey = keypair.publicKeyDer;

  const signer = new BinaryWriter();
  signer.pushLenPrefixed(signedData);
  signer.pushUint32(V31_MIN_SDK);
  signer.pushUint32(V31_MAX_SDK);
  signer.pushLenPrefixed(signatures);
  signer.pushLenPrefixed(publicKey);

  const signersSeq = lenPrefixed(signer.toBuffer());
  return lenPrefixed(signersSeq);
}

function buildV31SignedData(digest: Buffer, keypair: SigningKeypair, lineage?: Buffer): Buffer {
  const w = new BinaryWriter();
  const digests = new BinaryWriter();
  for (const algId of SIG_ALGORITHMS) {
    const entry = Buffer.concat([uint32LE(algId), lenPrefixed(digest)]);
    digests.pushLenPrefixed(entry);
  }
  w.pushLenPrefixed(digests.toBuffer());

  const certs = new BinaryWriter();
  certs.pushLenPrefixed(keypair.certificateDer);
  w.pushLenPrefixed(certs.toBuffer());

  w.pushUint32(V31_MIN_SDK);
  w.pushUint32(V31_MAX_SDK);

  const attrs = new BinaryWriter();
  if (lineage && lineage.length > 0) {
    attrs.push(wrapLineageAsAttribute(lineage));
  }
  w.pushLenPrefixed(attrs.toBuffer());

  return w.toBuffer();
}

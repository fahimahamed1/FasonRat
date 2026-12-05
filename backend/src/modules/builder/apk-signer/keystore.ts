import { createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync, existsSync, chmodSync, statSync } from 'node:fs';
import path from 'node:path';
import forge from 'node-forge';
import { log } from '../../../shared/logger/index.js';

const PRIVATE_KEY_MODE = 0o600;

export interface SigningKeypair {
  privateKeyPem: string;
  privateKey: ReturnType<typeof createPrivateKey>;
  publicKey: ReturnType<typeof createPublicKey>;
  publicKeyDer: Buffer;
  certificateDer: Buffer;
  certificatePem: string;
  commonName: string;
}

export function loadBundledKeypair(keystoreDir: string): SigningKeypair {
  const privateKeyPath = path.join(keystoreDir, 'signing-private.pem');
  const certPath = path.join(keystoreDir, 'signing-cert.pem');

  if (!existsSync(privateKeyPath) || !existsSync(certPath)) {
    throw new Error(
      `Bundled keystore not found at ${keystoreDir}. ` +
        `Expected files: signing-private.pem and signing-cert.pem. ` +
        `Replace them manually with your own keypair.`,
    );
  }

  const stat = statSync(privateKeyPath);
  if ((stat.mode & 0o077) !== 0) {
    log.warn(`Builder: signing key ${privateKeyPath} has lax permissions (${stat.mode.toString(8)}); tightening`);
    try {
      chmodSync(privateKeyPath, PRIVATE_KEY_MODE);
    } catch {
      log.warn('Builder: could not chmod signing key');
    }
  }
  const privateKeyPem = readFileSync(privateKeyPath, 'utf-8');
  const certificatePem = readFileSync(certPath, 'utf-8');
  return rebuildKeypairFromPem(privateKeyPem, certificatePem);
}

function rebuildKeypairFromPem(privateKeyPem: string, certificatePem: string): SigningKeypair {
  const privateKey = createPrivateKey(privateKeyPem);
  const publicKey = createPublicKey(privateKey);
  const cert = forge.pki.certificateFromPem(certificatePem);
  const certificateDer = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), 'binary');
  const publicKeyDer = Buffer.from(publicKey.export({ format: 'der', type: 'spki' }));
  const commonName = (cert.subject.attributes.find((a) => a.name === 'commonName')?.value ?? 'Fason Builder') as string;
  return {
    privateKeyPem,
    privateKey,
    publicKey,
    publicKeyDer,
    certificateDer,
    certificatePem,
    commonName,
  };
}

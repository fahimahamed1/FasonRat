import { createHash } from 'node:crypto';
import forge from 'node-forge';
import AdmZip from 'adm-zip';
import { addStoredFile } from '../apk-patcher/arsc-patcher.js';
import type { SigningKeypair } from './keystore.js';

const MANIFEST_NAME = 'META-INF/MANIFEST.MF';
const DEFAULT_ALIAS = 'CERT';

export function validateAlias(alias: string): void {
  if (!alias || alias.length === 0) {
    throw new Error('v1-signer: alias must be non-empty');
  }
  if (!/^[A-Z0-9_-]+$/.test(alias)) {
    throw new Error(
      `v1-signer: alias "${alias}" contains invalid characters. ` + `Must be uppercase ASCII letters/digits/_- only.`,
    );
  }
  if (alias.length > 8) {
    throw new Error(`v1-signer: alias "${alias}" is too long (max 8 chars, got ${alias.length})`);
  }
}

export function signV1(zip: AdmZip, keypair: SigningKeypair, alias: string = DEFAULT_ALIAS): void {
  validateAlias(alias);
  const sfName = `META-INF/${alias}.SF`;
  const rsaName = `META-INF/${alias}.RSA`;

  const manifest = buildManifest(zip);
  addStoredFile(zip, MANIFEST_NAME, Buffer.from(manifest, 'utf-8'));

  const sf = buildSignatureFile(manifest);
  addStoredFile(zip, sfName, Buffer.from(sf, 'utf-8'));

  const rsa = buildPkcs7Signature(sf, keypair);
  addStoredFile(zip, rsaName, rsa);
}

function buildManifest(zip: AdmZip): string {
  const entries = zip
    .getEntries()
    .map((e) => e.entryName)
    .filter((name) => !/^META-INF\//.test(name))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const lines: string[] = ['Manifest-Version: 1.0', 'Created-By: Fason Builder 4.2 (Node.js pure-JS signer)', ''];

  for (const entryName of entries) {
    const zipEntry = zip.getEntry(entryName);
    if (!zipEntry) continue;
    const data = zipEntry.getData();
    const digest = createHash('sha256').update(data).digest('base64');
    lines.push(...foldLine(`Name: ${entryName}`));
    lines.push(...foldLine(`SHA-256-Digest: ${digest}`));
    lines.push('');
  }

  return lines.join('\n') + '\n';
}

function buildSignatureFile(manifest: string): string {
  const manifestBuf = Buffer.from(manifest, 'utf-8');
  const sections = splitManifestSections(manifestBuf);
  if (sections.length === 0) throw new Error('v1-signer: manifest has no sections');

  const wholeDigest = createHash('sha256').update(manifestBuf).digest('base64');

  const lines: string[] = [
    'Signature-Version: 1.0',
    `SHA-256-Digest-Manifest: ${wholeDigest}`,
    'Created-By: Fason Builder 4.2 (Node.js pure-JS signer)',
    '',
  ];

  const mainSectionDigest = createHash('sha256').update(sections[0]).digest('base64');
  lines.push(...foldLine('Name: META-INF/MANIFEST.MF'));
  lines.push(...foldLine(`SHA-256-Digest: ${mainSectionDigest}`));
  lines.push('');

  for (let i = 1; i < sections.length; i++) {
    const section = sections[i];
    const sectionText = section.toString('utf-8');
    const nameLineMatch = sectionText.match(/^Name:\s*(.*)$/m);
    if (!nameLineMatch) continue;
    const firstChunk = nameLineMatch[1];
    const sectionLines = sectionText.split('\n');
    const nameLineIdx = sectionLines.findIndex((l) => l.startsWith('Name:'));
    if (nameLineIdx < 0) continue;
    let entryName = firstChunk;
    for (let j = nameLineIdx + 1; j < sectionLines.length; j++) {
      const l = sectionLines[j];
      if (l.startsWith(' ') && l.length > 1 && !l.startsWith('  ')) {
        entryName += l.substring(1);
      } else {
        break;
      }
    }
    const digest = createHash('sha256').update(section).digest('base64');
    lines.push(...foldLine(`Name: ${entryName}`));
    lines.push(...foldLine(`SHA-256-Digest: ${digest}`));
    lines.push('');
  }

  return lines.join('\n');
}

function splitManifestSections(manifest: Buffer): Buffer[] {
  const text = manifest.toString('utf-8').replace(/\r\n/g, '\n');
  const parts = text.split(/\n\n+/);
  return parts
    .filter((p) => p.trim().length > 0)
    .map((p) => Buffer.from(`${p.replace(/\n+$/, '')}\n\n`, 'utf-8'));
}

function foldLine(line: string): string[] {
  if (line.length <= 72) return [line];
  const out: string[] = [];
  let chunk = line.substring(0, 72);
  out.push(chunk);
  let rest = line.substring(72);
  while (rest.length > 0) {
    chunk = rest.substring(0, 71);
    out.push(' ' + chunk);
    rest = rest.substring(71);
  }
  return out;
}

function buildPkcs7Signature(sfContent: string, keypair: SigningKeypair): Buffer {
  const forgeCert = forge.pki.certificateFromPem(keypair.certificatePem);
  const forgePrivateKey = forge.pki.privateKeyFromPem(keypair.privateKeyPem);

  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(Buffer.from(sfContent, 'utf-8'));
  p7.addCertificate(forgeCert);
  p7.addSigner({
    key: forgePrivateKey,
    certificate: forgeCert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() as unknown as string },
    ],
  });
  p7.sign();

  const der = Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
  if (!verifyPkcs7Structure(sfContent, keypair, der)) {
    throw new Error('v1-signer: PKCS#7 self-verification failed');
  }
  return der;
}

function verifyPkcs7Structure(sfContent: string, keypair: SigningKeypair, der: Buffer): boolean {
  try {
    const asn1 = forge.asn1.fromDer(der.toString('binary'));
    const msg = forge.pkcs7.messageFromAsn1(asn1) as unknown as {
      certificates?: forge.pki.Certificate[];
    };
    if (!msg.certificates || msg.certificates.length === 0) return false;
    const certDerMatch = Buffer.from(
      forge.asn1.toDer(forge.pki.certificateToAsn1(msg.certificates[0])).getBytes(),
      'binary',
    ).equals(keypair.certificateDer);
    return certDerMatch;
  } catch {
    return false;
  }
}

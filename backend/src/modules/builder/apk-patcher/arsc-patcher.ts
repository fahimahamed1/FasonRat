import AdmZip from 'adm-zip';
import { log } from '../../../shared/logger/index.js';

const APP_NAME_PLACEHOLDER = 'Fason000000000000000000000000000000000000000000000';
const STORED = 0;

export const APP_NAME_MAX_BYTES = Buffer.byteLength(APP_NAME_PLACEHOLDER, 'utf-8');

export function addStoredFile(zip: AdmZip, entryName: string, data: Buffer): void {
  if (zip.getEntry(entryName)) zip.deleteFile(entryName);
  zip.addFile(entryName, data);
  const entry = zip.getEntry(entryName);
  if (entry) entry.header.method = STORED;
}

export function patchAppNameInArsc(zip: AdmZip, newName: string): void {
  const arscEntry = zip.getEntry('resources.arsc');
  if (!arscEntry) throw new Error('resources.arsc not found');

  const placeholderBytes = Buffer.from(APP_NAME_PLACEHOLDER, 'utf-8');
  const arscData = arscEntry.getData();
  const placeholderIdx = arscData.indexOf(placeholderBytes);

  if (placeholderIdx === -1) {
    const nameBytes = Buffer.from(newName, 'utf-8');
    const fasonBytes = Buffer.from('Fason', 'utf-8');
    const fasonIdx = arscData.indexOf(fasonBytes);
    if (fasonIdx === -1) {
      throw new Error('App name placeholder not found in resources.arsc');
    }
    if (nameBytes.length > 5) {
      throw new Error(`App name "${newName}" requires the placeholder string in the base APK`);
    }
    const padded = Buffer.alloc(5, 0x00);
    nameBytes.copy(padded);
    const patched = Buffer.concat([arscData.subarray(0, fasonIdx), padded, arscData.subarray(fasonIdx + 5)]);
    if (fasonIdx >= 2) {
      patched.writeUInt8(nameBytes.length, fasonIdx - 1);

      patched.writeUInt8(Math.min(newName.length, 127), fasonIdx - 2);
    }
    addStoredFile(zip, 'resources.arsc', patched);
    log.info(`Builder: patched arsc (fallback) name="${newName}"`);
    return;
  }

  const newNameBuffer = Buffer.from(newName, 'utf-8');
  if (newNameBuffer.length > placeholderBytes.length) {
    throw new Error(`App name "${newName}" exceeds ${placeholderBytes.length} bytes`);
  }
  const padded = Buffer.alloc(placeholderBytes.length, 0x00);
  newNameBuffer.copy(padded);
  const patched = Buffer.concat([
    arscData.subarray(0, placeholderIdx),
    padded,
    arscData.subarray(placeholderIdx + placeholderBytes.length),
  ]);
  if (placeholderIdx >= 2) {
    patched.writeUInt8(Math.min(newNameBuffer.length, 127), placeholderIdx - 1);

    patched.writeUInt8(Math.min(newName.length, 127), placeholderIdx - 2);
  }
  addStoredFile(zip, 'resources.arsc', patched);
  log.info(`Builder: patched arsc name="${newName}"`);
}

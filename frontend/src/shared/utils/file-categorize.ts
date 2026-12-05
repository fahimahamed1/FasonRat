import { File, FileText, FileImage, FileVideo, FileAudio, FileArchive, FileCode } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const FILE_IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'];
export const FILE_VIDEO_EXTS = ['mp4', 'avi', 'mov', 'mkv', 'webm', '3gp'];
export const FILE_AUDIO_EXTS = ['mp3', 'wav', 'aac', 'm4a', 'ogg', 'flac'];
export const FILE_ARCHIVE_EXTS = ['zip', 'rar', '7z', 'tar', 'gz'];
export const FILE_CODE_EXTS = ['js', 'ts', 'jsx', 'tsx', 'py', 'java', 'c', 'cpp', 'go', 'rs', 'sh'];
export const FILE_DOC_EXTS = ['txt', 'md', 'json', 'xml', 'csv', 'pdf', 'doc', 'docx', 'xls', 'xlsx'];

export const FILE_ICON_COLORS: Record<string, string> = {
  image: 'text-success',
  video: 'text-live',
  audio: 'text-primary',
  archive: 'text-warning',
  code: 'text-primary',
  doc: 'text-muted-foreground',
  file: 'text-muted-foreground',
};

export function getExt(name: string): string {
  return (name.split('.').pop() || '').toLowerCase();
}

export function getFileIcon(name: string): LucideIcon {
  const ext = getExt(name);
  if (FILE_IMAGE_EXTS.includes(ext)) return FileImage;
  if (FILE_VIDEO_EXTS.includes(ext)) return FileVideo;
  if (FILE_AUDIO_EXTS.includes(ext)) return FileAudio;
  if (FILE_ARCHIVE_EXTS.includes(ext)) return FileArchive;
  if (FILE_CODE_EXTS.includes(ext)) return FileCode;
  if (FILE_DOC_EXTS.includes(ext)) return FileText;
  return File;
}

export function getFileCategory(name: string): string {
  const ext = getExt(name);
  if (FILE_IMAGE_EXTS.includes(ext)) return 'image';
  if (FILE_VIDEO_EXTS.includes(ext)) return 'video';
  if (FILE_AUDIO_EXTS.includes(ext)) return 'audio';
  if (FILE_ARCHIVE_EXTS.includes(ext)) return 'archive';
  if (FILE_CODE_EXTS.includes(ext)) return 'code';
  if (FILE_DOC_EXTS.includes(ext)) return 'doc';
  return 'file';
}

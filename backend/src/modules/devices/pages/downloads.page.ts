import { getClientFiles } from '../file-repository.js';
import { type PageHandler } from './_shared.js';

export const downloads: PageHandler = (id) => {
  const downloads = getClientFiles(id, 'download').filter((f) => !(f.originalName ?? '').endsWith('_icon.png'));
  const uploads = getClientFiles(id, 'upload');
  return { list: [...downloads, ...uploads] };
};

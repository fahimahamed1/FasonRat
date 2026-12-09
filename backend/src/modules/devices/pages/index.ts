import type { PageHandler } from './_shared.js';
import { info } from './info.page.js';
import { sms } from './sms.page.js';
import { calls } from './calls.page.js';
import { contacts } from './contacts.page.js';
import { wifi } from './wifi.page.js';
import { clipboard } from './clipboard.page.js';
import { notifications } from './notifications.page.js';
import { permissions } from './permissions.page.js';
import { apps } from './apps.page.js';
import { gps } from './gps.page.js';
import { files } from './files.page.js';
import { downloads } from './downloads.page.js';
import { camera } from './camera.page.js';
import { mic } from './mic.page.js';
import { keylogger } from './keylogger.page.js';
import { visibility } from './visibility.page.js';
import { hvnc } from './hvnc.page.js';
import { unlock } from './unlock.page.js';
import { ransome } from './ransome.page.js';

export const pageHandlers: Record<string, PageHandler> = {
  info,
  sms,
  calls,
  contacts,
  wifi,
  clipboard,
  notifications,
  permissions,
  apps,
  gps,
  files,
  downloads,
  camera,
  mic,
  keylogger,
  visibility,
  hvnc,
  unlock,
  ransome,
};

export { type PageHandler } from './_shared.js';

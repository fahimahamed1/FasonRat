import { z } from 'zod';

export const DEVICE_PAGES = [
  'info',
  'sms',
  'calls',
  'contacts',
  'gps',
  'camera',
  'mic',
  'files',
  'wifi',
  'clipboard',
  'notifications',
  'permissions',
  'apps',
  'visibility',
  'hvnc',
  'keylogger',
  'unlock',
  'ransome',
  'downloads',
] as const;

export const DEVICE_FILE_TYPES = ['photo', 'video', 'recording', 'download', 'upload'] as const;

export const COMMAND_TYPES = [
  'device',
  'permissions',
  'sms',
  'calls',
  'contacts',
  'apps',
  'visibility',
  'wifi',
  'clipboard',
  'location',
  'camera',
  'mic',
  'files',
  'notifications',
  'keylogger',
  'hvnc',
  'unlock',
  'ransome',
] as const;

export const assignDeviceSchema = z.object({
  ownerId: z.string().min(1),
});

export type UserRole = 'admin' | 'user';

export type Permission =
  | 'dashboard:view'
  | 'device:view'
  | 'device:sms'
  | 'device:calls'
  | 'device:contacts'
  | 'device:gps'
  | 'device:camera'
  | 'device:mic'
  | 'device:files'
  | 'device:wifi'
  | 'device:clipboard'
  | 'device:notifications'
  | 'device:permissions'
  | 'device:apps'
  | 'device:fason'
  | 'device:hvnc'
  | 'device:keylogger'
  | 'device:unlock'
  | 'device:ransome'
  | 'device:command'
  | 'device:delete'
  | 'builder:access'
  | 'logs:view'
  | 'logs:clear'
  | 'users:manage'
  | 'settings:view'
  | 'settings:edit'
  | 'stats:view'
  | 'files:download'
  | 'payments:manage'
  | 'telegram:use';

export const ALL_PERMISSIONS: Permission[] = [
  'dashboard:view',
  'device:view',
  'device:sms',
  'device:calls',
  'device:contacts',
  'device:gps',
  'device:camera',
  'device:mic',
  'device:files',
  'device:wifi',
  'device:clipboard',
  'device:notifications',
  'device:permissions',
  'device:apps',
  'device:fason',
  'device:hvnc',
  'device:keylogger',
  'device:unlock',
  'device:ransome',
  'device:command',
  'device:delete',
  'builder:access',
  'logs:view',
  'logs:clear',
  'users:manage',
  'settings:view',
  'settings:edit',
  'stats:view',
  'files:download',
  'payments:manage',
  'telegram:use',
];

export const DEFAULT_USER_PERMISSIONS: Permission[] = [
  'dashboard:view',
  'device:view',
  'device:sms',
  'device:calls',
  'device:contacts',
  'device:gps',
  'device:camera',
  'device:mic',
  'device:files',
  'device:wifi',
  'device:clipboard',
  'device:notifications',
  'device:permissions',
  'device:apps',
  'device:fason',
  'device:hvnc',
  'device:keylogger',
  'device:unlock',
  'device:ransome',
  'device:command',
  'device:delete',
  'builder:access',
  'files:download',
  'settings:view',
  'telegram:use',
];

export interface PermissionGroupItem {
  key: Permission;
  label: string;
  description: string;
}

export interface PermissionGroup {
  label: string;
  permissions: PermissionGroupItem[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    label: 'Device Features',
    permissions: [
      { key: 'dashboard:view', label: 'View Dashboard', description: 'Access the main dashboard' },
      { key: 'device:view', label: 'View Devices', description: 'View device list and basic info' },
      { key: 'device:sms', label: 'SMS', description: 'Access SMS messages' },
      { key: 'device:calls', label: 'Calls', description: 'Access call logs' },
      { key: 'device:contacts', label: 'Contacts', description: 'Access contacts list' },
      { key: 'device:gps', label: 'GPS Tracking', description: 'GPS location tracking' },
      { key: 'device:camera', label: 'Camera', description: 'Camera capture' },
      { key: 'device:mic', label: 'Microphone', description: 'Microphone recording' },
      { key: 'device:files', label: 'Files', description: 'File browser access' },
      { key: 'device:wifi', label: 'WiFi', description: 'WiFi network data' },
      { key: 'device:clipboard', label: 'Clipboard', description: 'Clipboard data' },
      { key: 'device:notifications', label: 'Notifications', description: 'Device notifications' },
      { key: 'device:permissions', label: 'App Permissions', description: 'View app permissions' },
      { key: 'device:apps', label: 'Installed Apps', description: 'View installed applications' },
      { key: 'device:fason', label: 'Fason Manager', description: 'Fason app management' },
      { key: 'device:hvnc', label: 'HVNC', description: 'Hidden VNC screen capture' },
      { key: 'device:keylogger', label: 'Keylogger', description: 'Keystroke capture' },
      { key: 'device:unlock', label: 'Unlock', description: 'Remote screen unlock' },
      {
        key: 'device:ransome',
        label: 'Ransome',
        description: 'Lock the device screen',
      },
      { key: 'device:command', label: 'Send Commands', description: 'Send commands to devices' },
      { key: 'device:delete', label: 'Delete Devices', description: 'Remove devices and their data' },
    ],
  },
  {
    label: 'System',
    permissions: [
      { key: 'builder:access', label: 'APK Builder', description: 'Build and download APK files' },
      { key: 'logs:view', label: 'View Logs', description: 'View system logs' },
      { key: 'logs:clear', label: 'Clear Logs', description: 'Delete all system logs' },
      { key: 'users:manage', label: 'Manage Users', description: 'Create, edit, delete users and permissions' },
      { key: 'settings:view', label: 'View Settings', description: 'View system configuration' },
      { key: 'settings:edit', label: 'Edit Settings', description: 'Modify system configuration' },
      { key: 'stats:view', label: 'View Statistics', description: 'Access system statistics' },
      {
        key: 'files:download',
        label: 'Download Files',
        description: 'Download photos, recordings, and files from devices',
      },
      {
        key: 'payments:manage',
        label: 'Manage Payments',
        description: 'Review, approve, or reject payments and manage subscription',
      },
      {
        key: 'telegram:use',
        label: 'Telegram Bot',
        description: 'Use the bot to manage your devices',
      },
    ],
  },
];

export function resolvePermissions(role: UserRole, permissionsJson: string): Permission[] {
  if (role === 'admin') return [...ALL_PERMISSIONS];
  try {
    const parsed = JSON.parse(permissionsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((p: string) => ALL_PERMISSIONS.includes(p as Permission)) as Permission[];
  } catch {
    return [];
  }
}

export const ENVELOPE_TYPES = [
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

export type EnvelopeType = (typeof ENVELOPE_TYPES)[number];

export const TYPE_PERMISSIONS: Partial<Record<EnvelopeType, Permission>> = {
  device: 'device:view',
  permissions: 'device:permissions',
  sms: 'device:sms',
  calls: 'device:calls',
  contacts: 'device:contacts',
  apps: 'device:apps',
  visibility: 'device:fason',
  wifi: 'device:wifi',
  clipboard: 'device:clipboard',
  location: 'device:gps',
  camera: 'device:camera',
  mic: 'device:mic',
  files: 'device:files',
  notifications: 'device:notifications',
  keylogger: 'device:keylogger',
  hvnc: 'device:hvnc',
  unlock: 'device:unlock',
  ransome: 'device:ransome',
};

export const PAGE_PERMISSIONS: Record<string, Permission> = {
  info: 'device:view',
  sms: 'device:sms',
  calls: 'device:calls',
  contacts: 'device:contacts',
  gps: 'device:gps',
  camera: 'device:camera',
  mic: 'device:mic',
  files: 'device:files',
  wifi: 'device:wifi',
  clipboard: 'device:clipboard',
  notifications: 'device:notifications',
  permissions: 'device:permissions',
  apps: 'device:apps',
  fason: 'device:fason',
  hvnc: 'device:hvnc',
  keylogger: 'device:keylogger',
  unlock: 'device:unlock',
  ransome: 'device:ransome',
  downloads: 'files:download',
};

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface SessionUser {
  userId: string;
  username: string;
  email: string;
  role: UserRole;
  permissions: Permission[];
  sessionId: string;
  sessionToken: string;
}

export interface DeviceTokenInfo {
  deviceId: string;
  ownerId: string | null;
}

export interface ServerConfig {
  port: number;
  debug: boolean;
  socket: {
    pingInterval: number;
    pingTimeout: number;
    maxHttpBufferSize: number;
    transports: ('websocket' | 'polling')[];
    cors: {
      origin: string | boolean;
      methods: string[];
    };
  };
  rateLimit: {
    windowMs: number;
    maxRequests: number;
  };
  build: {
    timeout: number;
    showServerUrl: boolean;
  };
  security: {
    sessionTimeout: number;
    loginAttempts: number;
    loginLockout: number;
    allowRegistration: boolean;
  };
  logger: {
    maxDbLogs: number;
    files: {
      maxSize: string;
      errorRetention: string;
    };
    console: {
      enabled: boolean;
    };
  };
  telegram: {
    enabled: boolean;
    botToken: string;
  };
}

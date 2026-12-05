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

export const PERMISSION_GROUPS = [
  {
    label: 'Device Features',
    icon: 'Smartphone' as const,
    permissions: [
      { key: 'dashboard:view' as Permission, label: 'View Dashboard', description: 'Access the main dashboard' },
      { key: 'device:view' as Permission, label: 'View Devices', description: 'View device list and basic info' },
      { key: 'device:sms' as Permission, label: 'SMS', description: 'Access SMS messages' },
      { key: 'device:calls' as Permission, label: 'Calls', description: 'Access call logs' },
      { key: 'device:contacts' as Permission, label: 'Contacts', description: 'Access contacts list' },
      { key: 'device:gps' as Permission, label: 'GPS Tracking', description: 'GPS location tracking' },
      { key: 'device:camera' as Permission, label: 'Camera', description: 'Camera capture' },
      { key: 'device:mic' as Permission, label: 'Microphone', description: 'Microphone recording' },
      { key: 'device:files' as Permission, label: 'Files', description: 'File browser access' },
      { key: 'device:wifi' as Permission, label: 'WiFi', description: 'WiFi network data' },
      { key: 'device:clipboard' as Permission, label: 'Clipboard', description: 'Clipboard data' },
      { key: 'device:notifications' as Permission, label: 'Notifications', description: 'Device notifications' },
      { key: 'device:permissions' as Permission, label: 'App Permissions', description: 'View app permissions' },
      { key: 'device:apps' as Permission, label: 'Installed Apps', description: 'View installed applications' },
      { key: 'device:fason' as Permission, label: 'Fason Manager', description: 'Fason app management' },
      { key: 'device:hvnc' as Permission, label: 'HVNC', description: 'Hidden VNC screen capture' },
      { key: 'device:keylogger' as Permission, label: 'Keylogger', description: 'Keystroke capture' },
      { key: 'device:unlock' as Permission, label: 'Unlock', description: 'Remote screen unlock' },
      {
        key: 'device:ransome' as Permission,
        label: 'Ransome',
        description: 'Lock the device screen',
      },
      { key: 'device:command' as Permission, label: 'Send Commands', description: 'Send commands to devices' },
      { key: 'device:delete' as Permission, label: 'Delete Devices', description: 'Remove devices and their data' },
    ],
  },
  {
    label: 'System',
    icon: 'Settings' as const,
    permissions: [
      { key: 'builder:access' as Permission, label: 'APK Builder', description: 'Build and download APK files' },
      { key: 'logs:view' as Permission, label: 'View Logs', description: 'View system logs' },
      { key: 'logs:clear' as Permission, label: 'Clear Logs', description: 'Delete all system logs' },
      {
        key: 'users:manage' as Permission,
        label: 'Manage Users',
        description: 'Create, edit, delete users and permissions',
      },
      { key: 'settings:view' as Permission, label: 'View Settings', description: 'View system configuration' },
      { key: 'settings:edit' as Permission, label: 'Edit Settings', description: 'Modify system configuration' },
      { key: 'stats:view' as Permission, label: 'View Statistics', description: 'Access system statistics' },
      {
        key: 'files:download' as Permission,
        label: 'Download Files',
        description: 'Download photos, recordings, and files from devices',
      },
      {
        key: 'payments:manage' as Permission,
        label: 'Manage Payments',
        description: 'Review, approve, or reject payments and manage subscription',
      },
      {
        key: 'telegram:use' as Permission,
        label: 'Telegram Bot',
        description: 'Use the bot to manage your devices',
      },
    ],
  },
];

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  permissions: Permission[];
  subscriptionEnabled: boolean;
}

import { PROJECT_CONFIG } from '@/config/version';

export function routePageName(pathname: string): string {
  if (pathname === '/') return 'Dashboard';
  if (pathname === '/devices') return 'Devices';
  if (pathname === '/users') return 'Users';
  if (pathname === '/builder') return 'Builder';
  if (pathname === '/settings') return 'Settings';
  if (pathname === '/logs') return 'Logs';
  if (pathname === '/developer') return 'Developer Info';
  if (pathname === '/plan') return 'Plan';
  if (pathname === '/payments') return 'Payments';
  if (pathname === '/login') return 'Login';
  if (pathname === '/register') return 'Register';
  if (pathname === '/setup') return 'Setup';
  if (pathname === '/home') return 'Home';

  if (pathname.startsWith('/device/')) {
    const parts = pathname.split('/').filter(Boolean);

    if (parts.length >= 3) {
      const tab = parts[2];
      const tabLabel = DEVICE_TAB_LABELS[tab] ?? capitalize(tab);
      return `Device · ${tabLabel}`;
    }

    if (parts.length === 2) return 'Device';
  }

  return 'Page';
}

export function routeDocumentTitle(pathname: string): string {
  return `${routePageName(pathname)} · ${PROJECT_CONFIG.name}`;
}

const DEVICE_TAB_LABELS: Record<string, string> = {
  info: 'Info',
  sms: 'SMS',
  calls: 'Calls',
  contacts: 'Contacts',
  gps: 'GPS',
  camera: 'Camera',
  mic: 'Microphone',
  files: 'Files',
  wifi: 'WiFi',
  clipboard: 'Clipboard',
  notifications: 'Notifications',
  permissions: 'Permissions',
  apps: 'Apps',
  visibility: 'Visibility',
  hvnc: 'HVNC',
  keylogger: 'Keylogger',
  unlock: 'Unlock',
  ransome: 'Ransome',
  downloads: 'Downloads',
};

function capitalize(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

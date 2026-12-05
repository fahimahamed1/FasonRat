import { getState } from '../devices/client-repository.js';
import { runDeviceCommand, commandOutcomeMessage } from './command-wait.js';
import { esc, na, fmtBytes } from './bot-views.js';
import { setList, getList, setMode, getChatState } from './bot-state.js';
import { hasPerm, permDenied } from './handlers-data.js';
import { requireDevice } from './handlers-devices.js';
import type { BotContext, Screen } from './bot-context.js';
import type { InlineKeyboard } from './telegram-api.js';

type Item = Record<string, unknown>;

function shortText(value: unknown, max = 40): string {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

const APPS_PAGE_SIZE = 8;

export function appsScreen(ctx: BotContext, deviceId: string, page: number, system = false): Screen {
  if (!hasPerm(ctx.session.sessionUser, 'apps')) return permDenied('apps');
  const key = `apps:${deviceId}:${system ? 1 : 0}`;
  const list = getList(ctx.state, key);
  if (list.length === 0) {
    return {
      text: '<b>📦 Apps</b>\n\nNo apps loaded yet. Tap Refresh.',
      keyboard: appsActionsKeyboard(deviceId, system),
    };
  }
  const pages = Math.max(1, Math.ceil(list.length / APPS_PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const slice = list.slice(safePage * APPS_PAGE_SIZE, safePage * APPS_PAGE_SIZE + APPS_PAGE_SIZE);
  setList(ctx.state, `applist:${deviceId}:${system ? 1 : 0}`, slice);
  const rows = slice.map((raw, i) => {
    const app = raw as Item;
    return [{ text: `📦 ${shortText(app.name || app.label || app.packageName, 30)}`, callback_data: `ap:${deviceId}:${i}` }];
  });
  const nav: { text: string; callback_data: string }[][] = [];
  if (pages > 1) {
    const p: { text: string; callback_data: string }[] = [];
    if (safePage > 0) p.push({ text: '◀️ Prev', callback_data: `app:${deviceId}:${safePage - 1}:${system ? 1 : 0}` });
    if (safePage < pages - 1) p.push({ text: 'Next ▶️', callback_data: `app:${deviceId}:${safePage + 1}:${system ? 1 : 0}` });
    nav.push(p);
  }
  return {
    text: `<b>📦 Apps</b> (${list.length} ${system ? 'system' : 'user'}, page ${safePage + 1}/${pages})`,
    keyboard: { inline_keyboard: [...rows, ...nav, appsActionButtons(deviceId, system)] },
  };
}

function appsActionButtons(deviceId: string, system: boolean): { text: string; callback_data: string }[] {
  return [
    { text: system ? '👤 User apps' : '⚙️ System apps', callback_data: `app:${deviceId}:0:${system ? 0 : 1}` },
    { text: '🔄 Refresh', callback_data: `appref:${deviceId}:${system ? 1 : 0}` },
  ];
}

function appsActionsKeyboard(deviceId: string, system: boolean): InlineKeyboard {
  return { inline_keyboard: [appsActionButtons(deviceId, system), [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }]] };
}

export async function appsRefresh(ctx: BotContext, deviceId: string, system: boolean): Promise<Screen> {
  if (!hasPerm(ctx.session.sessionUser, 'apps')) return permDenied('apps');
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'apps', 'list', { system }, 25_000);
  if (!outcome.ok || !outcome.data) {
    return { text: commandOutcomeMessage(outcome, 'App list', 'Device offline. Listing queued.', 'Loading apps…') };
  }
  const apps = Array.isArray(outcome.data.apps) ? (outcome.data.apps as Item[]) : Array.isArray(outcome.data.list) ? (outcome.data.list as Item[]) : [];
  const key = `apps:${deviceId}:${system ? 1 : 0}`;
  setList(ctx.state, key, apps);
  return appsScreen(ctx, deviceId, 0, system);
}

export function appDetailScreen(ctx: BotContext, deviceId: string, system: boolean, index: number): Screen {
  const key = `applist:${deviceId}:${system ? 1 : 0}`;
  const list = getList(ctx.state, key);
  const app = list[index] as Item | undefined;
  if (!app) return { text: '⚠️ App no longer available. Refresh the list.' };
  setList(ctx.state, `appone:${deviceId}`, [app]);
  return {
    text: [
      '<b>📦 App</b>',
      '',
      `Name: <b>${esc(na(app.name || app.label))}</b>`,
      `Package: <code>${esc(na(app.packageName))}</code>`,
      `Version: ${na(app.versionName ?? app.version)}`,
      `Size: ${fmtBytes(app.size as number)}`,
      `System: ${app.system === true || app.isSystem === true ? 'Yes' : 'No'}`,
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [
          { text: '▶️ Open', callback_data: `apopen:${deviceId}:0` },
          { text: 'ℹ️ Details', callback_data: `apdetails:${deviceId}:0` },
        ],
        [
          { text: '⏹️ Force stop', callback_data: `apstop:${deviceId}:0` },
          { text: '🧹 Clear cache', callback_data: `apcache:${deviceId}:0` },
        ],
        [
          { text: '🗃️ Clear data', callback_data: `apdata:${deviceId}:0` },
          { text: '🔐 Permissions', callback_data: `apperm:${deviceId}:0` },
        ],
        [{ text: '🗑️ Uninstall', callback_data: `apunin:${deviceId}:0` }],
        [{ text: '⬅️ Apps', callback_data: `app:${deviceId}:0:${system ? 1 : 0}` }],
      ],
    },
  };
}

async function appAction(ctx: BotContext, deviceId: string, action: string, app: Item, inFlight: string, done: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'apps', action, { packageName: app.packageName }, 15_000);
  return { text: commandOutcomeMessage(outcome, inFlight, 'Device offline. Command queued.', done) };
}

export function appByIndex(ctx: BotContext, deviceId: string, index: number): Item | undefined {
  return getList(ctx.state, `appone:${deviceId}`)[index] as Item | undefined;
}

export async function appOpen(ctx: BotContext, deviceId: string, app: Item): Promise<Screen> {
  const label = esc(na(app.name || app.label));
  return appAction(ctx, deviceId, 'open', app, `Opening ${label}`, `Opened ${label}`);
}

export async function appDetails(ctx: BotContext, deviceId: string, app: Item): Promise<Screen> {
  return appAction(ctx, deviceId, 'details', app, 'Requesting details', 'Details requested');
}

export async function appForceStop(ctx: BotContext, deviceId: string, app: Item): Promise<Screen> {
  return appAction(ctx, deviceId, 'force_stop', app, `Force stopping`, 'Force stopped');
}

export async function appClearCache(ctx: BotContext, deviceId: string, app: Item): Promise<Screen> {
  return appAction(ctx, deviceId, 'clear_cache', app, 'Clearing cache', 'Cache cleared');
}

export async function appClearData(ctx: BotContext, deviceId: string, app: Item): Promise<Screen> {
  return appAction(ctx, deviceId, 'clear_data', app, 'Clearing data', 'Data cleared');
}

export async function appPermissions(ctx: BotContext, deviceId: string, app: Item): Promise<Screen> {
  return appAction(ctx, deviceId, 'permissions', app, 'Requesting app permissions', 'Permissions requested');
}

export async function appUninstallConfirm(ctx: BotContext, deviceId: string, index: number): Promise<Screen> {
  const app = appByIndex(ctx, deviceId, index);
  if (!app) return { text: '⚠️ App no longer available.' };
  return {
    text: `🗑️ Uninstall <b>${esc(na(app.name || app.label))}</b> (<code>${esc(na(app.packageName))}</code>) from the device?`,
    keyboard: {
      inline_keyboard: [
        [{ text: '🗑️ Yes, uninstall', callback_data: `apuningo:${deviceId}:${index}` }],
        [{ text: '❌ Cancel', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export async function appUninstallGo(ctx: BotContext, deviceId: string, app: Item): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'apps', 'uninstall', { packageName: app.packageName }, 25_000);
  return { text: commandOutcomeMessage(outcome, 'Uninstall', 'Device offline. Uninstall queued.', 'Uninstalled') };
}

export async function wifiScreen(ctx: BotContext, deviceId: string): Promise<Screen> {
  if (!hasPerm(ctx.session.sessionUser, 'wifi')) return permDenied('wifi');
  await requireDevice(ctx, deviceId);
  const stateOutcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'wifi', 'state', {}, 12_000);
  const scanOutcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'wifi', 'scan', { force: false }, 20_000);
  const state = (stateOutcome.data ?? {}) as Item;
  const enabled = state.enabled !== false && stateOutcome.status !== 'queued';
  const connected = state.connected === true;
  const currentSsid = String(state.ssid ?? '');
  const networks: Item[] =
    scanOutcome.ok && scanOutcome.data && Array.isArray((scanOutcome.data as Item).networks)
      ? ((scanOutcome.data as Item).networks as Item[])
      : ((getState<unknown[]>(deviceId, 'wifi') ?? []) as Item[]);
  setList(ctx.state, `wifi:${deviceId}`, networks);
  const rows = networks.slice(0, 8).map((raw, i) => [
    { text: `📶 ${shortText(raw.ssid ?? raw.SSID ?? raw.name ?? 'hidden', 26)}`, callback_data: `wf:${deviceId}:${i}` },
  ]);
  const stateLine =
    stateOutcome.status === 'responded'
      ? `${enabled ? '🟢 Enabled' : '🔴 Disabled'}${connected && currentSsid ? `, connected to ${esc(currentSsid)}` : ''}`
      : stateOutcome.status === 'queued'
        ? 'Device offline, showing last known state'
        : 'State unknown, device offline';
  return {
    text: [
      '<b>📶 WiFi</b>',
      '',
      `State: ${stateLine}`,
      networks.length > 0 ? `\nNetworks in range: ${networks.length}` : '',
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [
          { text: '🔄 Scan', callback_data: `wfscan:${deviceId}` },
          { text: '📊 State', callback_data: `wfstate:${deviceId}` },
        ],
        [
          { text: enabled ? '🔴 Disable WiFi' : '🟢 Enable WiFi', callback_data: `wftoggle:${deviceId}:${enabled ? 0 : 1}` },
          { text: '🔌 Disconnect', callback_data: `wfdisconn:${deviceId}` },
        ],
        ...rows,
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export async function wifiScan(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'wifi', 'scan', { force: true }, 20_000);
  if (!outcome.ok || !outcome.data) {
    return { text: commandOutcomeMessage(outcome, 'WiFi scan', 'Device offline. Scan queued.', 'Scanning…') };
  }
  const networks = Array.isArray(outcome.data.networks) ? (outcome.data.networks as Item[]) : Array.isArray(outcome.data.results) ? (outcome.data.results as Item[]) : [];
  setList(ctx.state, `wifi:${deviceId}`, networks);
  const rows = networks.slice(0, 10).map((raw, i) => [
    { text: `📶 ${shortText(raw.ssid ?? raw.SSID ?? raw.name ?? 'hidden', 26)}`, callback_data: `wf:${deviceId}:${i}` },
  ]);
  return {
    text: `<b>📶 WiFi scan</b> (${networks.length} networks)`,
    keyboard: {
      inline_keyboard: [
        ...rows,
        [
          { text: '🟢 Enable WiFi', callback_data: `wftoggle:${deviceId}:1` },
          { text: '🔌 Disconnect', callback_data: `wfdisconn:${deviceId}` },
        ],
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export function wifiConnectPrompt(ctx: BotContext, deviceId: string, ssid: string): Screen {
  setMode(ctx.chatId, 'wifi_pass', { deviceId, ssid });
  return {
    text: `🔌 Connect to <b>${esc(ssid)}</b>\n\nSend the WiFi password.`,
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `wifi:${deviceId}` }]] },
  };
}

export async function wifiConnectSubmit(ctx: BotContext, deviceId: string, ssid: string, password: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'wifi', 'connect', { ssid, password }, 20_000);
  return { text: commandOutcomeMessage(outcome, `Connecting to ${esc(ssid)}`, 'Device offline. Connect queued.', `Connect request sent for ${esc(ssid)}`) };
}

export async function wifiDisconnect(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'wifi', 'disconnect', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'WiFi disconnect', 'Device offline. Command queued.', 'WiFi disconnected') };
}

export async function wifiSetEnabled(ctx: BotContext, deviceId: string, enabled: boolean): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'wifi', 'setEnabled', { enabled }, 12_000);
  return { text: commandOutcomeMessage(outcome, `WiFi ${enabled ? 'enable' : 'disable'}`, 'Device offline. Command queued.', `WiFi ${enabled ? 'enabled' : 'disabled'}`) };
}

export function wifiNetworkDetail(ctx: BotContext, deviceId: string, index: number): Screen {
  const networks = getList(ctx.state, `wifi:${deviceId}`);
  const network = networks[index] as Item | undefined;
  if (!network) return { text: '⚠️ Network no longer available.' };
  const ssid = String(network.ssid ?? network.SSID ?? network.name ?? '');
  return {
    text: [
      '<b>📶 Network</b>',
      '',
      `SSID: <b>${esc(ssid)}</b>`,
      `BSSID: ${na(network.bssid ?? network.BSSID)}`,
      `Signal: ${na(network.level ?? network.signal ?? network.rssi)}`,
      `Security: ${na(network.security ?? network.capabilities)}`,
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [{ text: '🔌 Connect', callback_data: `wfconn:${deviceId}:${index}` }],
        [{ text: '⬅️ WiFi', callback_data: `wifi:${deviceId}` }],
      ],
    },
  };
}

export function permissionsScreen(ctx: BotContext, deviceId: string): Screen {
  if (!hasPerm(ctx.session.sessionUser, 'permissions')) return permDenied('permissions');
  const list = getState<unknown[]>(deviceId, 'permissions') ?? [];
  const specials = getState<Record<string, unknown>>(deviceId, 'permissions_special') ?? {};
  const granted = list.filter((p) => (p as Item).granted === true).length;
  const specialLines: string[] = [];
  const specialMap: Record<string, string> = {
    allGranted: 'All granted',
    storageManager: 'Storage manager',
    batteryExemption: 'Battery exemption',
    notificationAccess: 'Notification access',
    accessibility: 'Accessibility',
    overlayPermission: 'Overlay',
    deviceAdmin: 'Device admin',
  };
  for (const [key, label] of Object.entries(specialMap)) {
    if (specials[key] === true) specialLines.push(`✅ ${label}`);
  }
  const permList = list.slice(0, 14).map((p) => {
    const item = p as Item;
    const name = String(item.name ?? item.permission ?? '');
    const ok = item.granted === true;
    return `${ok ? '✅' : '❌'} ${esc(name)}`;
  });
  return {
    text: [
      '<b>🔐 Permissions</b>',
      '',
      `Granted: ${granted}/${list.length}`,
      specialLines.length > 0 ? `\n${specialLines.join('\n')}` : '',
      '',
      permList.length > 0 ? permList.join('\n') : 'No permission data yet. Tap Report.',
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [
          { text: '📊 Report', callback_data: `perrep:${deviceId}` },
          { text: '🔍 Check one', callback_data: `percheck:${deviceId}` },
        ],
        [{ text: '✋ Open app settings', callback_data: `perreq:${deviceId}:all` }],
        [
          { text: '🗄️ Storage', callback_data: `perreq:${deviceId}:storage` },
          { text: '🔋 Battery', callback_data: `perreq:${deviceId}:battery` },
          { text: '🔔 Notif', callback_data: `perreq:${deviceId}:notif` },
        ],
        [
          { text: '♿ A11y', callback_data: `perreq:${deviceId}:a11y` },
          { text: '🪟 Overlay', callback_data: `perreq:${deviceId}:overlay` },
          { text: '👑 Admin', callback_data: `perreq:${deviceId}:device_admin` },
        ],
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export async function permissionsReport(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'permissions', 'report', {}, 20_000);
  if (outcome.ok) return permissionsScreen(ctx, deviceId);
  return { text: commandOutcomeMessage(outcome, 'Permission report', 'Device offline. Report queued.', 'Report requested') };
}

export function permissionCheckPrompt(ctx: BotContext, deviceId: string): Screen {
  setMode(ctx.chatId, 'perm_check', { deviceId });
  return {
    text: '🔍 Check permission\n\nSend the name, for example CAMERA.',
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `perm:${deviceId}` }]] },
  };
}

export async function permissionCheckSubmit(ctx: BotContext, deviceId: string, permission: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'permissions', 'check', { permission }, 15_000);
  return { text: commandOutcomeMessage(outcome, `Check ${esc(permission)}`, 'Device offline. Check queued.', `${esc(permission)} status requested`) };
}

const SPECIAL_REQUEST_LABELS: Record<string, string> = {
  storage: 'Storage manager',
  battery: 'Battery exemption',
  notif: 'Notification access',
  a11y: 'Accessibility',
  overlay: 'Overlay',
  device_admin: 'Device admin',
};

export async function permissionRequest(ctx: BotContext, deviceId: string, kind: string): Promise<Screen> {
  const action = kind === 'all' || !kind ? 'request' : `request_${kind}`;
  const label = kind === 'all' || !kind ? 'App settings' : (SPECIAL_REQUEST_LABELS[kind] ?? kind);
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'permissions', action, {}, 15_000);
  return { text: commandOutcomeMessage(outcome, `${label} request`, 'Device offline. Request queued.', `${label} screen requested on device`) };
}

export async function hvncScreen(ctx: BotContext, deviceId: string): Promise<Screen> {
  if (!hasPerm(ctx.session.sessionUser, 'hvnc')) return permDenied('hvnc');
  await requireDevice(ctx, deviceId);
  return {
    text: [
      '<b>🖥️ HVNC</b>',
      '',
      'HVNC is a live screen viewer. Viewing is a web-panel feature, so sessions cannot be started from the bot.',
      '',
      'If a session is already running, you can stop it or check its state here.',
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [
          { text: '⏹️ Stop session', callback_data: `hvncstop:${deviceId}` },
          { text: '📊 Status', callback_data: `hvncstat:${deviceId}` },
        ],
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export async function hvncStop(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'hvnc', 'stop', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'HVNC stop', 'Device offline. Stop queued.', 'HVNC stopped') };
}

export async function hvncStatus(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'hvnc', 'status', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'HVNC status', 'Device offline. Status queued.', 'Status requested') };
}

export async function unlockScreen(ctx: BotContext, deviceId: string): Promise<Screen> {
  if (!hasPerm(ctx.session.sessionUser, 'unlock')) return permDenied('unlock');
  await requireDevice(ctx, deviceId);
  const pin = String(Math.floor(100000 + Math.random() * 900000));
  ctx.state.data.unlockPin = pin;
  return {
    text: [
      '<b>🔓 Unlock</b>',
      '',
      `Your unlock PIN: <code>${pin}</code>`,
      '',
      'Start the attempt, then type the PIN on the device.',
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [{ text: '🔓 Start unlock', callback_data: `unlockstart:${deviceId}` }],
        [
          { text: '🔒 Lock', callback_data: `unlocklock:${deviceId}` },
          { text: '❌ Cancel', callback_data: `unlockcancel:${deviceId}` },
        ],
        [{ text: '📊 Status', callback_data: `unlockstat:${deviceId}` }],
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export async function unlockStart(ctx: BotContext, deviceId: string): Promise<Screen> {
  const pin = String(ctx.state.data.unlockPin ?? Math.floor(100000 + Math.random() * 900000));
  ctx.state.data.unlockPin = pin;
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'unlock', 'start', { pin }, 20_000);
  return { text: commandOutcomeMessage(outcome, `Unlock (PIN ${pin})`, 'Device offline. Unlock queued.', `Unlock started. PIN: ${pin}`) };
}

export async function unlockLock(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'unlock', 'lock', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'Device lock', 'Device offline. Lock queued.', 'Device locked') };
}

export async function unlockCancel(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'unlock', 'cancel', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'Unlock cancel', 'Device offline. Cancel queued.', 'Unlock cancelled') };
}

export async function unlockStatus(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'unlock', 'status', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'Unlock status', 'Device offline. Status queued.', 'Status requested') };
}

export async function ransomeScreen(ctx: BotContext, deviceId: string): Promise<Screen> {
  const user = ctx.session.sessionUser;
  if (!hasPerm(user, 'ransome')) return permDenied('ransome');
  await requireDevice(ctx, deviceId);
  const isAdmin = user.role === 'admin';
  const rows: { text: string; callback_data: string }[][] = [
    [
      { text: '🔒 Lock', callback_data: `rlock:${deviceId}` },
      { text: '🔓 Unlock', callback_data: `runlock:${deviceId}` },
    ],
    [
      { text: '📝 Set note', callback_data: `rnote:${deviceId}` },
      { text: '🔄 Refresh overlay', callback_data: `rrefresh:${deviceId}` },
    ],
  ];
  if (isAdmin) {
    rows.push([{ text: '🧹 Force clear overlay', callback_data: `rforceclear:${deviceId}` }]);
    rows.push([{ text: '💣 Wipe device', callback_data: `rwipe:${deviceId}` }]);
  }
  rows.push([{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }]);
  return {
    text: [
      '<b>🔒 Ransome</b>',
      '',
      'Lock, unlock and manage the overlay.',
    ].join('\n'),
    keyboard: { inline_keyboard: rows },
  };
}

export function ransomeLockPrompt(ctx: BotContext, deviceId: string): Screen {
  setMode(ctx.chatId, 'ransome_lock_pass', { deviceId });
  return {
    text: '🔒 Lock device\n\nSend the lock password.',
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `ransome:${deviceId}` }]] },
  };
}

export async function ransomeLockSubmit(ctx: BotContext, deviceId: string, password: string): Promise<Screen> {
  const note = String(getChatState(ctx.chatId).data.ransomeNote ?? '');
  const outcome = await runDeviceCommand(
    ctx.session.sessionUser,
    deviceId,
    'ransome',
    'lock',
    { password, keyConfirm: password, ...(note ? { note } : {}) },
    20_000,
  );
  return { text: commandOutcomeMessage(outcome, 'Device lock', 'Device offline. Lock queued.', 'Device locked') };
}

export function ransomeUnlockPrompt(ctx: BotContext, deviceId: string): Screen {
  setMode(ctx.chatId, 'ransome_unlock_pass', { deviceId });
  return {
    text: '🔓 Unlock device\n\nSend the unlock password.',
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `ransome:${deviceId}` }]] },
  };
}

export async function ransomeUnlockSubmit(ctx: BotContext, deviceId: string, password: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'ransome', 'unlock', { password }, 20_000);
  return { text: commandOutcomeMessage(outcome, 'Device unlock', 'Device offline. Unlock queued.', 'Device unlocked') };
}

export function ransomeNotePrompt(ctx: BotContext, deviceId: string): Screen {
  setMode(ctx.chatId, 'ransome_note', { deviceId });
  return {
    text: '📝 Ransom note\n\nSend the text shown on the device.',
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `ransome:${deviceId}` }]] },
  };
}

export async function ransomeNoteSubmit(ctx: BotContext, deviceId: string, text: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'ransome', 'note', { text }, 12_000);
  getChatState(ctx.chatId).data.ransomeNote = text;
  return { text: commandOutcomeMessage(outcome, 'Note update', 'Device offline. Note queued.', 'Note updated') };
}

export async function ransomeRefresh(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'ransome', 'refreshOverlay', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'Overlay refresh', 'Device offline. Refresh queued.', 'Overlay refreshed') };
}

export async function ransomeForceClear(ctx: BotContext, deviceId: string): Promise<Screen> {
  if (ctx.session.sessionUser.role !== 'admin') return { text: '⚠️ Only admins can force clear.' };
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'ransome', 'forceClear', {}, 15_000);
  return { text: commandOutcomeMessage(outcome, 'Force clear', 'Device offline. Force clear queued.', 'Overlay force-cleared') };
}

export function ransomeWipeConfirm(ctx: BotContext, deviceId: string): Screen {
  if (ctx.session.sessionUser.role !== 'admin') return { text: '⚠️ wipeDevice is admin-only.' };
  setMode(ctx.chatId, 'ransome_wipe_confirm', { deviceId });
  return {
    text: [
      '<b>💣 Wipe device</b>',
      '',
      'This factory resets the device. All data is erased.',
      '',
      'Type WIPE to confirm.',
    ].join('\n'),
    keyboard: { inline_keyboard: [[{ text: '❌ Cancel', callback_data: `ransome:${deviceId}` }]] },
  };
}

export async function ransomeWipeGo(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'ransome', 'wipeDevice', {}, 30_000);
  return { text: commandOutcomeMessage(outcome, 'Device wipe', 'Device offline. Wipe queued.', 'Wipe command sent') };
}

export async function fasonScreen(ctx: BotContext, deviceId: string): Promise<Screen> {
  if (!hasPerm(ctx.session.sessionUser, 'visibility')) return permDenied('visibility');
  await requireDevice(ctx, deviceId);
  const hidden = getState<boolean | undefined>(deviceId, 'fasonHidden') ?? undefined;
  return {
    text: [
      '<b>🙈 Fason</b>',
      '',
      'Hide or show the app icon on the device.',
      hidden === undefined ? '' : `Panel state: ${hidden ? 'hidden' : 'visible'}`,
    ].join('\n'),
    keyboard: {
      inline_keyboard: [
        [
          { text: '🙈 Hide app', callback_data: `fhide:${deviceId}` },
          { text: '👁️ Show app', callback_data: `fshow:${deviceId}` },
        ],
        [{ text: '📊 Status', callback_data: `fstat:${deviceId}` }],
        [{ text: '⬅️ Device', callback_data: `dev:${deviceId}` }],
      ],
    },
  };
}

export async function fasonHide(ctx: BotContext, deviceId: string, hide: boolean): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'visibility', hide ? 'hide' : 'show', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, hide ? 'Hide app' : 'Show app', 'Device offline. Command queued.', hide ? 'App hidden on device' : 'App visible on device') };
}

export async function fasonStatus(ctx: BotContext, deviceId: string): Promise<Screen> {
  const outcome = await runDeviceCommand(ctx.session.sessionUser, deviceId, 'visibility', 'status', {}, 12_000);
  return { text: commandOutcomeMessage(outcome, 'Fason status', 'Device offline. Status queued.', 'Status requested') };
}

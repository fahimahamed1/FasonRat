import type { InlineKeyboard } from './telegram-api.js';
import type { FormattedClient } from '../devices/device-types.js';

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function na(value: unknown): string {
  const s = String(value ?? '').trim();
  return s === '' || s === 'null' || s === 'undefined' ? 'N/A' : s;
}

export function fmtBytes(bytes: number | null | undefined): string {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return 'N/A';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fmtDate(value: unknown): string {
  const d = new Date(String(value ?? ''));
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function fmtDuration(seconds: number | null | undefined): string {
  const n = Number(seconds);
  if (!Number.isFinite(n) || n < 0) return 'N/A';
  const m = Math.floor(n / 60);
  const s = Math.floor(n % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function onlineBadge(online: boolean): string {
  return online ? '🟢 Online' : '🔴 Offline';
}

export const BACK = { text: '⬅️ Back', callback_data: 'menu' };

export function backTo(to: 'menu' | 'devs' | `dev:${string}`): InlineKeyboard {
  return { inline_keyboard: [[{ text: '⬅️ Back', callback_data: to }]] };
}

export function mainMenuKeyboard(): InlineKeyboard {
  return {
    inline_keyboard: [
      [{ text: '📱 My Devices', callback_data: 'devs' }],
      [{ text: '👤 My Account', callback_data: 'account' }],
      [{ text: '❓ Help', callback_data: 'help' }],
      [{ text: '🚪 Logout', callback_data: 'logout' }],
    ],
  };
}

export function mainMenuText(name: string): string {
  return [
    `<b>👋 Welcome back, ${esc(name)}</b>`,
    '',
    'Choose an option.',
  ].join('\n');
}

export function deviceListText(devices: FormattedClient[], page: number, pageSize: number, total: number): string {
  const header = `<b>📱 My Devices</b> (${total})`;
  if (devices.length === 0) return `${header}\n\nNo devices linked yet.`;
  const lines = devices.map((d, i) => {
    const idx = page * pageSize + i + 1;
    const name = na(d.deviceModel || d.deviceBrand || d.id.slice(0, 8));
    const brand = d.deviceBrand && d.deviceModel ? `${esc(d.deviceBrand)} ` : '';
    return `${idx}. ${onlineBadge(d.online)} <b>${brand}${esc(name)}</b>`;
  });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const footer = pages > 1 ? `\nPage ${page + 1}/${pages}` : '';
  return `${header}\n\n${lines.join('\n')}${footer}`;
}

export function deviceListKeyboard(
  devices: FormattedClient[],
  page: number,
  pageSize: number,
  total: number,
): InlineKeyboard {
  const rows = devices.map((d) => {
    const name = (d.deviceModel || d.deviceBrand || d.id.slice(0, 8)).slice(0, 24);
    const status = d.online ? '🟢' : '🔴';
    return [{ text: `${status} ${name}`, callback_data: `dev:${d.id}:${page}` }];
  });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages > 1) {
    const nav: { text: string; callback_data: string }[] = [];
    if (page > 0) nav.push({ text: '◀️ Prev', callback_data: `devs:${page - 1}` });
    if (page < pages - 1) nav.push({ text: 'Next ▶️', callback_data: `devs:${page + 1}` });
    if (nav.length > 0) rows.push(nav);
  }
  rows.push([{ text: '⬅️ Main menu', callback_data: 'menu' }]);
  return { inline_keyboard: rows };
}

export function deviceMenuText(device: FormattedClient): string {
  const name = na(device.deviceModel || device.deviceBrand || device.id.slice(0, 8));
  return [
    `<b>📱 ${esc(name)}</b>`,
    `${onlineBadge(device.online)}`,
    '',
    `Model: ${na(device.deviceModel)}`,
    `Brand: ${na(device.deviceBrand)}`,
    `OS version: ${na(device.deviceVersion)}`,
    `Last seen: ${fmtDate(device.lastSeen)}`,
  ].join('\n');
}

export function errorText(message: string): string {
  return `⚠️ ${esc(message)}`;
}

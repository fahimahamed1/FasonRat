import { sendMessage, editMessageText, type InlineKeyboard } from './telegram-api.js';
import type { Screen, BotContext } from './bot-context.js';
import { BOT_SESSION_DAYS, unlinkChat } from './bot-session.js';
import { setLinkPushEnabled } from './telegram-repository.js';
import { mainMenuKeyboard, mainMenuText, esc, fmtDate } from './bot-views.js';

export async function render(ctx: BotContext, screen: Screen, isNew = false): Promise<void> {
  const keyboard = screen.keyboard ?? mainMenuKeyboard();
  if (!isNew && ctx.state.screenMessageId) {
    try {
      await editMessageText(ctx.token, ctx.chatId, ctx.state.screenMessageId, screen.text, keyboard);
      return;
    } catch {
    }
  }
  const message = await sendMessage(ctx.token, ctx.chatId, screen.text, keyboard);
  ctx.state.screenMessageId = message.message_id;
}

export function welcomeText(): string {
  return [
    '<b>👋 Welcome</b>',
    '',
    'Log in with your panel account.',
    '',
    '1. Send your username or email',
    '2. Send your password',
    '',
    `This chat stays logged in for ${BOT_SESSION_DAYS} days.`,
  ].join('\n');
}

export function helpText(): string {
  return [
    '<b>❓ Help</b>',
    '',
    '<b>Commands</b>',
    '/start and /menu: main menu',
    '/help: this text',
    '/logout: log out this chat',
    '',
    '<b>What you can do</b>',
    'Manage your devices much like in the web panel: device info (battery, SIM, GPU, accounts), SMS, calls, contacts, apps, camera, mic, files, GPS, clipboard, notifications, permissions, WiFi, keylogger, unlock, ransome, fason and downloads.',
    '',
    'The bot blocks features that need a live stream: camera streaming, live mic streaming and HVNC screen viewing stay in the web panel.',
    '',
    '<b>Session</b>',
    `Login lasts ${BOT_SESSION_DAYS} days, then you log in again.`,
  ].join('\n');
}

export function mainMenuScreen(name: string): Screen {
  return { text: mainMenuText(name), keyboard: mainMenuKeyboard() };
}

export function accountScreen(ctx: BotContext): Screen {
  const { link, sessionUser } = ctx.session;
  const keyboard: InlineKeyboard = {
    inline_keyboard: [
      [{ text: link.pushEnabled ? '🔕 Notifications: on, tap to turn off' : '🔔 Notifications: off, tap to turn on', callback_data: 'push' }],
      [{ text: '🚪 Logout', callback_data: 'logout' }],
      [{ text: '⬅️ Main menu', callback_data: 'menu' }],
    ],
  };
  const text = [
    '<b>👤 My Account</b>',
    '',
    `Username: <b>${esc(sessionUser.username)}</b>`,
    `Email: ${esc(sessionUser.email)}`,
    `Role: ${esc(sessionUser.role)}`,
    `Telegram: ${link.telegramUsername ? esc('@' + link.telegramUsername) : 'Not set'}`,
    `Logged in: ${fmtDate(link.linkedAt)}`,
    `Session expires: ${fmtDate(link.sessionExpiresAt)}`,
    `Push notifications: ${link.pushEnabled ? 'on' : 'off'}`,
  ].join('\n');
  return { text, keyboard };
}

export async function logoutHandler(ctx: BotContext): Promise<void> {
  unlinkChat(ctx.chatId);
  await sendMessage(ctx.token, ctx.chatId, '🚪 Logged out. Send /start to log in again.');
}

export async function togglePush(ctx: BotContext): Promise<Screen> {
  const enabled = !ctx.session.link.pushEnabled;
  setLinkPushEnabled(ctx.chatId, enabled);
  ctx.session.link.pushEnabled = enabled;
  return {
    text: enabled ? '🔔 Push notifications on.' : '🔕 Push notifications off.',
    keyboard: {
      inline_keyboard: [
        [{ text: '👤 My Account', callback_data: 'account' }],
        [{ text: '⬅️ Main menu', callback_data: 'menu' }],
      ],
    },
  };
}

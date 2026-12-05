import type { InlineKeyboard } from './telegram-api.js';
import type { ChatState } from './bot-state.js';
import type { BotSession } from './bot-session.js';

export interface Screen {
  text: string;
  keyboard?: InlineKeyboard;
}

export interface BotContext {
  token: string;
  chatId: string;
  state: ChatState;
  session: BotSession;
  arg?: string;
  telegramUsername: string | null;
}

export type HandlerResult = Screen | null;

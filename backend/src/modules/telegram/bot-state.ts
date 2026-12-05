export type InputMode =
  | 'login_identifier'
  | 'login_password'
  | 'sms_phone'
  | 'sms_text'
  | 'clipboard_set'
  | 'file_mkdir'
  | 'file_rename'
  | 'file_search'
  | 'file_encrypt'
  | 'file_decrypt'
  | 'wifi_ssid'
  | 'wifi_pass'
  | 'notif_send_title'
  | 'notif_send_text'
  | 'notif_reply'
  | 'ransome_lock_pass'
  | 'ransome_unlock_pass'
  | 'ransome_note'
  | 'ransome_wipe_confirm'
  | 'contacts_add_name'
  | 'contacts_add_number'
  | 'contacts_add_email'
  | 'perm_check'
  | 'gps_interval'
  | 'mic_seconds';

export interface ChatState {
  mode: InputMode | null;
  data: Record<string, unknown>;
  lists: Map<string, unknown[]>;
  serial: number;
  deviceId?: string;
  tab?: string;
  page?: number;
  screenMessageId?: number;
}

const states = new Map<string, ChatState>();

export function getChatState(chatId: string): ChatState {
  let state = states.get(chatId);
  if (!state) {
    state = { mode: null, data: {}, lists: new Map(), serial: 0 };
    states.set(chatId, state);
  }
  return state;
}

export function nextSerial(state: ChatState): number {
  state.serial += 1;
  if (state.serial > 1_000_000) state.serial = 1;
  return state.serial;
}

export function setList(state: ChatState, key: string, items: unknown[]): number {
  state.lists.set(key, items);
  return state.serial;
}

export function getList(state: ChatState, key: string): unknown[] {
  return state.lists.get(key) ?? [];
}

export function resetForScreen(chatId: string): ChatState {
  const fresh: ChatState = { mode: null, data: {}, lists: new Map(), serial: 0 };
  states.set(chatId, fresh);
  return fresh;
}

export function clearMode(chatId: string): void {
  const state = states.get(chatId);
  if (state) state.mode = null;
}

export function setMode(chatId: string, mode: InputMode, data: Record<string, unknown> = {}): void {
  const state = getChatState(chatId);
  state.mode = mode;
  state.data = { ...state.data, ...data };
}

export function deleteChatState(chatId: string): void {
  states.delete(chatId);
}

export function pruneStates(maxChats = 500): void {
  if (states.size <= maxChats) return;
  const excess = states.size - maxChats;
  let dropped = 0;
  for (const key of states.keys()) {
    states.delete(key);
    dropped += 1;
    if (dropped >= excess) break;
  }
}

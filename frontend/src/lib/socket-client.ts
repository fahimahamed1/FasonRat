import { io, type Socket } from 'socket.io-client';

type DeviceChangeCallback = () => void;

type TypedListener = (clientId: string, payload: Record<string, unknown>) => void;
type BinaryListener = (clientId: string, meta: Record<string, unknown>, binary: ArrayBuffer) => void;
type BinaryPredicate = (meta: Record<string, unknown>) => boolean;
type CommandStatusListener = (
  clientId: string,
  commandId: string,
  status: string,
  dataType?: string,
  error?: string,
  summary?: string,
) => void;
export interface PanelReplayStatus {
  replayed: number;
  resync: boolean;
}

const STREAM_EVENT_KEYS: Record<string, string> = {
  camera_stream: 'client:camera_stream',
  mic_stream: 'client:mic_stream',
  hvnc_stream: 'client:hvnc',
};

const typedListeners = new Map<string, Set<TypedListener>>();
const binaryListeners = new Map<string, Set<{ listener: BinaryListener; predicate?: BinaryPredicate }>>();
const commandStatusListeners = new Set<CommandStatusListener>();
const panelResyncListeners = new Set<(status: PanelReplayStatus) => void>();

let adminSocket: Socket | null = null;
let lastSeq = -1;

const getToken = (): string => {
  try {
    return localStorage.getItem('auth-token') || '';
  } catch {
    return '';
  }
};

export function initAdminSocket(onDeviceChange?: DeviceChangeCallback): Socket {
  if (adminSocket) {
    adminSocket.removeAllListeners();
    adminSocket.disconnect();
  }
  lastSeq = -1;
  const token = getToken();
  const s = io({
    transports: ['websocket'],
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    query: { admin: 'true' },
    auth: { token, lastSeq: -1 },
  });
  s.io.on('reconnect_attempt', () => {
    s.auth = { token: getToken(), lastSeq };
  });

  const fireTyped = (event: string, clientId: string, payload: Record<string, unknown>) => {
    const set = typedListeners.get(event);
    if (set)
      for (const fn of set) {
        try {
          fn(clientId, payload);
        } catch (err) {
          console.error('[socket] listener error:', err);
        }
      }
  };
  const fireBinary = (event: string, clientId: string, meta: Record<string, unknown>, binary: ArrayBuffer) => {
    const set = binaryListeners.get(event);
    if (set)
      for (const { listener, predicate } of set) {
        if (predicate && !predicate(meta)) continue;
        try {
          listener(clientId, meta, binary);
        } catch (err) {
          console.error('[socket] listener error:', err);
        }
      }
  };
  const trackSeq = (payload: Record<string, unknown> | undefined): void => {
    const seq = Number(payload?.seq ?? -1);
    if (Number.isFinite(seq) && seq > lastSeq) lastSeq = seq;
  };

  const dispatchPanelEvent = (event: string, payload: Record<string, unknown>, binary?: ArrayBuffer): void => {
    if (event !== 'client:stream') trackSeq(payload);
    switch (event) {
      case 'client:connect':
        fireTyped('client:connect', String(payload.id), payload);
        onDeviceChange?.();
        return;
      case 'client:disconnect':
        fireTyped('client:disconnect', String(payload.id), payload);
        onDeviceChange?.();
        return;
      case 'client:data': {
        if (!payload?.id || !payload.type) return;
        fireTyped(`client:${payload.type}`, payload.id as string, payload);
        return;
      }
      case 'client:stream': {
        if (!payload?.id || !binary) return;
        const key = STREAM_EVENT_KEYS[payload.kind as string];
        if (key) fireBinary(key, payload.id as string, payload, binary);
        return;
      }
      case 'client:command': {
        if (!payload?.id) return;
        if (payload.status === 'error' || payload.status === 'failed')
          console.warn(
            '[socket] command failed:',
            String(payload.commandId ?? '').slice(0, 8),
            payload.summary || payload.error || '',
          );
        for (const fn of commandStatusListeners) {
          try {
            fn(
              payload.id as string,
              payload.commandId as string,
              payload.status as string,
              payload.dataType as string | undefined,
              payload.error as string | undefined,
              payload.summary as string | undefined,
            );
          } catch (err) {
            console.error('[socket] listener error:', err);
          }
        }
        return;
      }
      default:
        return;
    }
  };

  s.on('connect', () => {
    if (import.meta.env.DEV) console.log('[socket] admin connected');
  });
  s.on('disconnect', (reason) => {
    if (import.meta.env.DEV) console.warn('[socket] admin disconnected:', reason);
  });
  s.on('connect_error', (err) => {
    if (import.meta.env.DEV) console.error('[socket] admin connect error:', err.message);
  });

  s.on('client:connect', (p: { id: string; [k: string]: unknown }) => dispatchPanelEvent('client:connect', p));
  s.on('client:disconnect', (p: { id: string; [k: string]: unknown }) => dispatchPanelEvent('client:disconnect', p));
  s.on('client:data', (p: { id: string; type: string; [k: string]: unknown }) => dispatchPanelEvent('client:data', p));
  s.on('client:stream', (meta: { id: string; kind: string; [k: string]: unknown }, binary?: ArrayBuffer) =>
    dispatchPanelEvent('client:stream', meta, binary),
  );
  s.on('client:command', (p: { id: string; commandId: string; status: string; [k: string]: unknown }) =>
    dispatchPanelEvent('client:command', p),
  );

  s.on(
    'panel:replay',
    (p: {
      events?: Array<{ seq: number; event: string; payload: Record<string, unknown> }>;
      resync?: boolean;
      serverSeq?: number;
    }) => {
      const events = Array.isArray(p?.events) ? p.events : [];
      for (const ev of events) dispatchPanelEvent(ev.event, ev.payload);
      const serverSeq = Number(p?.serverSeq ?? -1);
      if (Number.isFinite(serverSeq) && serverSeq > lastSeq) lastSeq = serverSeq;
      const status: PanelReplayStatus = { replayed: events.length, resync: !!p?.resync };
      if (status.resync) {
        console.warn('[socket] panel replay gap too large, resync required');
        onDeviceChange?.();
      }
      for (const fn of panelResyncListeners) fn(status);
    },
  );

  s.on('subscription:changed', () => {
    window.dispatchEvent(new CustomEvent('subscription:settings-changed'));
  });

  adminSocket = s;
  return s;
}

export function disconnectAdminSocket(): void {
  if (adminSocket) {
    adminSocket.removeAllListeners();
    adminSocket.disconnect();
    adminSocket = null;
  }
  lastSeq = -1;
  typedListeners.clear();
  binaryListeners.clear();
  commandStatusListeners.clear();
  panelResyncListeners.clear();
}

export function onTypedEvent(
  event: string,

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  listener: (clientId: string, payload: any) => void,
  clientId?: string,
): () => void {
  let set = typedListeners.get(event);
  if (!set) {
    set = new Set();
    typedListeners.set(event, set);
  }
  const wrapped: TypedListener = clientId
    ? (cid, payload) => {
        if (cid === clientId) listener(cid, payload);
      }
    : (cid, payload) => listener(cid, payload);
  set.add(wrapped);
  return () => {
    set!.delete(wrapped);
  };
}

export function onBinaryEvent(event: string, listener: BinaryListener, predicate?: BinaryPredicate): () => void {
  let set = binaryListeners.get(event);
  if (!set) {
    set = new Set();
    binaryListeners.set(event, set);
  }
  const entry = { listener, predicate };
  set.add(entry);
  return () => {
    set!.delete(entry);
  };
}

export function onCommandStatus(listener: CommandStatusListener): () => void {
  commandStatusListeners.add(listener);
  return () => {
    commandStatusListeners.delete(listener);
  };
}

export function onPanelReplay(listener: (status: PanelReplayStatus) => void): () => void {
  panelResyncListeners.add(listener);
  return () => {
    panelResyncListeners.delete(listener);
  };
}

export function getAdminSocket(): Socket | null {
  return adminSocket;
}

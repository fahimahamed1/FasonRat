export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
}

export interface ToastStore {
  toasts: Toast[];
  add: (toast: Omit<Toast, 'id'>) => void;
  remove: (id: string) => void;
}

export const toastStore: ToastStore = {
  toasts: [],
  add: () => {},
  remove: () => {},
};

const AUTO_DISMISS_MS = 4000;
const DEDUP_WINDOW_MS = AUTO_DISMISS_MS;

const listeners = new Set<() => void>();
let toastIdCounter = 0;

interface TrackedToast {
  id: string;
  key: string;
  count: number;
  at: number;
  baseDescription?: string;
  timer: ReturnType<typeof setTimeout>;
}

const trackedToasts = new Map<string, TrackedToast>();

export function subscribeToastChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyToastChange(): void {
  listeners.forEach((l) => l());
}

function dismissTracked(entry: TrackedToast): void {
  clearTimeout(entry.timer);
  if (trackedToasts.get(entry.key) === entry) trackedToasts.delete(entry.key);
  toastStore.toasts = toastStore.toasts.filter((t) => t.id !== entry.id);
  notifyToastChange();
}

function updateTracked(entry: TrackedToast): void {
  entry.count++;
  entry.at = Date.now();
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => dismissTracked(entry), AUTO_DISMISS_MS);
  const description =
    entry.count > 1
      ? entry.baseDescription
        ? `${entry.baseDescription} ×${entry.count}`
        : `×${entry.count}`
      : entry.baseDescription;
  toastStore.toasts = toastStore.toasts.map((t) => (t.id === entry.id ? { ...t, description } : t));
  notifyToastChange();
}

export function addToast(input: Omit<Toast, 'id'>): void {
  const key = `${input.type}|${input.title}|${input.description ?? ''}`;
  const existing = trackedToasts.get(key);
  if (existing && Date.now() - existing.at <= DEDUP_WINDOW_MS) {
    updateTracked(existing);
    return;
  }
  const id = `toast-${++toastIdCounter}`;
  const entry: TrackedToast = {
    id,
    key,
    count: 1,
    at: Date.now(),
    baseDescription: input.description,
    timer: setTimeout(() => dismissTracked(entry), AUTO_DISMISS_MS),
  };
  trackedToasts.set(key, entry);
  toastStore.toasts = [...toastStore.toasts, { ...input, id }];
  notifyToastChange();
}

toastStore.add = addToast;
toastStore.remove = (id: string) => {
  for (const [key, entry] of trackedToasts) {
    if (entry.id === id) {
      clearTimeout(entry.timer);
      trackedToasts.delete(key);
      break;
    }
  }
  toastStore.toasts = toastStore.toasts.filter((t) => t.id !== id);
  notifyToastChange();
};

export const toast = {
  success: (title: string, description?: string) => addToast({ type: 'success', title, description }),
  error: (title: string, description?: string) => addToast({ type: 'error', title, description }),
  info: (title: string, description?: string) => addToast({ type: 'info', title, description }),
  warning: (title: string, description?: string) => addToast({ type: 'warning', title, description }),
};

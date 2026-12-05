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

const listeners = new Set<() => void>();
let toastIdCounter = 0;

export function subscribeToastChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyToastChange(): void {
  listeners.forEach((l) => l());
}

export function addToast(toast: Omit<Toast, 'id'>): void {
  const id = `toast-${++toastIdCounter}`;
  toastStore.toasts = [...toastStore.toasts, { ...toast, id }];
  notifyToastChange();
  setTimeout(() => {
    toastStore.toasts = toastStore.toasts.filter((t) => t.id !== id);
    notifyToastChange();
  }, 4000);
}

toastStore.add = addToast;
toastStore.remove = (id: string) => {
  toastStore.toasts = toastStore.toasts.filter((t) => t.id !== id);
  notifyToastChange();
};

export const toast = {
  success: (title: string, description?: string) => addToast({ type: 'success', title, description }),
  error: (title: string, description?: string) => addToast({ type: 'error', title, description }),
  info: (title: string, description?: string) => addToast({ type: 'info', title, description }),
  warning: (title: string, description?: string) => addToast({ type: 'warning', title, description }),
};

import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/shared/utils';
import { CheckCircle2, AlertCircle, Info, X, XCircle } from 'lucide-react';
import { toastStore, subscribeToastChanges, type ToastType } from './toast-store';

const toastConfig: Record<ToastType, { icon: typeof CheckCircle2; className: string }> = {
  success: { icon: CheckCircle2, className: 'text-success' },
  error: { icon: XCircle, className: 'text-destructive' },
  warning: { icon: AlertCircle, className: 'text-warning' },
  info: { icon: Info, className: 'text-primary' },
};

export function Toaster() {
  const [, force] = React.useReducer((x) => x + 1, 0);

  React.useEffect(() => subscribeToastChanges(force), []);

  if (typeof document === 'undefined') return null;

  const hasAssertive = toastStore.toasts.some((t) => t.type === 'error');

  return createPortal(
    <>
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {toastStore.toasts
          .filter((t) => t.type !== 'error')
          .map((t) => (
            <div key={t.id}>
              {t.title}
              {t.description ? ` · ${t.description}` : ''}
            </div>
          ))}
      </div>
      <div aria-live="assertive" aria-atomic="true" className="sr-only">
        {hasAssertive &&
          toastStore.toasts
            .filter((t) => t.type === 'error')
            .map((t) => (
              <div key={t.id}>
                {t.title}
                {t.description ? ` · ${t.description}` : ''}
              </div>
            ))}
      </div>
      <div className="fixed bottom-4 right-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 safe-bottom safe-right">
        {toastStore.toasts.map((t) => {
          const cfg = toastConfig[t.type];
          const Icon = cfg.icon;
          return (
            <div
              key={t.id}
              role={t.type === 'error' ? 'alert' : 'status'}
              className="animate-slide-in-right flex items-start gap-3 overflow-hidden rounded-lg border border-hairline bg-popover p-3 shadow-elevation-3"
            >
              <div className={cn('mt-0.5 shrink-0', cfg.className)}>
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-tight">{t.title}</p>
                {t.description && (
                  <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">{t.description}</p>
                )}
              </div>
              <button
                onClick={() => toastStore.remove(t.id)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </>,
    document.body,
  );
}

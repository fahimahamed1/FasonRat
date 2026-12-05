import * as React from 'react';
import { cn } from '@/shared/utils';
import { useScrollLock } from '@/hooks/useScrollLock';

type Size = 'sm' | 'default' | 'lg' | 'xl';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  size?: Size;
}

const sizeClasses: Record<Size, string> = {
  sm: 'max-w-sm',
  default: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable]:not([contenteditable=false])',
].join(', ');

const openDialogStack: Array<{ close: () => void }> = [];

function Dialog({ open, onOpenChange, children, size = 'default' }: DialogProps) {
  const prevFocusedRef = React.useRef<HTMLElement | null>(null);
  const contentRef = React.useRef<HTMLDivElement | null>(null);

  const reactId = React.useId();
  const titleId = `dialog-title${reactId}`;
  const descId = `dialog-desc${reactId}`;
  const onOpenChangeRef = React.useRef(onOpenChange);

  const closeRef = React.useRef<() => void>(() => {});
  closeRef.current = () => onOpenChangeRef.current(false);

  useScrollLock(open);

  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  React.useEffect(() => {
    if (!open) return;
    prevFocusedRef.current = document.activeElement as HTMLElement | null;

    const entry = { close: () => closeRef.current() };
    openDialogStack.push(entry);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();

        const top = openDialogStack[openDialogStack.length - 1];
        if (top) top.close();
        else onOpenChangeRef.current(false);
        return;
      }
      if (e.key === 'Tab') {
        const content = contentRef.current;
        if (!content) return;
        const focusables = Array.from(content.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement,
        );
        if (focusables.length === 0) {
          e.preventDefault();
          content.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (active === first || !content.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (active === last || !content.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);

    const focusTimer = setTimeout(() => {
      const content = contentRef.current;
      if (!content) return;
      const firstFocusable = content.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        content.focus();
      }
    }, 50);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      clearTimeout(focusTimer);

      const idx = openDialogStack.indexOf(entry);
      if (idx >= 0) openDialogStack.splice(idx, 1);
      try {
        prevFocusedRef.current?.focus?.();
      } catch {}
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6" role="presentation">
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm animate-fade-in"
        onClick={() => onOpenChangeRef.current(false)}
        aria-hidden="true"
      />
      <div
        className={cn('relative w-full animate-scale-in', sizeClasses[size])}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <DialogContext.Provider value={{ titleId, descId }}>
          <div ref={contentRef} tabIndex={-1} className="outline-none">
            {children}
          </div>
        </DialogContext.Provider>
      </div>
    </div>
  );
}

const DialogContext = React.createContext<{ titleId: string; descId: string } | null>(null);

function DialogContent({ className, children, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-xl border border-hairline bg-popover text-popover-foreground shadow-elevation-4',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col space-y-1 p-5 pb-3', className)} {...props} />;
}

function DialogTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  const ctx = React.useContext(DialogContext);
  return (
    <h2
      id={ctx?.titleId}
      className={cn('text-base font-semibold leading-tight tracking-tight', className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: React.ComponentProps<'p'>) {
  const ctx = React.useContext(DialogContext);
  return <p id={ctx?.descId} className={cn('text-xs text-muted-foreground leading-relaxed', className)} {...props} />;
}

function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('p-5 pt-0', className)} {...props} />;
}

function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex items-center justify-end gap-2 border-t border-hairline p-5 pt-3', className)}
      {...props}
    />
  );
}

export { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter };

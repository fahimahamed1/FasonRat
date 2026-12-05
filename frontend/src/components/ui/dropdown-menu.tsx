import * as React from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/shared/utils';

interface DropdownMenuProps {
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: 'start' | 'end';
  className?: string;
  contentClassName?: string;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const DropdownMenuContext = React.createContext<{ close: () => void } | null>(null);

export function DropdownMenu({ trigger, children, align = 'start', className, contentClassName }: DropdownMenuProps) {
  const [open, setOpen] = React.useState(false);
  const [position, setPosition] = React.useState<{ top: number; left: number } | null>(null);
  const triggerRef = React.useRef<HTMLDivElement | null>(null);
  const contentRef = React.useRef<HTMLDivElement | null>(null);

  const updatePosition = React.useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const contentW = 220;
    const contentH = 320;

    let left = align === 'end' ? rect.right - contentW : rect.left;
    if (left + contentW > viewportW - 8) left = viewportW - contentW - 8;
    if (left < 8) left = 8;

    let top = rect.bottom + 4;
    if (top + contentH > viewportH - 8) {
      top = rect.top - contentH - 4;
      if (top < 8) top = 8;
    }

    setPosition({ top, left });
  }, [align]);

  React.useEffect(() => {
    if (!open) return;
    updatePosition();

    const onScroll = () => updatePosition();
    const onResize = () => updatePosition();
    const onMouseDown = (e: MouseEvent) => {
      if (
        contentRef.current &&
        !contentRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.querySelector<HTMLElement>('button, [role=button]')?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const content = contentRef.current;
        if (!content) return;
        const focusables = Array.from(content.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null,
        );
        if (focusables.length === 0) return;
        const active = document.activeElement as HTMLElement | null;
        const idx = active ? focusables.indexOf(active) : -1;
        const next =
          e.key === 'ArrowDown'
            ? focusables[(idx + 1) % focusables.length]
            : focusables[(idx - 1 + focusables.length) % focusables.length];
        next?.focus();
      }
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);

    const focusTimer = setTimeout(() => {
      const content = contentRef.current;
      if (!content) return;
      const first = content.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      first?.focus();
    }, 50);

    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      clearTimeout(focusTimer);
    };
  }, [open, updatePosition]);

  return (
    <DropdownMenuContext.Provider value={{ close: () => setOpen(false) }}>
      <div
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn('inline-block', className)}
      >
        {trigger}
      </div>
      {open &&
        position &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={contentRef}
            role="menu"
            style={{ position: 'fixed', top: position.top, left: position.left, minWidth: 180 }}
            className={cn(
              'z-[100] animate-scale-in overflow-hidden rounded-lg border border-hairline bg-popover p-1 shadow-elevation-3',
              contentClassName,
            )}
          >
            {children}
          </div>,
          document.body,
        )}
    </DropdownMenuContext.Provider>
  );
}

interface DropdownMenuItemProps extends React.ComponentProps<'button'> {
  destructive?: boolean;
  icon?: React.ElementType;
}

export function DropdownMenuItem({
  destructive = false,
  icon: Icon,
  className,
  children,
  onClick,
  ...props
}: DropdownMenuItemProps) {
  const ctx = React.useContext(DropdownMenuContext);
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors',
        destructive
          ? 'text-destructive hover:bg-destructive/10 focus:bg-destructive/10'
          : 'text-foreground hover:bg-accent focus:bg-accent',
        'disabled:opacity-50 disabled:pointer-events-none',
        className,
      )}
      onClick={(e) => {
        onClick?.(e);
        ctx?.close();
      }}
      {...props}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
      {children}
    </button>
  );
}

export function DropdownMenuSeparator() {
  return <div className="my-1 h-px bg-hairline" role="separator" />;
}

export function DropdownMenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{children}</p>
  );
}

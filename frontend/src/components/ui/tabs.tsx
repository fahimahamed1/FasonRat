import * as React from 'react';
import { cn } from '@/shared/utils';

type Variant = 'underline' | 'pill';

interface TabsProps extends React.ComponentProps<'div'> {
  variant?: Variant;
}

function Tabs({ className, ...props }: TabsProps) {
  return <div className={className} {...props} />;
}

function TabsList({ className, variant = 'pill', ...props }: TabsProps & React.ComponentProps<'div'>) {
  return (
    <div
      role="tablist"
      aria-orientation="horizontal"
      className={cn(
        variant === 'pill'
          ? 'inline-flex items-center gap-0.5 rounded-lg border border-hairline bg-muted/40 p-0.5 text-muted-foreground'
          : 'flex items-center gap-1 border-b border-hairline',
        className,
      )}
      {...props}
    />
  );
}

interface TabsTriggerProps extends React.ComponentProps<'button'> {
  active?: boolean;
  variant?: Variant;
}

function TabsTrigger({ className, active = false, variant = 'pill', onClick, ...props }: TabsTriggerProps) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const tablist = e.currentTarget.closest('[role="tablist"]');
    if (!tablist) return;
    const triggers = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]')).filter(
      (el) => !el.disabled,
    );
    const idx = triggers.indexOf(e.currentTarget);
    if (idx < 0) return;

    let next: HTMLButtonElement | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      next = triggers[(idx + 1) % triggers.length];
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      next = triggers[(idx - 1 + triggers.length) % triggers.length];
    } else if (e.key === 'Home') {
      e.preventDefault();
      next = triggers[0];
    } else if (e.key === 'End') {
      e.preventDefault();
      next = triggers[triggers.length - 1];
    }

    if (next) {
      next.focus();
      next.click();
    }
  };

  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      tabIndex={active ? 0 : -1}
      onKeyDown={handleKeyDown}
      onClick={onClick}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-all duration-150 focus-ring cursor-pointer select-none',
        'disabled:pointer-events-none disabled:opacity-50',
        variant === 'pill'
          ? cn(
              'rounded-md px-2.5 py-1 text-xs',
              active
                ? 'bg-card text-foreground shadow-elevation-1'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            )
          : cn(
              'border-b-2 px-3 py-2 text-xs',
              active
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-hairline',
            ),
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role="tabpanel"
      tabIndex={0}
      className={cn('mt-3 animate-in-fast focus-visible:outline-none', className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };

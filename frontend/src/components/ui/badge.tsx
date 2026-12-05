import * as React from 'react';
import { cn } from '@/shared/utils';

type Variant =
  'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'live' | 'offline' | 'idle';

interface BadgeProps extends React.ComponentProps<'div'> {
  variant?: Variant;
  dot?: boolean;
}

const variants: Record<Variant, string> = {
  default: 'bg-primary text-primary-foreground border-transparent',
  secondary: 'bg-secondary text-secondary-foreground border-transparent',
  destructive: 'bg-destructive/10 text-destructive border-destructive/20',
  outline: 'text-foreground border-hairline',
  success: 'bg-success/10 text-success border-success/20',
  warning: 'bg-warning/10 text-warning border-warning/20',
  live: 'bg-live/10 text-live border-live/30',
  offline: 'bg-muted text-muted-foreground border-hairline',
  idle: 'bg-muted/60 text-muted-foreground border-transparent',
};

const dotColors: Record<Variant, string> = {
  default: 'bg-primary-foreground',
  secondary: 'bg-secondary-foreground',
  destructive: 'bg-destructive',
  outline: 'bg-muted-foreground',
  success: 'bg-success',
  warning: 'bg-warning',
  live: 'bg-live animate-pulse-live',
  offline: 'bg-muted-foreground',
  idle: 'bg-muted-foreground',
};

function Badge({ className, variant = 'default', dot = false, ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none transition-colors',
        variants[variant],
        className,
      )}
      {...props}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dotColors[variant])} />}
      {props.children}
    </div>
  );
}

export { Badge };

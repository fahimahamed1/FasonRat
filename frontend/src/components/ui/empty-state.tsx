import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/shared/utils';
import { Button } from './button';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
    loading?: boolean;
  };
  className?: string;
  size?: 'sm' | 'default' | 'lg';
}

const sizeMap = {
  sm: { orb: 'h-10 w-10', icon: 'h-5 w-5', title: 'text-sm', desc: 'text-xs', pad: 'py-8' },
  default: { orb: 'h-14 w-14', icon: 'h-6 w-6', title: 'text-sm', desc: 'text-xs', pad: 'py-12' },
  lg: { orb: 'h-20 w-20', icon: 'h-8 w-8', title: 'text-base', desc: 'text-sm', pad: 'py-16' },
};

function EmptyState({ icon: Icon, title, description, action, className, size = 'default' }: EmptyStateProps) {
  const s = sizeMap[size];
  return (
    <div
      className={cn('flex flex-col items-center justify-center text-center animate-in', s.pad, className)}
      role="status"
      aria-live="polite"
    >
      <div className="relative mb-4" aria-hidden="true">
        <div className={cn('absolute inset-0 rounded-full bg-primary/15 blur-2xl animate-pulse-soft', s.orb)} />
        <div
          className={cn(
            'relative flex items-center justify-center rounded-2xl border border-hairline bg-card shadow-elevation-1',
            s.orb,
          )}
        >
          <Icon className={cn('text-muted-foreground/70', s.icon)} />
        </div>
      </div>
      <p className={cn('font-semibold text-foreground', s.title)}>{title}</p>
      {description && (
        <p className={cn('mt-1.5 max-w-xs leading-relaxed text-muted-foreground', s.desc)}>{description}</p>
      )}
      {action && (
        <Button
          variant="outline"
          size="sm"
          className="mt-5"
          onClick={action.onClick}
          disabled={action.disabled || action.loading}
          loading={action.loading}
        >
          {action.label}
        </Button>
      )}
    </div>
  );
}

export { EmptyState };

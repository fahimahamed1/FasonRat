import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/shared/utils';
import { Card } from './card';

interface StatProps {
  label: string;
  value: React.ReactNode;
  icon?: LucideIcon;
  accent?: 'default' | 'success' | 'warning' | 'live' | 'destructive';
  hint?: string;
  className?: string;
}

const accentMap = {
  default: 'bg-primary/10 text-primary',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/10 text-warning',
  live: 'bg-live/10 text-live',
  destructive: 'bg-destructive/10 text-destructive',
};

function Stat({ label, value, icon: Icon, accent = 'default', hint, className }: StatProps) {
  return (
    <Card className={cn('p-4 hover:shadow-elevation-2 transition-shadow duration-200', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
          {hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p>}
        </div>
        {Icon && (
          <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', accentMap[accent])}>
            <Icon className="h-4.5 w-4.5" />
          </div>
        )}
      </div>
    </Card>
  );
}

export { Stat };

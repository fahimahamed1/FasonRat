import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/shared/utils';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SkeletonTable, SkeletonCards } from '@/components/ui/skeleton';
import { EmptyState as UIEmptyState } from '@/components/ui/empty-state';
import { RefreshCw, AlertCircle, CheckCircle2, ClockArrowUp, XCircle, Wifi, MessageSquare } from 'lucide-react';
import type { CommandState } from '../hooks';

interface DevicePageHeaderAction {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'default' | 'outline' | 'destructive' | 'subtle';
  className?: string;
}

interface DevicePageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: DevicePageHeaderAction[];
  moreActions?: ReactNode;
  refresh?: () => void;
  loading?: boolean;
  badge?: {
    label: string;
    variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'live' | 'offline' | 'idle';
    className?: string;
    dot?: boolean;
  };
  commandStatus?: CommandState;
  commandSummary?: string | null;
}

const commandStatusConfig: Record<CommandState, { label: string; icon: LucideIcon; className: string }> = {
  idle: { label: '', icon: CheckCircle2, className: '' },
  sending: { label: 'Sending', icon: RefreshCw, className: 'border-primary/30 text-primary bg-primary/5' },
  sent: { label: 'Sent', icon: CheckCircle2, className: 'border-primary/30 text-primary bg-primary/5' },
  delivered: { label: 'Delivered', icon: Wifi, className: 'border-warning/30 text-warning bg-warning/5' },
  responded: { label: 'Responded', icon: MessageSquare, className: 'border-success/30 text-success bg-success/5' },
  queued: { label: 'Queued', icon: ClockArrowUp, className: 'border-warning/30 text-warning bg-warning/5' },
  error: { label: 'Failed', icon: XCircle, className: 'border-destructive/30 text-destructive bg-destructive/5' },
};

export function DevicePageHeader({
  title,
  subtitle,
  actions = [],
  moreActions,
  refresh,
  loading = false,
  badge,
  commandStatus = 'idle',
  commandSummary,
}: DevicePageHeaderProps) {
  const statusCfg = commandStatusConfig[commandStatus];
  const busy = loading || commandStatus === 'sending';

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
            {badge && (
              <Badge variant={badge.variant ?? 'secondary'} dot={badge.dot} className={badge.className}>
                {badge.label}
              </Badge>
            )}
            {commandStatus !== 'idle' && statusCfg.label && (
              <Badge variant="outline" className={statusCfg.className}>
                <statusCfg.icon className={cn('mr-1 h-3 w-3', commandStatus === 'sending' ? 'animate-spin' : '')} />
                {statusCfg.label}
              </Badge>
            )}
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 gap-y-1">
          {actions.map((action, i) => (
            <Button
              key={action.label || i}
              onClick={action.onClick}
              disabled={busy || action.disabled}
              variant={action.variant ?? 'default'}
              size="sm"
              className={action.className}
              loading={action.loading || (busy && !!action.icon)}
            >
              {action.icon && <action.icon className="h-3.5 w-3.5" aria-hidden="true" />}
              {action.label}
            </Button>
          ))}
          {moreActions}
          {refresh && (
            <Button
              onClick={refresh}
              variant="outline"
              disabled={busy}
              size="sm"
              className="px-2"
              data-tooltip="Refresh"
              aria-label="Refresh data"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', busy ? 'animate-spin' : '')} />
            </Button>
          )}
        </div>
      </div>
      {commandStatus === 'error' && commandSummary && (
        <div className="flex items-start gap-1.5 text-xs text-destructive" role="alert">
          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{commandSummary}</span>
        </div>
      )}
    </div>
  );
}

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
}

export function EmptyState(props: EmptyStateProps) {
  return <UIEmptyState {...props} />;
}

export function LoadingSkeleton({ rows = 5, variant = 'table' }: { rows?: number; variant?: 'table' | 'cards' }) {
  if (variant === 'cards') {
    return <SkeletonCards count={rows} />;
  }
  return <SkeletonTable rows={rows} />;
}

interface ErrorAlertProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorAlert({ message, onRetry }: ErrorAlertProps) {
  return (
    <div
      className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
      role="alert"
    >
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <Button onClick={onRetry} variant="ghost" size="xs" className="hover:text-destructive">
          Retry
        </Button>
      )}
    </div>
  );
}

interface StatusBadgeProps {
  label: string;
  status: 'success' | 'warning' | 'danger' | 'neutral';
}

const statusBadgeStyles: Record<
  StatusBadgeProps['status'],
  { variant: 'success' | 'warning' | 'destructive' | 'outline'; dot?: boolean }
> = {
  success: { variant: 'success', dot: true },
  warning: { variant: 'warning', dot: true },
  danger: { variant: 'destructive', dot: true },
  neutral: { variant: 'outline' },
};

export function StatusBadge({ label, status }: StatusBadgeProps) {
  const cfg = statusBadgeStyles[status];
  return (
    <Badge variant={cfg.variant} dot={cfg.dot}>
      {label}
    </Badge>
  );
}

interface SectionCardProps {
  title?: string;
  icon?: LucideIcon;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function SectionCard({ title, icon: Icon, children, actions, className }: SectionCardProps) {
  return (
    <Card className={className}>
      {(title || actions) && (
        <div className="flex items-center justify-between border-b border-hairline px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-sm font-medium">
            {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground" />}
            {title}
          </div>
          {actions}
        </div>
      )}
      <div className="p-3.5">{children}</div>
    </Card>
  );
}

interface GridItemCardProps {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  onClick?: () => void;
}

export function GridItemCard({ icon, title, subtitle, badge, onClick }: GridItemCardProps) {
  return (
    <Card variant={onClick ? 'interactive' : 'default'} onClick={onClick} className="p-2.5">
      <div className="flex items-center gap-2.5">
        {icon && (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10">{icon}</div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium">{title}</p>
          {subtitle && <p className="truncate text-[10px] text-muted-foreground">{subtitle}</p>}
        </div>
        {badge}
      </div>
    </Card>
  );
}

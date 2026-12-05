import * as React from 'react';
import { cn } from '@/shared/utils';

interface SwitchProps extends Omit<React.ComponentProps<'button'>, 'onChange'> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  size?: 'sm' | 'default';
}

const sizes = {
  sm: { track: 'h-4 w-7', thumb: 'h-3 w-3', translate: 'translate-x-3' },
  default: { track: 'h-5 w-9', thumb: 'h-4 w-4', translate: 'translate-x-4' },
};

function Switch({ checked, onCheckedChange, size = 'default', className, disabled, ...props }: SwitchProps) {
  const s = sizes[size];
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border border-transparent transition-colors duration-200 focus-ring cursor-pointer',
        'disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'bg-primary shadow-[inset_0_1px_2px_rgb(0_0_0/0.15)]'
          : 'bg-muted shadow-[inset_0_1px_2px_rgb(0_0_0/0.08)]',
        s.track,
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          'pointer-events-none block rounded-full bg-card shadow-elevation-1 transition-transform duration-200',
          s.thumb,
          checked ? s.translate : 'translate-x-0.5',
        )}
      />
    </button>
  );
}

export { Switch };

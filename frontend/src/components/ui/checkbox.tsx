import * as React from 'react';
import { cn } from '@/shared/utils';
import { Check } from 'lucide-react';

interface CheckboxProps extends Omit<React.ComponentProps<'button'>, 'onChange'> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  size?: 'sm' | 'default';
}

const sizes = {
  sm: 'h-3.5 w-3.5',
  default: 'h-4 w-4',
};

const iconSizes = {
  sm: 'h-2.5 w-2.5',
  default: 'h-3 w-3',
};

function Checkbox({ checked, onCheckedChange, label, size = 'default', className, disabled, ...props }: CheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'inline-flex items-center gap-2 transition-colors',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        'focus-ring rounded',
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          'flex shrink-0 items-center justify-center rounded border transition-all duration-150',
          sizes[size],
          checked
            ? 'border-primary bg-primary text-primary-foreground shadow-sm'
            : 'border-input bg-background hover:border-primary/50 hover:bg-accent/30',
        )}
      >
        {checked && <Check className={cn(iconSizes[size], 'shrink-0')} strokeWidth={3} />}
      </span>
      {label && <span className="text-sm">{label}</span>}
    </button>
  );
}

export { Checkbox };

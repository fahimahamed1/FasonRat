import * as React from 'react';
import { cn } from '@/shared/utils';
import { Loader2 } from 'lucide-react';

type Variant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link' | 'subtle';
type Size = 'xs' | 'sm' | 'default' | 'lg' | 'icon' | 'icon-sm';

interface ButtonProps extends React.ComponentProps<'button'> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  default:
    'bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/95 ' +
    'shadow-elevation-1 hover:shadow-elevation-2 ' +
    'bg-gradient-to-b from-primary/95 to-primary',
  destructive:
    'bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/95 ' +
    'shadow-elevation-1 hover:shadow-elevation-2 ' +
    'bg-gradient-to-b from-destructive/95 to-destructive',
  outline:
    'border border-hairline bg-card text-foreground hover:bg-accent hover:text-accent-foreground hover:border-primary/30 ' +
    'shadow-elevation-1 hover:shadow-elevation-2',
  secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80 active:bg-secondary/90',
  ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground active:bg-accent/80',
  link: 'text-primary underline-offset-4 hover:underline hover:text-primary/80 px-0 py-0',
  subtle: 'bg-muted/60 text-foreground hover:bg-muted active:bg-muted/80',
};

const sizes: Record<Size, string> = {
  xs: 'h-7 px-2.5 text-xs rounded-md gap-1',
  sm: 'h-8 px-3 text-xs rounded-md gap-1.5',
  default: 'h-9 px-4 text-sm rounded-md gap-2',
  lg: 'h-11 px-6 text-sm rounded-lg gap-2',
  icon: 'h-9 w-9 rounded-md',
  'icon-sm': 'h-8 w-8 rounded-md',
};

function Button({
  className,
  variant = 'default',
  size = 'default',
  type = 'button',
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(
        'relative inline-flex items-center justify-center whitespace-nowrap font-medium select-none',
        'transition-[background-color,border-color,box-shadow,transform,color] duration-150 focus-ring',
        'disabled:pointer-events-none disabled:opacity-50 disabled:saturate-50 cursor-pointer',
        'active:scale-[0.97] hover:active:scale-[0.97] motion-reduce:active:scale-100',
        variant === 'link' && 'active:scale-100',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export { Button };

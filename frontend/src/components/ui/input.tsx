import * as React from 'react';
import { cn } from '@/shared/utils';

interface InputProps extends React.ComponentProps<'input'> {
  error?: boolean;
}

function Input({ className, type = 'text', error = false, ...props }: InputProps) {
  return (
    <input
      type={type}
      className={cn(
        'flex h-9 w-full rounded-md border bg-background px-3 py-1 text-sm transition-[border-color,box-shadow,background-color] duration-150',
        'placeholder:text-muted-foreground/60',
        'hover:border-input/80',
        'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-muted/40',
        'file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground',
        error
          ? 'border-destructive/60 focus-visible:border-destructive focus-visible:ring-destructive/15'
          : 'border-input',
        className,
      )}
      {...props}
    />
  );
}

export { Input };

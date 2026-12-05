import * as React from 'react';
import { cn } from '@/shared/utils';

interface TextareaProps extends React.ComponentProps<'textarea'> {
  error?: boolean;
}

function Textarea({ className, error = false, ...props }: TextareaProps) {
  return (
    <textarea
      className={cn(
        'flex min-h-[80px] w-full rounded-md border bg-background px-3 py-2 text-sm transition-[border-color,box-shadow,background-color] duration-150',
        'placeholder:text-muted-foreground/60',
        'hover:border-input/80',
        'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'resize-y',
        error
          ? 'border-destructive/60 focus-visible:border-destructive focus-visible:ring-destructive/15'
          : 'border-input',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };

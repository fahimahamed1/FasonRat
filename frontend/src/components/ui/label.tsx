import * as React from 'react';
import { cn } from '@/shared/utils';

interface LabelProps extends React.ComponentProps<'label'> {
  hint?: React.ReactNode;
}

function Label({ className, hint, children, ...props }: LabelProps) {
  return (
    <label className={cn('flex items-center justify-between text-sm font-medium leading-none', className)} {...props}>
      <span>{children}</span>
      {hint && <span className="text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

export { Label };

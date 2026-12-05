import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/shared/utils';

interface Option {
  value: string | number;
  label: string;
}

interface SelectProps extends Omit<React.ComponentProps<'select'>, 'children'> {
  options: Option[];
  placeholder?: string;
}

function Select({ className, options, placeholder, value, ...props }: SelectProps) {
  return (
    <div className="relative group">
      <select
        value={value}
        className={cn(
          'flex h-9 w-full appearance-none rounded-md border bg-background px-3 pr-8 text-sm transition-[border-color,box-shadow,background-color] duration-150',
          'hover:border-input/80',
          'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15',
          'disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer',
          'border-input',
          className,
        )}
        {...props}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={String(o.value)} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70 transition-transform duration-200 group-hover:text-foreground" />
    </div>
  );
}

export { Select };

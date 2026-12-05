import * as React from 'react';
import { cn } from '@/shared/utils';
import { Search, X } from 'lucide-react';

interface SearchInputProps extends Omit<React.ComponentProps<'input'>, 'type'> {
  onClear?: () => void;
  containerClassName?: string;
}

function SearchInput({ className, onClear, containerClassName, value, ...props }: SearchInputProps) {
  const hasValue = Boolean(value);
  return (
    <div className={cn('relative', containerClassName)}>
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70"
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        aria-label={props['aria-label'] ?? 'Search'}
        className={cn(
          'flex h-9 w-full rounded-md border bg-background py-1 pl-8 pr-8 text-sm transition-[border-color,box-shadow,background-color] duration-150',
          'placeholder:text-muted-foreground/60',
          'hover:border-input/80',
          'focus-visible:outline-none focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/15',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'border-input',
          className,
        )}
        {...props}
      />
      {hasValue && onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear search"
          className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export { SearchInput };

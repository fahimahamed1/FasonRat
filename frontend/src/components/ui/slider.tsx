import * as React from 'react';
import { cn } from '@/shared/utils';

interface SliderProps extends Omit<React.ComponentProps<'input'>, 'onChange'> {
  onValueChange?: (value: number) => void;
}

function Slider({ className, value, onValueChange, ...props }: SliderProps) {
  const pct =
    value != null
      ? ((Number(value) - Number(props.min || 0)) / (Number(props.max || 100) - Number(props.min || 0))) * 100
      : 0;

  return (
    <input
      type="range"
      value={value}
      onChange={(e) => onValueChange?.(Number(e.target.value))}
      className={cn(
        'h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none transition-[background] focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:shadow-elevation-1 [&::-webkit-slider-thumb]:transition-transform [&::-webkit-slider-thumb]:hover:scale-125 [&::-webkit-slider-thumb]:active:scale-110 [&::-webkit-slider-thumb]:focus-visible:ring-2 [&::-webkit-slider-thumb]:focus-visible:ring-primary/40 [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-background',
        '[&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-background [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:shadow-elevation-1',
        className,
      )}
      style={{
        background: `linear-gradient(to right, var(--color-primary) ${pct}%, var(--color-muted) ${pct}%)`,
      }}
      {...props}
    />
  );
}

export { Slider };

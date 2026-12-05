import * as React from 'react';
import { cn } from '@/shared/utils';

type CardVariant = 'default' | 'glass' | 'inset' | 'interactive';

interface CardProps extends React.ComponentProps<'div'> {
  variant?: CardVariant;
}

const cardVariants: Record<CardVariant, string> = {
  default: 'bg-card border border-hairline shadow-elevation-1',
  glass: 'glass border border-hairline',
  inset: 'bg-inset border border-hairline',
  interactive:
    'bg-card border border-hairline shadow-elevation-1 ' +
    'hover:shadow-elevation-2 hover:border-primary/40 hover:-translate-y-0.5 ' +
    'transition-[box-shadow,border-color,transform,background-color] duration-200 ease-out cursor-pointer ' +
    'active:translate-y-0 active:shadow-elevation-1',
};

const Card = React.forwardRef<HTMLDivElement, CardProps>(function Card(
  { className, variant = 'default', onClick, ...props },
  ref,
) {
  const isInteractive = variant === 'interactive' && typeof onClick === 'function';
  const handleKeyDown = isInteractive
    ? (e: React.KeyboardEvent<HTMLDivElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.(e as unknown as React.MouseEvent<HTMLDivElement>);
        }
      }
    : undefined;

  return (
    <div
      ref={ref}
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : undefined}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={cn(
        'rounded-lg text-card-foreground',
        isInteractive &&
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        cardVariants[variant],
        className,
      )}
      {...props}
    />
  );
});

function CardHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col space-y-1.5 p-5 pb-3', className)} {...props} />;
}

function CardTitle({ className, ...props }: React.ComponentProps<'h3'>) {
  return <h3 className={cn('text-base font-semibold leading-tight tracking-tight', className)} {...props} />;
}

function CardDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return <p className={cn('text-xs text-muted-foreground leading-relaxed', className)} {...props} />;
}

function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('p-5 pt-0', className)} {...props} />;
}

function CardFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex items-center p-5 pt-0', className)} {...props} />;
}

export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent };

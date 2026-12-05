import { Component } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-background p-4"
          role="alert"
          aria-live="assertive"
        >
          <div className="pointer-events-none absolute inset-0 bg-grid bg-grid-fade opacity-40" aria-hidden="true" />
          <div className="pointer-events-none absolute inset-0 bg-radial-glow" aria-hidden="true" />
          <div
            className="pointer-events-none absolute -top-40 right-1/4 h-96 w-96 rounded-full bg-destructive/10 blur-[100px]"
            aria-hidden="true"
          />
          <div className="relative w-full max-w-md text-center animate-scale-in">
            <div className="relative mx-auto mb-6 h-16 w-16" aria-hidden="true">
              <div className="absolute inset-0 rounded-2xl bg-destructive/20 blur-xl animate-pulse-soft" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-hairline bg-card shadow-elevation-2">
                <AlertCircle className="h-8 w-8 text-destructive" />
              </div>
            </div>
            <h2 className="text-xl font-semibold tracking-tight">Page crashed</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Something broke. Refresh to retry, and check the console if it keeps happening.
            </p>
            {this.state.error && import.meta.env.DEV && (
              <pre className="mt-4 max-h-32 overflow-auto rounded-md border border-hairline bg-muted/50 p-3 text-left text-xs text-muted-foreground">
                {this.state.error.message}
              </pre>
            )}
            <Button onClick={() => window.location.reload()} className="mt-6" variant="default" autoFocus>
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Reload Page
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function LoadingSpinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3 animate-in">
        <div className="relative h-8 w-8" aria-hidden="true">
          <div className="absolute inset-0 rounded-full bg-primary/20 blur-md animate-pulse-soft" />
          <RefreshCw className="relative h-8 w-8 animate-spin text-primary" />
        </div>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

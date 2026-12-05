import { Component, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  retryKey: number;
}

export class TabErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, retryKey: 0 };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  handleRetry = () => {
    this.setState((s) => ({ hasError: false, error: null, retryKey: s.retryKey + 1 }));
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex min-h-[50vh] flex-col items-center justify-center p-6 text-center"
          role="alert"
          aria-live="assertive"
        >
          <div className="relative mx-auto mb-4 h-14 w-14" aria-hidden="true">
            <div className="absolute inset-0 rounded-full bg-destructive/20 blur-md" />
            <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-destructive/30 bg-destructive/10">
              <AlertCircle className="h-7 w-7 text-destructive" />
            </div>
          </div>
          <h3 className="text-base font-semibold">Tab failed to load</h3>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            This tab broke, the rest of the workspace still works.
          </p>
          {this.state.error && import.meta.env.DEV && (
            <pre className="mt-3 max-h-32 w-full max-w-md overflow-auto rounded-md border border-hairline bg-muted/50 p-3 text-left text-xs text-muted-foreground">
              {this.state.error.message}
            </pre>
          )}
          <Button onClick={this.handleRetry} variant="outline" size="sm" className="mt-4" autoFocus>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Retry
          </Button>
        </div>
      );
    }
    return <div key={this.state.retryKey}>{this.props.children}</div>;
  }
}

import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Home } from 'lucide-react';

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-background p-4">
      <div className="pointer-events-none absolute inset-0 bg-grid bg-grid-fade opacity-40" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 bg-radial-glow" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-40 left-1/4 h-96 w-96 rounded-full bg-primary/10 blur-[100px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-40 right-1/4 h-96 w-96 rounded-full bg-live/5 blur-[100px]"
        aria-hidden="true"
      />

      <div className="relative w-full max-w-md text-center animate-scale-in">
        <p
          className="bg-gradient-to-br from-primary via-primary to-primary/40 bg-clip-text text-[120px] font-bold leading-none tracking-tighter text-transparent select-none"
          aria-hidden="true"
        >
          404
        </p>
        <h2 className="mt-4 text-xl font-semibold tracking-tight">Page Not Found</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          That page doesn't exist.
        </p>
        <div className="mt-6 flex items-center justify-center gap-2">
          <Button variant="outline" onClick={() => navigate(-1)} autoFocus>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Go Back
          </Button>
          <Button onClick={() => navigate('/')}>
            <Home className="h-4 w-4" aria-hidden="true" /> Dashboard
          </Button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState, useCallback } from 'react';
import QRCode from 'qrcode';
import { Download, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/shared/utils';

interface QRCodeViewProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
  downloadable?: boolean;
  filename?: string;
}

export function QRCodeView({
  value,
  size = 200,
  label,
  className,
  downloadable = true,
  filename = 'qrcode',
}: QRCodeViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!canvasRef.current || !value) return;
    setReady(false);
    QRCode.toCanvas(
      canvasRef.current,
      value,
      {
        width: size,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#000000', light: '#ffffff' },
      },
      (err) => {
        setError(err ? err.message : null);
        setReady(true);
      },
    );
  }, [value, size]);

  const download = useCallback(() => {
    if (!canvasRef.current) return;
    try {
      const url = canvasRef.current.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filename}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {}
  }, [filename]);

  if (!value) return null;

  return (
    <div className={cn('flex flex-col items-center gap-3 animate-in', className)}>
      <div className="relative rounded-xl border border-hairline bg-white p-3 shadow-elevation-2">
        <div className="absolute inset-0 rounded-xl bg-primary/5 blur-md" aria-hidden="true" />
        <canvas ref={canvasRef} width={size} height={size} className="relative block" />
        {!ready && (
          <div
            className="absolute inset-3 flex items-center justify-center bg-white/80 backdrop-blur-sm"
            aria-hidden="true"
          >
            <QrCode className="h-8 w-8 animate-pulse-soft text-muted-foreground/40" />
          </div>
        )}
      </div>
      {label && <p className="max-w-xs break-all text-center text-xs text-muted-foreground">{label}</p>}
      {error && (
        <p className="text-xs text-destructive" role="alert">
          QR error: {error}
        </p>
      )}
      {downloadable && (
        <Button variant="outline" size="sm" onClick={download} className="h-8 text-xs">
          <Download className="h-3 w-3" /> Download PNG
        </Button>
      )}
    </div>
  );
}

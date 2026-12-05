import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload, X, CheckCircle2 } from 'lucide-react';
import { cn } from '@/shared/utils';
import { MAX_ICON_SIZE } from '../types';

const ACCEPTED_MIME = ['image/png', 'image/jpeg', 'image/webp'];
const ACCEPT_ATTR = ACCEPTED_MIME.join(',');

interface IconDropzoneProps {
  file: File | null;
  onChange: (file: File | null) => void;
  disabled?: boolean;
  errorMessage?: string;
}

export function IconDropzone({ file, onChange, disabled, errorMessage }: IconDropzoneProps) {
  const [preview, setPreview] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const processFile = useCallback(
    (incoming: File | null) => {
      if (!incoming) {
        return;
      }
      if (!ACCEPTED_MIME.includes(incoming.type)) {
        setLocalError('Unsupported format. Use PNG, JPG, or WebP.');
        return;
      }
      if (incoming.size > MAX_ICON_SIZE) {
        setLocalError(`Icon too large. Max ${Math.round(MAX_ICON_SIZE / 1024 / 1024)} MB.`);
        return;
      }
      setLocalError(null);
      onChange(incoming);
    },
    [onChange],
  );

  const openPicker = useCallback(() => {
    if (!disabled) inputRef.current?.click();
  }, [disabled]);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    if (disabled) return;
    dragCounterRef.current++;
    setIsDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current--;
    if (dragCounterRef.current === 0) setIsDragging(false);
  };
  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    dragCounterRef.current = 0;
    if (disabled) return;
    processFile(e.dataTransfer.files?.[0] || null);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  };

  return (
    <div className="space-y-1">
      {file && preview ? (
        <div
          className={cn(
            'flex items-center gap-3 rounded-md border bg-muted/30 p-2 animate-in-fast',
            errorMessage ? 'border-destructive/50' : 'border-hairline',
          )}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-hairline bg-muted">
            <img src={preview} alt="" className="h-full w-full object-cover" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-muted-foreground tabular-nums">{(file.size / 1024).toFixed(1)} KB</p>
          </div>
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onChange(null)}
            disabled={disabled}
            aria-label="Remove icon"
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:scale-95"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          onClick={openPicker}
          onKeyDown={handleKeyDown}
          aria-label="Upload icon"
          aria-disabled={disabled || undefined}
          className={cn(
            'group flex cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-dashed px-4 py-3.5 transition-all duration-150',
            disabled && 'cursor-not-allowed opacity-50',
            isDragging
              ? 'border-primary bg-primary/10 scale-[1.01]'
              : errorMessage
                ? 'border-destructive/60'
                : 'border-hairline hover:border-primary/50 hover:bg-accent/30',
          )}
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          <Upload
            className={cn(
              'h-4 w-4 transition-transform duration-200 group-hover:scale-110',
              isDragging ? 'text-primary' : 'text-muted-foreground',
            )}
          />
          <p className="text-sm text-muted-foreground">{isDragging ? 'Drop here' : 'Click or drop image'}</p>
          <span className="ml-1 rounded-full border border-hairline bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            PNG · JPG · WebP
          </span>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}

        onChange={(e) => {
          processFile(e.target.files?.[0] || null);
          e.target.value = '';
        }}
        disabled={disabled}
        className="hidden"
      />

      {(localError || errorMessage) && (
        <p className="text-xs text-destructive animate-in-fast" role="alert">
          {localError || errorMessage}
        </p>
      )}
    </div>
  );
}

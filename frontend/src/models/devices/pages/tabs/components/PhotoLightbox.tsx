import { useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, X, Download, Trash2 } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AuthImage, AuthVideo, downloadAuthFile } from '@/components/AuthMedia';
import { formatBytes } from '@/shared/utils';
import type { ClientFile } from '@/shared/types';

interface PhotoLightboxProps {
  open: boolean;
  files: ClientFile[];
  index: number;
  clientId: string;
  onIndexChange: (i: number) => void;
  onClose: () => void;

  onDelete?: (fileId: number, fileType?: string) => void;
}

function fileUrl(kind: 'photo' | 'video', clientId: string, fileId: number) {
  return kind === 'photo' ? `/api/files/photos/${clientId}/${fileId}` : `/api/files/videos/${clientId}/${fileId}`;
}

export function PhotoLightbox({ open, files, index, clientId, onIndexChange, onClose, onDelete }: PhotoLightboxProps) {
  const file = files[index];
  const isVideo = file?.fileType === 'video';

  const goPrev = useCallback(() => {
    onIndexChange((index - 1 + files.length) % files.length);
  }, [files.length, index, onIndexChange]);

  const goNext = useCallback(() => {
    onIndexChange((index + 1) % files.length);
  }, [files.length, index, onIndexChange]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, goPrev, goNext, onClose]);

  if (!file) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      size="xl"
    >
      <div className="w-full overflow-hidden rounded-xl border border-hairline bg-card shadow-elevation-4 animate-scale-in">
        <div className="flex items-center justify-between border-b border-hairline bg-background/60 px-3 py-2 backdrop-blur-sm">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium">{file.originalName}</p>
            <p className="text-[10px] tabular-nums text-muted-foreground">
              {formatBytes(file.fileSize)} · {index + 1} / {files.length}
              {file.width && file.height ? ` · ${file.width}×${file.height}` : ''}
              {file.durationMs ? ` · ${Math.round(file.durationMs / 1000)}s` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() =>
                downloadAuthFile(fileUrl(isVideo ? 'video' : 'photo', clientId, file.id), file.originalName)
              }
              data-tooltip="Download"
              aria-label="Download"
            >
              <Download className="h-4 w-4" />
            </Button>
            {onDelete && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 hover:bg-destructive/10 hover:text-destructive"
                onClick={() => onDelete(file.id, file.fileType)}
                data-tooltip="Delete"
                aria-label="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onClose}
              data-tooltip="Close (Esc)"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div
          className="relative flex items-center justify-center bg-black"
          style={{ minHeight: '320px', maxHeight: '70vh' }}
        >
          {files.length > 1 && (
            <Button
              variant="ghost"
              size="icon"
              className="absolute left-2 z-10 h-9 w-9 bg-black/40 text-white backdrop-blur-sm transition-all hover:bg-black/60 hover:scale-110 active:scale-95"
              onClick={goPrev}
              aria-label="Previous"
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
          )}
          {isVideo ? (
            <AuthVideo
              src={fileUrl('video', clientId, file.id)}
              className="max-h-[70vh] w-auto max-w-full"
              controls
              autoPlay
              showDuration={false}
            />
          ) : (
            <AuthImage
              src={fileUrl('photo', clientId, file.id)}
              alt={file.originalName}
              className="max-h-[70vh] w-auto max-w-full object-contain animate-in-fast"
            />
          )}
          {files.length > 1 && (
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-2 z-10 h-9 w-9 bg-black/40 text-white backdrop-blur-sm transition-all hover:bg-black/60 hover:scale-110 active:scale-95"
              onClick={goNext}
              aria-label="Next"
            >
              <ChevronRight className="h-5 w-5" />
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

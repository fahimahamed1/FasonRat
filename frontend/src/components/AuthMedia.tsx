import { useAuthMedia, useAuthVideoMeta } from '@/hooks/useAuthMedia';
import { Loader2, ImageIcon, Film, Music } from 'lucide-react';
import { formatDuration } from '@/shared/utils';

export function AuthImage({
  src,
  alt,
  className,
  loading,
}: {
  src: string | null;
  alt: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}) {
  const { url, loading: fetching, error } = useAuthMedia(src);

  if (fetching) {
    return (
      <div className={`flex items-center justify-center bg-muted/50 ${className || ''}`}>
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground/50" />
      </div>
    );
  }
  if (error || !url) {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-muted ${className || ''}`}>
        <ImageIcon className="h-5 w-5 text-muted-foreground/40" />
        <span className="text-[10px] text-muted-foreground">Failed to load</span>
      </div>
    );
  }
  return <img src={url} alt={alt} className={className} loading={loading} />;
}

export function AuthVideo({
  src,
  className,
  controls,
  autoPlay,
  showDuration = true,
}: {
  src: string | null;
  className?: string;
  controls?: boolean;
  autoPlay?: boolean;
  showDuration?: boolean;
}) {
  const { url, loading, error } = useAuthMedia(src);
  const { durationSec, ready } = useAuthVideoMeta(src, url);

  if (loading || !ready) {
    return (
      <div className={`flex items-center justify-center bg-black/80 ${className || ''}`}>
        <Loader2 className="h-6 w-6 animate-spin text-white/60" />
      </div>
    );
  }
  if (error || !url) {
    return (
      <div className={`flex flex-col items-center justify-center gap-1 bg-muted ${className || ''}`}>
        <Film className="h-5 w-5 text-muted-foreground/40" />
        <span className="text-[10px] text-muted-foreground">Failed to load video</span>
      </div>
    );
  }
  return (
    <div className={`relative ${className || ''}`}>
      <video
        src={url}
        className="h-full w-full rounded object-cover"
        controls={controls}
        autoPlay={autoPlay}
        playsInline
        muted={!controls && autoPlay}
      />
      {showDuration && durationSec !== null && (
        <div className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
          {formatDuration(durationSec)}
        </div>
      )}
    </div>
  );
}

export function AuthAudio({ src, className }: { src: string | null; className?: string }) {
  const { url, loading, error } = useAuthMedia(src);

  if (loading) {
    return (
      <div className={`flex items-center justify-center ${className || 'h-9 w-32 sm:w-40'}`}>
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground/50" />
      </div>
    );
  }
  if (error || !url) {
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Music className="h-3 w-3" /> Failed to load
      </span>
    );
  }
  return <audio controls src={url} className={className || 'h-9 w-32 sm:w-40'} />;
}

export async function downloadAuthFile(url: string, filename: string): Promise<boolean> {
  const { fetchAuthBlob } = await import('@/lib/api-client');
  const blob = await fetchAuthBlob(url);
  if (!blob) return false;
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
  return true;
}

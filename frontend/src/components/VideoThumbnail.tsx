import { useState, useEffect } from 'react';
import { Loader2, Video as VideoIcon, Play } from 'lucide-react';
import { useAuthMedia } from '@/hooks/useAuthMedia';
import { formatDuration } from '@/shared/utils';
import { cn } from '@/shared/utils';

export function VideoThumbnail({
  src,
  className,
  onClick,
}: {
  src: string | null;
  className?: string;
  onClick?: () => void;
}) {
  const { url, loading, error } = useAuthMedia(src);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!url) {
      setPosterUrl(null);
      setDurationSec(null);
      setReady(false);
      return;
    }
    let cancelled = false;
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.src = url;

    video.onloadeddata = () => {
      if (cancelled) return;
      const d = video.duration;
      setDurationSec(Number.isFinite(d) && d > 0 ? Math.round(d) : null);
      video.currentTime = Math.min(1, (d || 1) * 0.1);
    };

    video.onseeked = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 320;
        canvas.height = video.videoHeight || 180;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setReady(true);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
        setPosterUrl(dataUrl);
        setReady(true);
      } catch {
        setReady(true);
      }
    };

    video.onerror = () => {
      if (!cancelled) setReady(true);
    };

    return () => {
      cancelled = true;
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
    };
  }, [url]);

  if (loading || (!ready && !error)) {
    return (
      <div className={cn('flex items-center justify-center bg-black/80 animate-in-fast', className)}>
        <Loader2 className="h-5 w-5 animate-spin text-white/60" />
      </div>
    );
  }
  if (error || (!posterUrl && ready)) {
    return (
      <div className={cn('flex items-center justify-center bg-muted', className)}>
        <VideoIcon className="h-5 w-5 text-muted-foreground/40" />
      </div>
    );
  }
  return (
    <div
      className={cn('group relative cursor-pointer', className)}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.();
        }
      }}
    >
      <img
        src={posterUrl || undefined}
        alt=""
        className="h-full w-full rounded object-cover transition-transform duration-300 group-hover:scale-105"
      />
      <div className="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors group-hover:bg-black/40">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 backdrop-blur-sm transition-transform duration-200 group-hover:scale-110">
          <Play className="h-4 w-4 translate-x-0.5 text-white" fill="currentColor" />
        </div>
      </div>
      {durationSec !== null && (
        <div className="absolute bottom-1 right-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
          {formatDuration(durationSec)}
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import { DropdownMenu, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import { useAuthStore } from '@/store/auth';
import { notificationsApi, type UserNotificationItem } from '@/models/notifications/api';
import { timeAgo } from '@/shared/utils';
import { cn } from '@/shared/utils';

const POLL_INTERVAL_MS = 60_000;

export function NotificationsBell() {
  const { isAuthenticated } = useAuthStore();
  const [notifications, setNotifications] = useState<UserNotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const inFlight = useRef(false);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await notificationsApi.list();
      if (res.data?.success) {
        setNotifications(res.data.data?.notifications ?? []);
        setUnread(res.data.data?.unread ?? 0);
      }
    } catch {
      // polling errors are non-fatal; the badge simply stays stale
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    refresh();
    const timer = setInterval(refresh, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isAuthenticated, refresh]);

  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  const handleMarkRead = async (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    setUnread((u) => Math.max(0, u - 1));
    try {
      await notificationsApi.markRead(id);
    } catch {
      refresh();
    }
  };

  const handleMarkAll = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    try {
      await notificationsApi.markAllRead();
    } catch {
      refresh();
    }
  };

  if (!isAuthenticated) return null;

  return (
    <DropdownMenu
      align="end"
      contentClassName="w-80 max-h-[340px] overflow-y-auto p-0"
      trigger={
        <button
          onClick={() => setOpen((v) => !v)}
          className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-hairline bg-card text-foreground transition-colors hover:bg-accent hover:border-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 active:scale-95"
          aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ''}`}
          aria-haspopup="menu"
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {unread > 0 && (
            <span
              className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white"
              aria-hidden="true"
            >
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      }
    >
      <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
        <DropdownMenuLabel>Notifications</DropdownMenuLabel>
        {unread > 0 && (
          <button
            type="button"
            onClick={handleMarkAll}
            className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Mark all read
          </button>
        )}
      </div>
      {notifications.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
          <Inbox className="h-6 w-6 text-muted-foreground/50" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">No notifications yet.</p>
        </div>
      ) : (
        <div className="max-h-[280px] overflow-y-auto">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              role="menuitem"
              onClick={() => {
                if (!n.read) handleMarkRead(n.id);
              }}
              className={cn(
                'flex w-full flex-col items-start gap-0.5 border-b border-hairline/60 px-3 py-2.5 text-left transition-colors last:border-b-0',
                n.read ? 'bg-transparent' : 'bg-primary/5 hover:bg-primary/10',
              )}
              aria-label={`${n.title}. ${n.message}`}
            >
              <span className="flex w-full items-center gap-2">
                {!n.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
                <span
                  className={cn('truncate text-xs', n.read ? 'font-medium text-foreground/80' : 'font-semibold text-foreground')}
                >
                  {n.title}
                </span>
                <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">
                  {timeAgo(new Date(n.createdAt).getTime())}
                </span>
              </span>
              <span className="line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">{n.message}</span>
            </button>
          ))}
        </div>
      )}
    </DropdownMenu>
  );
}

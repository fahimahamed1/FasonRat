import { useState, useEffect, useCallback, useRef } from 'react';
import { configApi, telegramApi, type TelegramStatus, type TelegramLink } from '../api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/components/ui/toast-store';
import { AlertCircle, RefreshCw, Send, Trash2 } from 'lucide-react';
import { getErrorMessage } from '@/shared/utils';

interface TelegramSectionProps {
  canEdit: boolean;
}

export function TelegramSection({ canEdit }: TelegramSectionProps) {
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [enabledLoading, setEnabledLoading] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [savedToken, setSavedToken] = useState('');
  const [tokenSaving, setTokenSaving] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [links, setLinks] = useState<TelegramLink[]>([]);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const tokenTouched = useRef(false);

  const refreshToken = useCallback(async () => {
    try {
      const res = await telegramApi.token();
      if (res.data.success) {
        setSavedToken(res.data.data.token);
        if (!tokenTouched.current) setTokenInput(res.data.data.token);
      }
    } catch {
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setStatusError(null);
    try {
      const res = await telegramApi.status();
      if (res.data.success) {
        setStatus(res.data.data);
        setEnabled(res.data.data.enabled);
        if (res.data.data.tokenSet) await refreshToken();
      }
    } catch (err) {
      setStatusError(getErrorMessage(err, 'Failed to load Telegram status'));
    }
  }, [refreshToken]);

  const pollStatusUntilConnected = useCallback(async () => {
    for (let attempt = 0; attempt < 8; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      try {
        const res = await telegramApi.status();
        if (res.data.success) {
          setStatus(res.data.data);
          if (res.data.data.connected) return;
          if (res.data.data.lastError) return;
        }
      } catch {
        return;
      }
    }
  }, []);

  const refreshLinks = useCallback(async () => {
    try {
      const res = await telegramApi.allLinks();
      if (res.data.success) setLinks(res.data.data.links);
    } catch {
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
    void refreshLinks();
    const timer = setInterval(() => void refreshStatus(), 30_000);
    return () => clearInterval(timer);
  }, [refreshStatus, refreshLinks]);

  const handleToggleEnabled = async (value: boolean) => {
    setEnabledLoading(true);
    setTokenError(null);
    try {
      const res = await configApi.set('telegram.enabled', String(value));
      if (res.data.success) {
        setEnabled(value);
        toast.success(value ? 'Telegram bot enabled' : 'Telegram bot disabled');
        if (value) {
          await pollStatusUntilConnected();
        } else {
          await refreshStatus();
        }
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update Telegram setting'));
    }
    setEnabledLoading(false);
  };

  const handleSaveToken = async () => {
    const value = tokenInput.trim();
    if (!value) return;
    setTokenSaving(true);
    setTokenError(null);
    try {
      const res = await configApi.set('telegram.botToken', value);
      if (res.data.success) {
        tokenTouched.current = false;
        toast.success('Token saved');
        await pollStatusUntilConnected();
      }
    } catch (err) {
      setTokenError(getErrorMessage(err, 'Failed to save token'));
    }
    setTokenSaving(false);
  };

  const handleUnlink = async (id: string) => {
    setUnlinkingId(id);
    try {
      const res = await telegramApi.unlink(id);
      if (res.data.success) {
        toast.success('Telegram chat unlinked');
        await Promise.all([refreshLinks(), refreshStatus()]);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to unlink chat'));
    }
    setUnlinkingId(null);
  };

  const statusBadge = () => {
    if (!status) return <Badge variant="secondary">…</Badge>;
    if (!status.enabled) return <Badge variant="secondary">Disabled</Badge>;
    if (status.connected) return <Badge className="bg-success/15 text-success border-success/30">Connected{status.botUsername ? ` · ${status.botUsername}` : ''}</Badge>;
    if (status.lastError) return <Badge variant="destructive">Error</Badge>;
    if (!status.tokenSet) return <Badge variant="secondary">Awaiting token</Badge>;
    return <Badge variant="secondary">Starting…</Badge>;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Send className="h-4 w-4 text-primary" /> Telegram Bot
        </CardTitle>
        <CardDescription>Manage devices from Telegram</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-md border border-hairline p-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-medium">
              Status {statusBadge()}
            </p>
            {enabled !== false && status && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {status.linkedUsers} linked · expires {status.sessionDays} days
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {status?.connected && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.open(`https://t.me/${status.botUsername?.replace('@', '')}`, '_blank', 'noopener')}
              >
                <Send className="h-3.5 w-3.5" /> Open bot
              </Button>
            )}
            <Button variant="outline" size="icon" onClick={() => void refreshStatus()} aria-label="Refresh status">
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Switch
              checked={enabled === true}
              onCheckedChange={(v) => void handleToggleEnabled(v)}
              disabled={!canEdit || enabledLoading || enabled === null}
            />
          </div>
        </div>

        {statusError && (
          <div
            className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
            role="alert"
            aria-live="assertive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {statusError}
          </div>
        )}

        {enabled !== false && (
          <>
            <div className="space-y-2 rounded-md border border-hairline p-3">
              <p className="text-sm text-muted-foreground">Paste your bot token</p>
              <div className="flex gap-2">
                <Input
                  type="text"
                  placeholder="Token"
                  className="font-mono text-sm"
                  value={tokenInput}
                  onChange={(e) => {
                    tokenTouched.current = true;
                    setTokenInput(e.target.value);
                  }}
                  disabled={!canEdit || tokenSaving}
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button
                  onClick={() => void handleSaveToken()}
                  disabled={!canEdit || tokenSaving || !tokenInput.trim() || tokenInput.trim() === savedToken}
                  loading={tokenSaving}
                >
                  Save
                </Button>
              </div>
              {tokenError && (
                <div
                  className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                  role="alert"
                  aria-live="assertive"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {tokenError}
                </div>
              )}
            </div>

            {status?.lastError && (
              <div
                className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                role="alert"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> Last error: {status.lastError}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-sm font-medium">Linked chats</p>
              {links.length === 0 ? (
                <p className="text-xs text-muted-foreground">No chats linked yet.</p>
              ) : (
                <div className="space-y-2">
                  {links.map((link) => (
                    <div key={link.id} className="flex items-center justify-between gap-3 rounded-md border border-hairline p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {link.telegramUsername ? `@${link.telegramUsername}` : `Chat ${link.chatId}`}
                          {link.pushEnabled && <Badge variant="outline" className="ml-2">push</Badge>}
                        </p>
                        <p className="text-xs text-muted-foreground">Linked {new Date(link.linkedAt).toLocaleString()}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleUnlink(link.id)}
                        disabled={unlinkingId === link.id}
                        loading={unlinkingId === link.id}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Unlink
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

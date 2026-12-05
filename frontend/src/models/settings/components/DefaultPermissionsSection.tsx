import { useState, useEffect, useCallback } from 'react';
import { defaultPermissionsApi } from '../api';
import type { Permission } from '@/shared/types';
import { PERMISSION_GROUPS } from '@/shared/types';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/components/ui/toast-store';
import { AlertCircle, Check, ShieldCheck, ChevronDown } from 'lucide-react';
import { cn, getErrorMessage } from '@/shared/utils';

interface DefaultPermissionsSectionProps {
  canEdit: boolean;
}

type Group = (typeof PERMISSION_GROUPS)[number];

export function DefaultPermissionsSection({ canEdit }: DefaultPermissionsSectionProps) {
  const [open, setOpen] = useState(false);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [saved, setSaved] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    defaultPermissionsApi
      .get()
      .then((res) => {
        if (res.data.success) {
          setPermissions(res.data.data.permissions);
          setSaved(res.data.data.permissions);
        }
      })
      .catch((err: unknown) => setError(getErrorMessage(err, 'Failed to load default permissions')))
      .finally(() => setLoading(false));
  }, []);

  const toggle = useCallback((key: Permission) => {
    setPermissions((prev) => (prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]));
  }, []);

  const toggleGroup = useCallback((group: Group) => {
    const keys = group.permissions.map((p) => p.key);
    setPermissions((prev) => {
      const allOn = keys.every((k) => prev.includes(k));
      return allOn ? prev.filter((p) => !keys.includes(p)) : Array.from(new Set([...prev, ...keys]));
    });
  }, []);

  const dirty =
    !loading && [...permissions].sort().join(',') !== [...saved].sort().join(',');

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await defaultPermissionsApi.set(permissions);
      if (res.data.success) {
        setSaved(res.data.data.permissions);
        setPermissions(res.data.data.permissions);
        toast.success('Default permissions saved');
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to save default permissions'));
    }
    setSaving(false);
  };

  return (
    <Card>
      <CardHeader className="p-5 pb-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="flex w-full items-center justify-between gap-2 rounded-md text-left"
        >
          <span className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="text-base font-semibold leading-tight tracking-tight">Default Permissions</span>
          </span>
          <span className="flex items-center gap-2">
            {!loading && <Badge variant="outline">{saved.length} granted</Badge>}
            <ChevronDown
              className={cn('h-4 w-4 text-muted-foreground transition-transform duration-200', open && 'rotate-180')}
              aria-hidden="true"
            />
          </span>
        </button>
        <p className="text-xs text-muted-foreground leading-relaxed">Default permissions for new users</p>
      </CardHeader>
      {open && (
        <CardContent className="space-y-4">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (
            <div className="space-y-4">
              {PERMISSION_GROUPS.map((group) => {
                const keys = group.permissions.map((p) => p.key);
                const enabledCount = keys.filter((k) => permissions.includes(k)).length;
                return (
                  <div key={group.label} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-2 text-sm font-medium">
                        {group.label}
                        <Badge variant="outline">
                          {enabledCount}/{keys.length}
                        </Badge>
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => toggleGroup(group)}
                        disabled={!canEdit || saving}
                      >
                        {enabledCount === keys.length ? 'Clear all' : 'Select all'}
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {group.permissions.map((perm) => {
                        const isEnabled = permissions.includes(perm.key);
                        return (
                          <button
                            key={perm.key}
                            type="button"
                            onClick={() => toggle(perm.key)}
                            disabled={!canEdit || saving}
                            className={cn(
                              'group flex w-full items-start gap-2.5 rounded-md border p-2.5 text-left transition-all duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60',
                              isEnabled
                                ? 'border-primary/40 bg-primary/5 shadow-elevation-1'
                                : 'border-hairline hover:border-primary/30 hover:bg-accent/50',
                            )}
                          >
                            <div
                              className={cn(
                                'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-all duration-150',
                                isEnabled
                                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                                  : 'border-muted-foreground/30 group-hover:border-primary/50',
                              )}
                            >
                              {isEnabled && <Check className="h-3 w-3" strokeWidth={3} />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium">{perm.label}</p>
                              <p className="mt-0.5 text-[11px] text-muted-foreground">{perm.description}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {error && (
            <div
              className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
              role="alert"
              aria-live="assertive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {error}
            </div>
          )}

          <div className="flex justify-end">
            <Button onClick={() => void handleSave()} disabled={!canEdit || saving || !dirty} loading={saving}>
              Save
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  );
}

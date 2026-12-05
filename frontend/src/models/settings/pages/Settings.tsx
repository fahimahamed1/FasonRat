import { useState, useEffect, useRef } from 'react';
import { authApi } from '@/models/auth/api';
import { configApi } from '@/models/settings/api';
import { useAuthStore } from '@/store/auth';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { EmptyState } from '@/components/ui/empty-state';
import { QRCodeView } from '@/components/QRCodeView';
import { toast } from '@/components/ui/toast-store';
import {
  Save,
  AlertCircle,
  CheckCircle,
  User,
  Lock,
  ShieldCheck,
  Shield,
  KeyRound,
  RefreshCw,
  Eye,
  EyeOff,
  Monitor,
  Trash2,
  Copy,
  AlertTriangle,
  Wrench,
  UserPlus,
  Send,
} from 'lucide-react';
import { copyToClipboard, cn, getErrorMessage } from '@/shared/utils';
import { TelegramSection } from '@/models/settings/components/TelegramSection';
import { SubscriptionSection } from '@/models/settings/components/SubscriptionSection';
import { DefaultPermissionsSection } from '@/models/settings/components/DefaultPermissionsSection';
import { CreditCard } from 'lucide-react';
interface SessionInfo {
  id: string;
  userId: string;
  username: string;
  ip: string;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

type Section = 'profile' | 'security' | 'sessions' | 'device' | 'server' | 'registration' | 'telegram' | 'subscription';

export default function SettingsPage() {
  const { user, checkAuth, hasPermission } = useAuthStore();
  const canViewSettings = hasPermission('settings:view');
  const canEditSettings = hasPermission('settings:edit');
  const canManagePayments = hasPermission('payments:manage');

  const [profileUsername, setProfileUsername] = useState(user?.username || '');
  const [profileEmail, setProfileEmail] = useState(user?.email || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileInfo, setProfileInfo] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  const [deviceSecret, setDeviceSecret] = useState<string | null>(null);
  const [deviceSecretLoaded, setDeviceSecretLoaded] = useState(false);
  const [deviceSecretFetchError, setDeviceSecretFetchError] = useState<string | null>(null);
  const [secretInput, setSecretInput] = useState('');
  const [secretVisible, setSecretVisible] = useState(false);
  const [secretRegenerating, setSecretRegenerating] = useState(false);
  const [secretSaving, setSecretSaving] = useState(false);
  const [secretError, setSecretError] = useState<string | null>(null);
  const [secretSuccess, setSecretSuccess] = useState<string | null>(null);
  const [secretCopied, setSecretCopied] = useState(false);
  const [regenDialogOpen, setRegenDialogOpen] = useState(false);
  const [revokeSessionId, setRevokeSessionId] = useState<string | null>(null);
  const secretTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [showServerUrl, setShowServerUrl] = useState(true);
  const [builderSettingsLoading, setBuilderSettingsLoading] = useState(false);
  const [builderSettingsError, setBuilderSettingsError] = useState<string | null>(null);

  const [allowRegistration, setAllowRegistration] = useState<boolean | null>(null);
  const [registrationLoading, setRegistrationLoading] = useState(false);
  const [registrationError, setRegistrationError] = useState<string | null>(null);

  const trimmedSecretInput = secretInput.trim();
  const secretDirty = trimmedSecretInput.length >= 8 && trimmedSecretInput !== (deviceSecret || '');

  const profileDirty = profileUsername.trim() !== (user?.username || '') || profileEmail.trim() !== (user?.email || '');

  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const profileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const passwordTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [section, setSection] = useState<Section>('profile');

  useEffect(() => {
    if (profileSuccess) toast.success('Profile updated', 'Your account information has been saved.');
  }, [profileSuccess]);

  useEffect(() => {
    if (passwordSuccess) toast.success('Password changed', 'Your new password is now active.');
  }, [passwordSuccess]);

  useEffect(() => {
    if (secretSuccess) toast.success('Secret updated', secretSuccess);
  }, [secretSuccess]);

  useEffect(() => {
    return () => {
      if (profileTimerRef.current) clearTimeout(profileTimerRef.current);
      if (passwordTimerRef.current) clearTimeout(passwordTimerRef.current);
      if (secretTimerRef.current) clearTimeout(secretTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    configApi
      .getDeviceSecret()
      .then((res) => {
        if (cancelled) return;
        if (res.data.success) {
          const s = res.data.data?.deviceSecret || null;
          setDeviceSecret(s);
          setSecretInput(s || '');
          setDeviceSecretLoaded(true);
        } else {
          setDeviceSecretFetchError(res.data.error || 'Failed to load device secret');
          setDeviceSecretLoaded(true);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setDeviceSecretFetchError(getErrorMessage(err, 'Failed to load device secret'));
        setDeviceSecretLoaded(true);
      });

    if (!canViewSettings) return;
    configApi
      .get()
      .then((res) => {
        if (cancelled) return;
        if (res.data.success) {
          setShowServerUrl(res.data.data?.build?.showServerUrl !== false);
          const security = res.data.data?.security;
          if (security && typeof security.allowRegistration === 'boolean') {
            setAllowRegistration(security.allowRegistration);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canViewSettings]);

  const handleToggleShowServerUrl = async (value: boolean) => {
    setShowServerUrl(value);
    setBuilderSettingsLoading(true);
    setBuilderSettingsError(null);
    try {
      const res = await configApi.set('build.showServerUrl', String(value));
      if (!res.data.success) {
        setShowServerUrl(!value);
        setBuilderSettingsError(res.data.error || 'Failed to update setting');
      }
    } catch (err: unknown) {
      setShowServerUrl(!value);
      setBuilderSettingsError(getErrorMessage(err, 'Failed to update setting'));
    }
    setBuilderSettingsLoading(false);
  };

  const handleToggleAllowRegistration = async (value: boolean) => {
    setAllowRegistration(value);
    setRegistrationLoading(true);
    setRegistrationError(null);
    try {
      const res = await configApi.set('security.allowRegistration', String(value));
      if (!res.data.success) {
        setAllowRegistration(!value);
        setRegistrationError(res.data.error || 'Failed to update setting');
      }
    } catch (err: unknown) {
      setAllowRegistration(!value);
      setRegistrationError(getErrorMessage(err, 'Failed to update setting'));
    }
    setRegistrationLoading(false);
  };

  const handleCopySecret = async () => {
    const val = secretInput || deviceSecret;
    if (!val) return;
    const ok = await copyToClipboard(val);
    if (ok) {
      setSecretCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setSecretCopied(false), 2000);
    } else {
      setSecretError('Copy failed. Select and copy manually.');
      if (secretTimerRef.current) clearTimeout(secretTimerRef.current);
      secretTimerRef.current = setTimeout(() => setSecretError(null), 4000);
    }
  };

  const handleSaveDeviceSecret = async () => {
    const value = secretInput.trim();
    if (!value) {
      setSecretError('Secret cannot be empty');
      return;
    }
    if (value.length < 8) {
      setSecretError('Secret must be at least 8 characters');
      return;
    }
    if (/[\r\n=]/.test(value)) {
      setSecretError('Secret must not contain newlines or "=" characters');
      return;
    }
    setSecretSaving(true);
    setSecretError(null);
    setSecretSuccess(null);
    try {
      const res = await configApi.setDeviceSecret(value);
      if (res.data.success) {
        setDeviceSecret(res.data.data.deviceSecret);
        setSecretInput(res.data.data.deviceSecret);
        setSecretSuccess('Secret saved. Rebuild your APK to embed the new value.');
        if (secretTimerRef.current) clearTimeout(secretTimerRef.current);
        secretTimerRef.current = setTimeout(() => setSecretSuccess(null), 6000);
      } else {
        setSecretError(res.data.error || 'Failed to save secret');
      }
    } catch (err: unknown) {
      setSecretError(getErrorMessage(err, 'Failed to save secret'));
    }
    setSecretSaving(false);
  };

  const handleRegenerateDeviceSecret = async () => {
    setRegenDialogOpen(false);
    setSecretRegenerating(true);
    setSecretError(null);
    setSecretSuccess(null);
    try {
      const res = await configApi.regenerateDeviceSecret();
      if (res.data.success) {
        setDeviceSecret(res.data.data.deviceSecret);
        setSecretInput(res.data.data.deviceSecret);
        setSecretSuccess('Secret rotated. Rebuild your APK to use the new one.');
        if (secretTimerRef.current) clearTimeout(secretTimerRef.current);
        secretTimerRef.current = setTimeout(() => setSecretSuccess(null), 6000);
      } else {
        setSecretError(res.data.error || 'Failed to regenerate secret');
      }
    } catch (err: unknown) {
      setSecretError(getErrorMessage(err, 'Failed to regenerate secret'));
    }
    setSecretRegenerating(false);
  };

  const fetchSessions = async () => {
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const res = await authApi.sessions();
      if (res.data.success) {
        setSessions(Array.isArray(res.data.data) ? res.data.data : []);
      } else {
        setSessionsError(res.data.error || 'Failed to load sessions');
      }
    } catch (err: unknown) {
      setSessionsError(getErrorMessage(err, 'Failed to load sessions'));
    }
    setSessionsLoading(false);
  };

  const handleRevokeSession = async (id: string) => {
    setSessionsError(null);
    setRevokingId(id);
    try {
      const res = await authApi.revokeSession(id);
      if (res.data.success) {
        setSessions((prev) => prev.filter((s) => s.id !== id));
        toast.success('Session revoked', 'That device has been signed out.');
      } else {
        setSessionsError(res.data.error || 'Failed to revoke session');
      }
    } catch (err: unknown) {
      setSessionsError(getErrorMessage(err, 'Failed to revoke session'));
    }
    setRevokingId(null);
  };

  const handleRevokeClick = (id: string) => {
    setRevokeSessionId(id);
  };
  const handleRevokeConfirm = async () => {
    if (!revokeSessionId) return;
    await handleRevokeSession(revokeSessionId);
    setRevokeSessionId(null);
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  const seededProfileRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user) return;
    if (seededProfileRef.current === user.id) return;
    seededProfileRef.current = user.id;
    setProfileUsername(user.username);
    setProfileEmail(user.email || '');
  }, [user]);

  const handleProfileSave = async () => {
    setProfileSaving(true);
    setProfileError(null);
    setProfileSuccess(false);
    try {
      const trimmedUsername = profileUsername.trim();
      const trimmedEmail = profileEmail.trim();

      if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setProfileError('Enter a valid email address');
        setProfileSaving(false);
        return;
      }

      const updates: { username?: string; email?: string } = {};
      if (trimmedUsername !== (user?.username || '')) updates.username = trimmedUsername;
      if (trimmedEmail !== (user?.email || '')) updates.email = trimmedEmail;
      if (Object.keys(updates).length === 0) {
        setProfileError(null);
        setProfileInfo('No changes to save.');
        if (profileTimerRef.current) clearTimeout(profileTimerRef.current);
        profileTimerRef.current = setTimeout(() => setProfileInfo(null), 3000);
      } else {
        const res = await authApi.updateProfile(updates);
        if (res.data.success) {
          await checkAuth();
          setProfileSuccess(true);
          if (profileTimerRef.current) clearTimeout(profileTimerRef.current);
          profileTimerRef.current = setTimeout(() => setProfileSuccess(false), 3000);
        } else {
          setProfileError(res.data.error || 'Failed to update profile');
        }
      }
    } catch (err: unknown) {
      setProfileError(getErrorMessage(err, 'Failed to update profile'));
    }
    setProfileSaving(false);
  };

  const handlePasswordChange = async () => {
    if (newPassword !== confirmNewPassword) {
      setPasswordError('Passwords do not match');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters');
      return;
    }
    setPasswordSaving(true);
    setPasswordError(null);
    setPasswordSuccess(false);
    try {
      const res = await authApi.changePassword(currentPassword, newPassword);
      if (res.data.success) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setPasswordSuccess(true);

        toast.success('Password changed', 'Other devices may have been signed out.');
        if (passwordTimerRef.current) clearTimeout(passwordTimerRef.current);
        passwordTimerRef.current = setTimeout(() => setPasswordSuccess(false), 3000);
      } else {
        setPasswordError(res.data.error || 'Failed to change password');
      }
    } catch (err: unknown) {
      const axErr = err as { response?: { status?: number; data?: { error?: string } } };
      if (axErr?.response?.status === 429) {
        setPasswordError(axErr.response.data?.error || 'Too many attempts, try again later.');
      } else {
        setPasswordError(getErrorMessage(err, 'Failed to change password'));
      }
    }
    setPasswordSaving(false);
  };

  const navItems: { key: Section; label: string; icon: typeof User; description: string; adminOnly?: boolean }[] = [
    { key: 'profile', label: 'Profile', icon: User, description: 'Username and email' },
    { key: 'security', label: 'Security', icon: Lock, description: 'Change password' },
    { key: 'sessions', label: 'Sessions', icon: Monitor, description: 'Active devices' },
    { key: 'device', label: 'Device Secret', icon: KeyRound, description: 'APK authentication' },
    { key: 'server', label: 'Builder', icon: Wrench, description: 'APK builder config', adminOnly: true },
    { key: 'registration', label: 'Registration', icon: UserPlus, description: 'Sign-up and default permissions', adminOnly: true },
    { key: 'telegram', label: 'Telegram', icon: Send, description: 'Bot configuration', adminOnly: true },
    { key: 'subscription', label: 'Subscription', icon: CreditCard, description: 'Plans, trial and crypto payments' },
  ];

  const visibleNav = navItems
    .filter((n) => !n.adminOnly || canViewSettings)
    .filter((n) => n.key !== 'subscription' || canManagePayments);

  return (
    <div className="space-y-6 animate-in">
      <div className="space-y-1">
        <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
            <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
            <Wrench className="relative h-4.5 w-4.5 text-primary" aria-hidden="true" />
          </div>
          Settings
        </h1>
        <p className="text-sm text-muted-foreground">Manage your account, security, and device authentication.</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" aria-label="Settings sections">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex shrink-0 items-center gap-2.5 rounded-md border px-3 py-2 text-left transition-all duration-150 ease-out lg:w-full active:scale-[0.98]',
                  active
                    ? 'border-primary/30 bg-primary/5 text-foreground shadow-elevation-1'
                    : 'border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground hover:border-hairline',
                )}
              >
                <div
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-all duration-150 group-hover:scale-110',
                    active ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <div className="hidden min-w-0 lg:block">
                  <p className="text-sm font-medium leading-tight">{item.label}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{item.description}</p>
                </div>
                <span className="lg:hidden text-sm font-medium">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-4">
          {section === 'profile' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <User className="h-4 w-4 text-primary" /> Profile
                </CardTitle>
                <CardDescription>Update your account information.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {profileError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                    role="alert"
                    aria-live="assertive"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {profileError}
                  </div>
                )}
                {profileInfo && !profileError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-primary/20 bg-primary/5 p-3 text-sm text-foreground/80"
                    role="status"
                    aria-live="polite"
                  >
                    <CheckCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> {profileInfo}
                  </div>
                )}
                {profileSuccess && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-success/20 bg-success/10 p-3 text-sm text-success"
                    role="status"
                    aria-live="polite"
                  >
                    <CheckCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> Profile updated.
                  </div>
                )}

                <div className="flex items-center gap-3">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xl font-semibold text-primary">
                    {(profileUsername || user?.username || 'U')[0]?.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{profileUsername || user?.username}</p>
                    <p className="text-xs text-muted-foreground">{profileEmail || user?.email || 'No email'}</p>
                    <Badge variant={user?.role === 'admin' ? 'default' : 'secondary'} className="mt-1 gap-1">
                      {user?.role === 'admin' ? <ShieldCheck className="h-3 w-3" /> : <Shield className="h-3 w-3" />}
                      {user?.role === 'admin' ? 'Administrator' : 'User'}
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="profile-username">Username</Label>
                    <Input
                      id="profile-username"
                      type="text"
                      value={profileUsername}
                      onChange={(e) => setProfileUsername(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="profile-email">Email</Label>
                    <Input
                      id="profile-email"
                      type="email"
                      value={profileEmail}
                      onChange={(e) => setProfileEmail(e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end">
                  <Button onClick={handleProfileSave} disabled={profileSaving || !profileDirty} loading={profileSaving}>
                    <Save className="h-4 w-4" /> Save Profile
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {section === 'security' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-4 w-4 text-primary" /> Change Password
                </CardTitle>
                <CardDescription>Update your account password.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {passwordError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                    role="alert"
                    aria-live="assertive"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {passwordError}
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="current-password">Current Password</Label>
                  <Input
                    id="current-password"
                    type="password"
                    placeholder="Current password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="new-password">New Password</Label>
                    <Input
                      id="new-password"
                      type="password"
                      placeholder="New password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      error={!!newPassword && newPassword.length < 8}
                    />
                    {!!newPassword && newPassword.length < 8 && (
                      <p className="text-xs text-warning">Must be at least 8 characters.</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirm-new-password">Confirm New Password</Label>
                    <Input
                      id="confirm-new-password"
                      type="password"
                      placeholder="Confirm new password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      error={!!confirmNewPassword && newPassword !== confirmNewPassword}
                    />
                    {!!confirmNewPassword && newPassword !== confirmNewPassword && (
                      <p className="text-xs text-destructive">Passwords do not match.</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-end">
                  <Button
                    onClick={handlePasswordChange}
                    disabled={passwordSaving || !currentPassword || !newPassword || !confirmNewPassword}
                    loading={passwordSaving}
                  >
                    <Lock className="h-4 w-4" /> Change Password
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {section === 'sessions' && (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Monitor className="h-4 w-4 text-primary" /> Active Sessions
                    </CardTitle>
                    <CardDescription>
                      Devices signed in to your account
                    </CardDescription>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={fetchSessions}
                    disabled={sessionsLoading}
                    loading={sessionsLoading}
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Refresh
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {sessionsError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                    role="alert"
                    aria-live="assertive"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {sessionsError}
                  </div>
                )}

                {sessionsLoading ? (
                  <p className="text-sm text-muted-foreground">Loading sessions...</p>
                ) : sessions.length === 0 ? (
                  <EmptyState
                    icon={Monitor}
                    title="No active sessions"
                    description="You are not logged in on any other device."
                    size="sm"
                  />
                ) : (
                  <div className="space-y-2">
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className={cn(
                          'flex items-center gap-3 rounded-md border p-3 transition-colors',
                          s.isCurrent ? 'border-primary/30 bg-primary/5' : 'border-hairline bg-card/50',
                        )}
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted">
                          <Monitor className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-medium">{s.username || `User #${s.userId}`}</span>
                            {s.isCurrent && (
                              <Badge variant="live" dot className="text-[10px]">
                                This device
                              </Badge>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span>
                              IP: <span className="font-mono">{s.ip || 'unknown'}</span>
                            </span>
                            {s.userAgent && (
                              <span className="truncate" title={s.userAgent}>
                                Device: <span className="text-foreground/70">{summarizeUserAgent(s.userAgent)}</span>
                              </span>
                            )}
                            <span>
                              Started: <span className="tabular-nums">{new Date(s.createdAt).toLocaleString()}</span>
                            </span>
                            <span>
                              Expires: <span className="tabular-nums">{new Date(s.expiresAt).toLocaleString()}</span>
                            </span>
                          </div>
                        </div>
                        {!s.isCurrent && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRevokeClick(s.id)}
                            disabled={revokingId === s.id}
                            loading={revokingId === s.id}
                            className="shrink-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Revoke
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {section === 'device' && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-primary" /> Device Authentication
                </CardTitle>
                <CardDescription>
                  Your device secret, baked into every APK you build.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-md border border-hairline bg-inset/30 p-3">
                  <div className="flex items-center gap-2">
                    <Shield className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">Status</span>
                  </div>
                  {deviceSecret ? (
                    <Badge variant="success" dot>
                      Active
                    </Badge>
                  ) : (
                    <Badge variant="offline" dot>
                      Not generated
                    </Badge>
                  )}
                </div>

                {secretError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                    role="alert"
                    aria-live="assertive"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {secretError}
                  </div>
                )}
                {deviceSecretFetchError && !deviceSecret && !secretError && (
                  <div
                    className="flex items-start gap-2 rounded-md border border-warning/20 bg-warning/10 p-3 text-sm text-warning"
                    role="alert"
                    aria-live="assertive"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="flex-1">
                      <p className="font-medium">Couldn't load the current secret.</p>
                      <p className="mt-0.5 text-xs">
                        Refresh the page before changing anything here. A new secret would break devices built with the old one.
                      </p>
                    </div>
                  </div>
                )}
                {secretSuccess && !secretError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-success/20 bg-success/10 p-3 text-sm text-success"
                    role="status"
                    aria-live="polite"
                  >
                    <CheckCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {secretSuccess}
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="device-secret">Secret</Label>
                  <div className="flex gap-2">
                    <Input
                      id="device-secret"
                      type={secretVisible ? 'text' : 'password'}
                      value={secretInput}
                      placeholder={deviceSecret ? '' : 'Min 8 characters'}
                      onChange={(e) => {
                        setSecretInput(e.target.value);
                        setSecretError(null);
                        setSecretSuccess(null);
                      }}
                      className="font-mono text-sm"
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={!!secretError || undefined}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setSecretVisible(!secretVisible)}

                      disabled={secretRegenerating || secretSaving || !(secretInput || deviceSecret)}
                      data-tooltip={secretVisible ? 'Hide secret' : 'Show secret'}
                      aria-label={secretVisible ? 'Hide secret' : 'Show secret'}
                    >
                      {secretVisible ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={handleCopySecret}
                      disabled={secretRegenerating || secretSaving || !(secretInput || deviceSecret)}
                      data-tooltip={secretCopied ? 'Copied!' : 'Copy to clipboard'}

                      aria-label={secretCopied ? 'Copied' : 'Copy to clipboard'}
                    >
                      {secretCopied ? (
                        <CheckCircle className="h-4 w-4 text-success" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {deviceSecret
                      ? 'Edit and save, or generate a new one.'
                      : 'Type a secret (min 8 chars) and save, or hit Generate.'}
                  </p>
                </div>

                {}
                {deviceSecret && secretVisible && (
                  <div className="rounded-md border border-hairline bg-inset/30 p-4">
                    <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      QR code (current secret)
                    </p>
                    <div className="flex justify-center">
                      <QRCodeView value={deviceSecret} size={192} />
                    </div>
                    <p className="mt-3 text-[11px] text-muted-foreground">
                      Any tool that takes a raw secret works. Whoever scans this gets device access, keep it private.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    onClick={handleSaveDeviceSecret}
                    disabled={secretSaving || secretRegenerating || !secretDirty}
                    loading={secretSaving}
                  >
                    <Save className="h-4 w-4" aria-hidden="true" /> Save Secret
                  </Button>
                  <Button
                    type="button"

                    variant={deviceSecret ? 'destructive' : 'default'}
                    onClick={() => setRegenDialogOpen(true)}

                    disabled={secretRegenerating || secretSaving || !deviceSecretLoaded}
                    loading={secretRegenerating}
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    {deviceSecret ? 'Regenerate' : 'Generate'}
                  </Button>
                  {(secretDirty || (deviceSecret && secretInput !== deviceSecret)) && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setSecretInput(deviceSecret || '');
                        setSecretError(null);
                        setSecretSuccess(null);
                      }}
                      disabled={secretSaving || secretRegenerating}
                    >
                      Reset
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {section === 'server' && canViewSettings && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wrench className="h-4 w-4 text-primary" /> Builder Settings
                </CardTitle>
                <CardDescription>Control what's visible on the APK Builder page.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-md border border-hairline p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Show Server URL</p>
                  </div>
                  <Switch
                    checked={showServerUrl}
                    onCheckedChange={handleToggleShowServerUrl}
                    disabled={!canEditSettings || builderSettingsLoading}
                  />
                </div>
                {!canEditSettings && (
                  <p className="text-xs text-muted-foreground">
                    You need the{' '}
                    <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">settings:edit</code> permission
                    to change this setting.
                  </p>
                )}
                {builderSettingsError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                    role="alert"
                    aria-live="assertive"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {builderSettingsError}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {section === 'registration' && canViewSettings && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-primary" /> Registration
                </CardTitle>
                <CardDescription>Control whether new users can create accounts on their own.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-3 rounded-md border border-hairline p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Allow public registration</p>
                  </div>
                  <Switch
                    checked={allowRegistration === true}
                    onCheckedChange={handleToggleAllowRegistration}
                    disabled={!canEditSettings || registrationLoading || allowRegistration === null}
                  />
                </div>
                {registrationError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                    role="alert"
                    aria-live="assertive"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {registrationError}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {section === 'registration' && canViewSettings && <DefaultPermissionsSection canEdit={canEditSettings} />}

          {section === 'telegram' && canViewSettings && <TelegramSection canEdit={canEditSettings} />}

          {section === 'subscription' && canManagePayments && <SubscriptionSection />}
        </div>
      </div>

      <Dialog open={regenDialogOpen} onOpenChange={setRegenDialogOpen} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning" />
              {deviceSecret ? 'Regenerate Device Secret?' : 'Generate Device Secret?'}
            </DialogTitle>
            <DialogDescription>
              {deviceSecret
                ? 'Replaces current secret. Existing APKs stop working and must be rebuilt.'
                : 'A new random secret will be created and embedded into APKs you build. Devices already connected will keep working until they reconnect.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRegenDialogOpen(false)} disabled={secretRegenerating}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleRegenerateDeviceSecret} loading={secretRegenerating}>
              <RefreshCw className="h-3.5 w-3.5" />
              {deviceSecret ? 'Regenerate' : 'Generate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!revokeSessionId}
        onOpenChange={(o) => {
          if (!o) setRevokeSessionId(null);
        }}
        size="sm"
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
              Revoke session?
            </DialogTitle>
            <DialogDescription>
              That device gets signed out right away and has to log in again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRevokeSessionId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleRevokeConfirm}
              loading={!!revokingId}
              disabled={!!revokingId}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Revoke
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function summarizeUserAgent(ua: string): string {
  const lower = ua.toLowerCase();
  let browser = 'Unknown browser';
  if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('chrome/') && !lower.includes('chromium')) browser = 'Chrome';
  else if (lower.includes('firefox/')) browser = 'Firefox';
  else if (lower.includes('safari/') && !lower.includes('chrome')) browser = 'Safari';
  else if (lower.includes('opera/') || lower.includes('opr/')) browser = 'Opera';

  let os = '';
  if (lower.includes('windows')) os = 'Windows';
  else if (lower.includes('mac os') || lower.includes('macos')) os = 'macOS';
  else if (lower.includes('android')) os = 'Android';
  else if (lower.includes('iphone') || lower.includes('ipad') || lower.includes('ios')) os = 'iOS';
  else if (lower.includes('linux')) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

import { useEffect, useState, useRef, useMemo } from 'react';
import { usersApi } from '@/models/users/api';
import { useAuthStore } from '@/store/auth';
import type { UserItem, UserRole, Permission, UserSubscriptionAdminView } from '@/shared/types';
import { PERMISSION_GROUPS, ALL_PERMISSIONS, DEFAULT_USER_PERMISSIONS } from '@/shared/types';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogFooter,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonCards } from '@/components/ui/skeleton';
import { SearchInput } from '@/components/ui/search-input';
import { toast } from '@/components/ui/toast-store';
import {
  Users as UsersIcon,
  Plus,
  Trash2,
  Check,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
  Shield,
  RefreshCw,
  Lock,
  Mail,
  Clock,
  Key,
  Copy,
  Eye,
  EyeOff,
  Save,
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  CreditCard,
} from 'lucide-react';
import { formatDate, copyToClipboard, cn, getErrorMessage } from '@/shared/utils';
import { useConfirm } from '@/components/ConfirmDialog';
import { LoadMoreButton } from '@/components/ui/load-more-button';

type UserSortKey = 'username' | 'role' | 'lastLogin';

function UserSortIcon({ col, sortKey, sortDir }: { col: UserSortKey; sortKey: UserSortKey; sortDir: 'asc' | 'desc' }) {
  if (sortKey !== col) return null;
  return sortDir === 'asc' ? (
    <ChevronUp className="ml-1 inline h-3 w-3" aria-hidden="true" />
  ) : (
    <ChevronDown className="ml-1 inline h-3 w-3" aria-hidden="true" />
  );
}

interface UserDialog {
  mode: 'create' | 'edit' | 'resetPassword' | 'permissions' | 'deviceSecret' | 'subscription';
  userId?: string;
  initialData?: Partial<UserItem>;
}

const VALIDITY_OPTIONS = [
  { value: '1', label: '1 day' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '180', label: '180 days' },
  { value: '365', label: '365 days' },
  { value: 'custom', label: 'Custom' },
];

function statusBadgeVariant(status: string): 'success' | 'live' | 'warning' | 'destructive' | 'secondary' | 'outline' | 'offline' | 'default' {
  switch (status) {
    case 'active':
      return 'success';
    case 'trial':
      return 'live';
    case 'pending':
      return 'warning';
    case 'expired':
    case 'rejected':
      return 'destructive';
    case 'none':
    case 'Disabled':
      return 'offline';
    default:
      return 'secondary';
  }
}

export default function UsersPage() {
  const { user: currentUser, hasPermission } = useAuthStore();
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<UserDialog | null>(null);

  const dialogRef = useRef<UserDialog | null>(null);
  dialogRef.current = dialog;
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [dialogLoading, setDialogLoading] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [search, setSearch] = useState('');

  const canManageSubscriptions = hasPermission('payments:manage') && !!currentUser?.subscriptionEnabled;
  const [subView, setSubView] = useState<UserSubscriptionAdminView | null>(null);
  const [subLoading, setSubLoading] = useState(false);
  const [grantDays, setGrantDays] = useState('30');
  const [grantBusy, setGrantBusy] = useState(false);

  const [formUsername, setFormUsername] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('user');
  const [formPermissions, setFormPermissions] = useState<Permission[]>([]);
  const [formValidity, setFormValidity] = useState('');
  const [formValidityDays, setFormValidityDays] = useState('');
  const [defaultPermissions, setDefaultPermissions] = useState<Permission[]>(DEFAULT_USER_PERMISSIONS);

  const [secretValue, setSecretValue] = useState<string | null>(null);
  const [secretInput, setSecretInput] = useState('');
  const [secretVisible, setSecretVisible] = useState(false);
  const [secretSaving, setSecretSaving] = useState(false);
  const [secretCopied, setSecretCopied] = useState(false);
  const [secretError, setSecretError] = useState<string | null>(null);
  const [secretSuccess, setSecretSuccess] = useState<string | null>(null);
  const [regenDialogOpen, setRegenDialogOpen] = useState(false);
  const secretTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const secretDirty = secretInput !== (secretValue || '') && secretInput.trim().length > 0;

  const [createTab, setCreateTab] = useState<'account' | 'role' | 'permissions'>('account');

  useEffect(() => {
    if (secretSuccess) toast.success('Secret updated', secretSuccess);
  }, [secretSuccess]);

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, schemaRes] = await Promise.all([
        usersApi.getAll(),
        usersApi.getPermissionsSchema().catch(() => null),
      ]);
      if (res.data.success) {
        setUsers(res.data.data);
      }
      if (schemaRes?.data?.success) {
        setDefaultPermissions(schemaRes.data.data.defaults);
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to load users'));
    }
    setLoading(false);
  };

  const openCreateDialog = () => {
    setFormUsername('');
    setFormEmail('');
    setFormPassword('');
    setFormRole('user');
    setFormPermissions([...defaultPermissions]);
    setFormValidity('');
    setFormValidityDays('');
    setDialogError(null);
    setCreateTab('account');
    setDialog({ mode: 'create' });
  };

  const openEditDialog = (user: UserItem) => {
    setFormUsername(user.username);
    setFormEmail(user.email);
    setFormRole(user.role as UserRole);
    setFormPassword('');
    setFormPermissions(user.permissions || []);
    setFormValidity('');
    setFormValidityDays('');
    setDialogError(null);
    setCreateTab('account');
    setDialog({ mode: 'edit', userId: user.id, initialData: user });
  };

  const openResetPasswordDialog = (user: UserItem) => {
    setFormPassword('');
    setDialogError(null);
    setDialog({ mode: 'resetPassword', userId: user.id, initialData: user });
  };

  const openPermissionsDialog = (user: UserItem) => {
    setFormPermissions(user.permissions || []);
    setDialogError(null);
    setDialog({ mode: 'permissions', userId: user.id, initialData: user });
  };

  const openDeviceSecretDialog = async (user: UserItem) => {
    const targetUserId = user.id;
    setSecretValue(null);
    setSecretInput('');
    setSecretVisible(false);
    setSecretError(null);
    setSecretSuccess(null);
    setSecretCopied(false);
    setDialog({ mode: 'deviceSecret', userId: targetUserId, initialData: user });

    try {
      const res = await usersApi.getUserSecret(targetUserId);

      setDialog((prev) => {
        if (!prev || prev.userId !== targetUserId || prev.mode !== 'deviceSecret') return prev;
        return prev;
      });

      const currentDialog = dialogRef.current;
      if (!currentDialog || currentDialog.userId !== targetUserId || currentDialog.mode !== 'deviceSecret') return;
      if (res.data.success) {
        const s = res.data.data?.deviceSecret || null;
        setSecretValue(s);
        setSecretInput((prev) => (prev === '' ? s || '' : prev));
      }
    } catch {
      setSecretError('Failed to load device secret');
    }
  };

  const closeDialog = () => {
    setDialog(null);
    setDialogError(null);
    setDialogLoading(false);
    setSecretError(null);
    setSecretSuccess(null);
    setSubView(null);
    setSubLoading(false);
    setGrantBusy(false);
  };

  const refreshSubscription = async (userId: string): Promise<UserSubscriptionAdminView | null> => {
    try {
      const res = await usersApi.getUserSubscription(userId);
      if (res.data.success) {
        setSubView(res.data.data);
        return res.data.data;
      }
      setDialogError(res.data.error || 'Failed to load subscription');
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to load subscription'));
    }
    return null;
  };

  const openSubscriptionDialog = async (user: UserItem) => {
    setDialogError(null);
    setGrantDays('30');
    setSubView(null);
    setDialog({ mode: 'subscription', userId: user.id, initialData: user });
    setSubLoading(true);
    await refreshSubscription(user.id);
    setSubLoading(false);
  };

  const handleGrantDays = async () => {
    if (!dialog?.userId) return;
    const days = parseInt(grantDays, 10);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      setDialogError('Days must be a whole number between 1 and 3650');
      return;
    }
    setGrantBusy(true);
    setDialogError(null);
    try {
      const res = await usersApi.grantSubscriptionDays(dialog.userId, days);
      if (res.data.success) {
        setSubView(res.data.data);
        await fetchUsers();
        toast.success(`Extended by ${days} day${days === 1 ? '' : 's'}.`);
      } else {
        setDialogError(res.data.error || 'Failed to extend subscription');
      }
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to extend subscription'));
    }
    setGrantBusy(false);
  };

  const handleRevokeSubscription = async () => {
    if (!dialog?.userId || !dialog?.initialData) return;
    const ok = await confirm({
      title: 'Revoke subscription',
      description: `Expire ${dialog.initialData.username}'s subscription now?`,
      confirmLabel: 'Revoke',
      variant: 'destructive',
    });
    if (!ok) return;
    setDialogError(null);
    try {
      const res = await usersApi.revokeSubscription(dialog.userId);
      if (res.data.success) {
        setSubView(res.data.data);
        await fetchUsers();
        toast.success('Subscription revoked');
      } else {
        setDialogError(res.data.error || 'Failed to revoke subscription');
      }
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to revoke subscription'));
    }
  };

  const handleResetTrial = async () => {
    if (!dialog?.userId) return;
    setDialogError(null);
    try {
      const res = await usersApi.resetUserTrial(dialog.userId);
      if (res.data.success) {
        setSubView(res.data.data);
        await fetchUsers();
        toast.success('Trial reset.');
      } else {
        setDialogError(res.data.error || 'Failed to reset trial');
      }
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to reset trial'));
    }
  };

  const handleToggleExemption = async (exempt: boolean) => {
    if (!dialog?.userId) return;
    setDialogError(null);
    try {
      const res = await usersApi.setUserExemption(dialog.userId, exempt);
      if (res.data.success) {
        setSubView(res.data.data);
        await fetchUsers();
        toast.success(exempt ? 'Exemption enabled.' : 'Exemption removed.');
      } else {
        setDialogError(res.data.error || 'Failed to update exemption');
      }
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to update exemption'));
    }
  };

  const handleCopySecret = async () => {
    const val = secretInput || secretValue;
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

  const handleSaveSecret = async () => {
    if (!dialog?.userId) return;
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
      const res = await usersApi.setUserSecret(dialog.userId, value);
      if (res.data.success) {
        setSecretValue(res.data.data.deviceSecret);
        setSecretInput(res.data.data.deviceSecret);
        setSecretSuccess('Secret saved. The user must rebuild their APK.');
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

  const handleRegenerateSecret = async () => {
    if (!dialog?.userId) return;
    setRegenDialogOpen(false);
    setSecretSaving(true);
    setSecretError(null);
    setSecretSuccess(null);
    try {
      const res = await usersApi.regenerateSecret(dialog.userId);
      if (res.data.success) {
        setSecretValue(res.data.data.deviceSecret);
        setSecretInput(res.data.data.deviceSecret);
        setSecretSuccess('Secret rotated. The user must rebuild their APK.');
        if (secretTimerRef.current) clearTimeout(secretTimerRef.current);
        secretTimerRef.current = setTimeout(() => setSecretSuccess(null), 6000);
      } else {
        setSecretError(res.data.error || 'Failed to regenerate secret');
      }
    } catch (err: unknown) {
      setSecretError(getErrorMessage(err, 'Failed to regenerate secret'));
    }
    setSecretSaving(false);
  };

  const togglePermission = (perm: Permission) => {
    setFormPermissions((prev) => (prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]));
  };

  const handleCreate = async () => {
    if (formUsername.trim().length < 3) {
      setDialogError('Username must be at least 3 characters');
      setCreateTab('account');
      return;
    }
    if (!/^[a-zA-Z0-9_]+$/.test(formUsername.trim())) {
      setDialogError('Username can only contain letters, numbers, and underscores');
      setCreateTab('account');
      return;
    }
    if (formEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formEmail.trim())) {
      setDialogError('Enter a valid email address');
      setCreateTab('account');
      return;
    }
    if (formPassword.length < 8) {
      setDialogError('Password must be at least 8 characters');
      setCreateTab('account');
      return;
    }
    let validityDays: number | undefined;
    if (formRole === 'user' && formValidity !== '') {
      if (formValidity === 'custom') {
        const n = Number(formValidityDays);
        if (!Number.isInteger(n) || n < 1 || n > 3650) {
          setDialogError('Validity must be between 1 and 3650 days');
          setCreateTab('account');
          return;
        }
        validityDays = n;
      } else {
        validityDays = Number(formValidity);
      }
    }
    setDialogLoading(true);
    setDialogError(null);
    try {
      const res = await usersApi.create({
        username: formUsername,
        email: formEmail,
        password: formPassword,
        role: formRole,
        permissions: formRole === 'user' ? formPermissions : undefined,
        validityDays,
      });
      if (res.data.success) {
        await fetchUsers();
        closeDialog();
        toast.success('User created', `${formUsername} can now sign in.`);
        return;
      }
      setDialogError(res.data.error || 'Failed to create user');
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to create user'));
    }
    setDialogLoading(false);
  };

  const handleEdit = async () => {
    if (!dialog?.userId) return;

    if (formUsername.trim().length < 3) {
      setDialogError('Username must be at least 3 characters');
      setCreateTab('account');
      return;
    }
    if (formEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formEmail.trim())) {
      setDialogError('Enter a valid email address');
      setCreateTab('account');
      return;
    }
    let validityDays: number | null | undefined;
    if (formRole === 'user' && formValidity !== '') {
      if (formValidity === 'none') {
        validityDays = null;
      } else if (formValidity === 'custom') {
        const n = Number(formValidityDays);
        if (!Number.isInteger(n) || n < 1 || n > 3650) {
          setDialogError('Validity must be between 1 and 3650 days');
          setCreateTab('account');
          return;
        }
        validityDays = n;
      } else {
        validityDays = Number(formValidity);
      }
    }
    setDialogLoading(true);
    setDialogError(null);
    try {
      const res = await usersApi.update(dialog.userId, {
        username: formUsername,
        email: formEmail,
        role: formRole,
        permissions: formRole === 'user' ? formPermissions : undefined,
        ...(validityDays !== undefined ? { validityDays } : {}),
      });
      if (res.data.success) {
        await fetchUsers();
        closeDialog();
        toast.success('User updated', `Changes to ${formUsername} saved.`);
        return;
      }
      setDialogError(res.data.error || 'Failed to update user');
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to update user'));
    }
    setDialogLoading(false);
  };

  const handleResetPassword = async () => {
    if (!dialog?.userId) return;

    if (formPassword.length < 8) {
      setDialogError('Password must be at least 8 characters');
      return;
    }
    setDialogLoading(true);
    setDialogError(null);
    try {
      const res = await usersApi.resetPassword(dialog.userId, formPassword);
      if (res.data.success) {
        closeDialog();
        toast.success('Password reset', 'Tell the user to sign in with the new password.');
        return;
      }
      setDialogError(res.data.error || 'Failed to reset password');
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to reset password'));
    }
    setDialogLoading(false);
  };

  const handleSavePermissions = async () => {
    if (!dialog?.userId) return;
    setDialogLoading(true);
    setDialogError(null);
    try {
      const res = await usersApi.updatePermissions(dialog.userId, formPermissions);
      if (res.data.success) {
        await fetchUsers();
        closeDialog();
        toast.success('Permissions updated');
        return;
      }
      setDialogError(res.data.error || 'Failed to update permissions');
    } catch (err: unknown) {
      setDialogError(getErrorMessage(err, 'Failed to update permissions'));
    }
    setDialogLoading(false);
  };

  const handleDelete = async (userId: string) => {
    const ok = await confirm({
      title: 'Delete User',
      description: 'Delete this user? This is irreversible.',
      confirmLabel: 'Delete',
      variant: 'destructive',
    });
    if (!ok) return;
    try {
      const res = await usersApi.delete(userId);
      if (res.data.success) {
        await fetchUsers();
      } else {
        setError(res.data.error || 'Failed to delete user');
      }
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Failed to delete user'));
    }
  };

  const filteredUsers = users.filter((u) => {
    if (!search) return true;
    const q = search.toLowerCase();

    return (
      (u.username || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.role || '').toLowerCase().includes(q)
    );
  });

  const [sortKey, setSortKey] = useState<'username' | 'role' | 'lastLogin'>('username');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [visibleUserCount, setVisibleUserCount] = useState(50);
  const sortedUsers = useMemo(() => {
    const copy = [...filteredUsers];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'username') cmp = (a.username || '').localeCompare(b.username || '');
      else if (sortKey === 'role') {
        const aRank = a.role === 'admin' ? 0 : 1;
        const bRank = b.role === 'admin' ? 0 : 1;
        cmp = aRank - bRank;
      } else if (sortKey === 'lastLogin') {
        const aT = a.lastLogin ? new Date(a.lastLogin).getTime() : 0;
        const bT = b.lastLogin ? new Date(b.lastLogin).getTime() : 0;
        cmp = aT - bT;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filteredUsers, sortKey, sortDir]);
  const toggleSort = (key: UserSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const renderRoleBadge = (role: string) =>
    role === 'admin' ? (
      <Badge variant="default" className="gap-1">
        <ShieldCheck className="h-3 w-3" /> Admin
      </Badge>
    ) : (
      <Badge variant="secondary" className="gap-1">
        <Shield className="h-3 w-3" /> User
      </Badge>
    );

  const renderSubscriptionCell = (user: UserItem) => {
    if (user.role === 'admin') return null;
    if (!user.subscription) {
      return <span className="text-xs text-muted-foreground">—</span>;
    }
    const sub = user.subscription;
    return (
      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5">
          <Badge variant={statusBadgeVariant(sub.exempt ? 'active' : sub.status)} dot>
            {sub.statusLabel}
          </Badge>
          {sub.exempt && <Badge variant="outline" className="px-1.5 py-0 text-[10px]">VIP</Badge>}
        </div>
        {sub.daysRemaining !== null && (
          <p className="text-[11px] text-muted-foreground">{sub.daysRemaining}d left</p>
        )}
      </div>
    );
  };

  const renderPermissionGroups = () => (
    <div className="space-y-4">
      {PERMISSION_GROUPS.map((group) => (
        <div key={group.label} className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {group.permissions.map((perm) => {
              const isEnabled = formPermissions.includes(perm.key);
              return (
                <button
                  key={perm.key}
                  type="button"
                  onClick={() => togglePermission(perm.key)}
                  className={cn(
                    'group flex w-full items-start gap-2.5 rounded-md border p-2.5 text-left transition-all duration-150 ease-out active:scale-[0.98]',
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
      ))}
    </div>
  );

  if (loading && users.length === 0) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Users</h1>
            <p className="text-sm text-muted-foreground">Manage accounts, roles, and permissions.</p>
          </div>
          <div className="h-9 w-28 animate-shimmer rounded-md bg-muted" />
        </div>
        <SkeletonCards count={6} />
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight sm:text-2xl">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10">
              <div className="absolute inset-0 rounded-lg bg-primary/20 blur-md" aria-hidden="true" />
              <UsersIcon className="relative h-4.5 w-4.5 text-primary" />
            </div>
            Users
          </h1>
          <p className="text-sm text-muted-foreground">Manage accounts, roles, and permissions.</p>
        </div>
        <Button onClick={openCreateDialog} className="self-start">
          <Plus className="h-4 w-4" /> Add User
        </Button>
      </div>

      {error && (
        <div
          className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="flex-1">{error}</span>
          <Button
            variant="ghost"
            size="xs"
            onClick={() => {
              setError(null);
              fetchUsers();
            }}
            className="hover:text-destructive"
          >
            Retry
          </Button>
        </div>
      )}

      <div className="max-w-sm">
        <SearchInput
          placeholder="Search users..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch('')}
        />
      </div>

      {filteredUsers.length === 0 ? (
        <Card>
          <EmptyState
            icon={UsersIcon}
            title={search ? 'No matching users' : 'No users yet'}
            description={search ? 'Try a different search term.' : 'Create your first user account to get started.'}
            action={search ? undefined : { label: 'Add User', onClick: openCreateDialog }}
            size="lg"
          />
        </Card>
      ) : (
        <>
          <Card className="hidden overflow-hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => toggleSort('username')}
                      className="inline-flex items-center font-semibold uppercase tracking-wider text-[11px] hover:text-foreground transition-colors"
                      aria-label="Sort by username"
                    >
                      User <UserSortIcon col="username" sortKey={sortKey} sortDir={sortDir} />
                    </button>
                  </TableHead>
                  <TableHead className="w-[120px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('role')}
                      className="inline-flex items-center font-semibold uppercase tracking-wider text-[11px] hover:text-foreground transition-colors"
                      aria-label="Sort by role"
                    >
                      Role <UserSortIcon col="role" sortKey={sortKey} sortDir={sortDir} />
                    </button>
                  </TableHead>
                  <TableHead className="w-[180px]">
                    <button
                      type="button"
                      onClick={() => toggleSort('lastLogin')}
                      className="inline-flex items-center font-semibold uppercase tracking-wider text-[11px] hover:text-foreground transition-colors"
                      aria-label="Sort by last active"
                    >
                      Last Active <UserSortIcon col="lastLogin" sortKey={sortKey} sortDir={sortDir} />
                    </button>
                  </TableHead>
                  <TableHead className="w-[180px]">Permissions</TableHead>
                  {canManageSubscriptions && <TableHead className="w-[170px]">Subscription</TableHead>}
                  <TableHead className="w-[200px] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedUsers.slice(0, visibleUserCount).map((user) => {
                  const isYou = currentUser?.id === user.id;
                  const permCount = user.role === 'admin' ? ALL_PERMISSIONS.length : user.permissions?.length || 0;
                  const permPct = user.role === 'admin' ? 100 : Math.round((permCount / ALL_PERMISSIONS.length) * 100);
                  const validityExpired = !!user.validUntil && new Date(user.validUntil) <= new Date();
                  return (
                    <TableRow key={user.id} className={cn(isYou && 'bg-primary/[0.03]')}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                              isYou ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary',
                            )}
                          >
                            {user.username[0]?.toUpperCase() || 'U'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate text-sm font-medium">{user.username}</p>
                              {isYou && (
                                <Badge variant="live" className="px-1.5 py-0 text-[10px]">
                                  You
                                </Badge>
                              )}
                              {user.isDefault === 1 && (
                                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                  Primary
                                </Badge>
                              )}
                              {user.validUntil && (
                                <Badge
                                  variant={validityExpired ? 'destructive' : 'outline'}
                                  className="px-1.5 py-0 text-[10px]"
                                >
                                  {validityExpired ? 'Expired' : `Until ${formatDate(user.validUntil)}`}
                                </Badge>
                              )}
                            </div>
                            <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                              <Mail className="h-3 w-3 shrink-0" />
                              {user.email || 'No email'}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{renderRoleBadge(user.role)}</TableCell>
                      {canManageSubscriptions && <TableCell>{renderSubscriptionCell(user)}</TableCell>}
                      <TableCell>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock className="h-3 w-3 shrink-0" />
                          {user.lastLogin ? formatDate(user.lastLogin) : 'Never'}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                            <span className="tabular-nums">
                              {permCount}/{ALL_PERMISSIONS.length}
                            </span>
                            <span className="tabular-nums">{permPct}%</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={cn(
                                'h-full rounded-full transition-all',
                                user.role === 'admin' ? 'bg-warning' : 'bg-primary',
                              )}
                              style={{ width: `${permPct}%` }}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-0.5">
                          {user.isDefault !== 1 && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openEditDialog(user)}
                              data-tooltip="Edit user"
                            >
                              <Save className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {user.role !== 'admin' && user.isDefault !== 1 && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openPermissionsDialog(user)}
                              data-tooltip="Permissions"
                            >
                              <Lock className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {user.role !== 'admin' && user.isDefault !== 1 && canManageSubscriptions && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openSubscriptionDialog(user)}
                              data-tooltip="Subscription"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {user.isDefault !== 1 && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openResetPasswordDialog(user)}
                              data-tooltip="Reset password"
                            >
                              <Key className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {user.isDefault !== 1 && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openDeviceSecretDialog(user)}
                              data-tooltip="Device secret"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {user.isDefault !== 1 && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => handleDelete(user.id)}
                              data-tooltip="Delete user"
                              className="text-destructive hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 md:hidden">
            {sortedUsers.slice(0, visibleUserCount).map((user) => {
              const isYou = currentUser?.id === user.id;
              const permCount = user.role === 'admin' ? ALL_PERMISSIONS.length : user.permissions?.length || 0;
              const permPct = user.role === 'admin' ? 100 : Math.round((permCount / ALL_PERMISSIONS.length) * 100);
              return (
                <Card key={user.id} variant="interactive" className={cn('p-4', isYou && 'border-primary/40')}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                          isYou ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary',
                        )}
                      >
                        {user.username[0]?.toUpperCase() || 'U'}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-medium">{user.username}</p>
                          {isYou && (
                            <Badge variant="live" className="px-1.5 py-0 text-[10px]">
                              You
                            </Badge>
                          )}
                        </div>
                        {user.isDefault === 1 && (
                          <Badge variant="outline" className="mt-0.5 px-1.5 py-0 text-[10px]">
                            Primary
                          </Badge>
                        )}
                      </div>
                    </div>
                    {renderRoleBadge(user.role)}
                  </div>

                  <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                    <p className="flex items-center gap-1.5">
                      <Mail className="h-3 w-3 shrink-0" />
                      <span className="truncate">{user.email || 'No email'}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Clock className="h-3 w-3 shrink-0" />
                      {user.lastLogin ? formatDate(user.lastLogin) : 'Never logged in'}
                    </p>
                    {canManageSubscriptions && user.role !== 'admin' && (
                      <p className="flex items-center gap-1.5">
                        <CreditCard className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          {user.subscription
                            ? `${user.subscription.statusLabel}${user.subscription.daysRemaining !== null ? ` · ${user.subscription.daysRemaining}d` : ''}`
                            : '—'}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="mt-3">
                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                      <span>Permissions</span>
                      <span className="tabular-nums">
                        {permCount}/{ALL_PERMISSIONS.length}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn('h-full rounded-full', user.role === 'admin' ? 'bg-warning' : 'bg-primary')}
                        style={{ width: `${permPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-1 border-t border-hairline pt-3">
                    {user.isDefault !== 1 && (
                      <Button
                        variant="outline"
                        size="xs"
                        className="flex-1"
                        onClick={() => openEditDialog(user)}
                        disabled={isYou}
                        aria-label="Edit user"
                      >
                        Edit
                      </Button>
                    )}
                    {user.role !== 'admin' && user.isDefault !== 1 && (
                      <Button
                        variant="outline"
                        size="xs"
                        className="flex-1"
                        onClick={() => openPermissionsDialog(user)}
                        disabled={isYou}
                        aria-label="Permissions"
                      >
                        Perms
                      </Button>
                    )}
                    {user.role !== 'admin' && user.isDefault !== 1 && canManageSubscriptions && (
                      <Button
                        variant="outline"
                        size="xs"
                        className="flex-1"
                        onClick={() => openSubscriptionDialog(user)}
                        disabled={isYou}
                        aria-label="Subscription"
                      >
                        Plan
                      </Button>
                    )}
                    {user.isDefault !== 1 && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openResetPasswordDialog(user)}
                        data-tooltip="Reset password"
                        aria-label="Reset password"
                        disabled={isYou}
                      >
                        <Key className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    )}
                    {user.isDefault !== 1 && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openDeviceSecretDialog(user)}
                        data-tooltip="Device secret"
                        aria-label="Device secret"
                        disabled={isYou}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    )}
                    {user.isDefault !== 1 && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDelete(user.id)}
                        data-tooltip="Delete"
                        aria-label="Delete user"
                        className="text-destructive hover:text-destructive"
                        disabled={isYou}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
          {visibleUserCount < sortedUsers.length && (
            <LoadMoreButton
              visible={visibleUserCount}
              total={sortedUsers.length}
              onLoadMore={() => setVisibleUserCount((c) => c + 50)}
            />
          )}
        </>
      )}

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !dialogLoading) closeDialog();
        }}
        size={dialog?.mode === 'permissions' || dialog?.mode === 'create' || dialog?.mode === 'edit' ? 'lg' : 'default'}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {dialog?.mode === 'create' && (
                <>
                  <Plus className="h-4 w-4 text-primary" /> Create New User
                </>
              )}
              {dialog?.mode === 'edit' && (
                <>
                  <Save className="h-4 w-4 text-primary" /> Edit User
                </>
              )}
              {dialog?.mode === 'resetPassword' && (
                <>
                  <Key className="h-4 w-4 text-primary" /> Reset Password
                </>
              )}
              {dialog?.mode === 'permissions' && (
                <>
                  <Lock className="h-4 w-4 text-primary" /> Permissions · {dialog?.initialData?.username}
                </>
              )}
              {dialog?.mode === 'deviceSecret' && (
                <>
                  <Key className="h-4 w-4 text-primary" /> Device Secret · {dialog?.initialData?.username}
                </>
              )}
              {dialog?.mode === 'subscription' && (
                <>
                  <CreditCard className="h-4 w-4 text-primary" /> Subscription · {dialog?.initialData?.username}
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {dialog?.mode === 'create' && 'Add a new user account to the system.'}
              {dialog?.mode === 'edit' && 'Update user account details.'}
              {dialog?.mode === 'resetPassword' && `Set a new password for ${dialog?.initialData?.username}.`}
              {dialog?.mode === 'permissions' &&
                `Toggle permissions for ${dialog?.initialData?.username}. Changes take effect after saving.`}
              {dialog?.mode === 'deviceSecret' &&
                `Manage the device secret for ${dialog?.initialData?.username}. Embedded in APKs they build.`}
              {dialog?.mode === 'subscription' && 'Grant days, revoke, reset the trial, or exempt this user.'}
            </DialogDescription>
          </DialogHeader>

          <DialogBody
            className={cn(
              (dialog?.mode === 'permissions' ||
                ((dialog?.mode === 'create' || dialog?.mode === 'edit') && createTab === 'permissions')) &&
                'max-h-[60vh] overflow-y-auto',
              'space-y-4',
            )}
          >
            {dialogError && (
              <div
                className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                role="alert"
                aria-live="assertive"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1">{dialogError}</span>
              </div>
            )}

            {dialog?.mode === 'resetPassword' ? (
              <div className="space-y-2">
                <Label htmlFor="reset-password">New Password</Label>
                <Input
                  id="reset-password"
                  type="password"
                  placeholder="New password"
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </div>
            ) : dialog?.mode === 'permissions' ? (
              renderPermissionGroups()
            ) : dialog?.mode === 'deviceSecret' ? (
              <div className="space-y-4">
                {secretError && (
                  <div
                    className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive animate-in-fast"
                    role="alert"
                    aria-live="assertive"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" /> {secretError}
                  </div>
                )}

                <div className="rounded-md border border-hairline bg-inset/30 p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Shield className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">Status</span>
                    </div>
                    {secretValue ? (
                      <Badge variant="success" dot>
                        Active
                      </Badge>
                    ) : (
                      <Badge variant="offline" dot>
                        Not set
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="user-secret">Secret</Label>
                  <div className="flex gap-2">
                    <Input
                      id="user-secret"
                      type={secretVisible ? 'text' : 'password'}
                      value={secretInput}
                      placeholder={secretValue ? '' : 'Min 8 characters'}
                      onChange={(e) => {
                        setSecretInput(e.target.value);
                        setSecretError(null);
                        setSecretSuccess(null);
                      }}
                      className="font-mono text-sm"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => setSecretVisible(!secretVisible)}
                      disabled={secretSaving || !secretInput}
                      data-tooltip={secretVisible ? 'Hide secret' : 'Show secret'}
                      aria-label={secretVisible ? 'Hide secret' : 'Show secret'}
                    >
                      {secretVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={handleCopySecret}
                      disabled={secretSaving || !secretInput}
                      data-tooltip={secretCopied ? 'Copied!' : 'Copy to clipboard'}
                      aria-label="Copy to clipboard"
                    >
                      {secretCopied ? <CheckCircle className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {secretValue
                      ? 'Edit and save, or generate a new one.'
                      : 'Type a secret (min 8 chars) and save, or hit Generate.'}
                  </p>
                </div>
              </div>
            ) : dialog?.mode === 'subscription' ? (
              <div className="space-y-4">
                {subLoading ? (
                  <div className="space-y-2">
                    <div className="h-10 animate-shimmer rounded-md bg-muted" />
                    <div className="h-16 animate-shimmer rounded-md bg-muted" />
                  </div>
                ) : subView ? (
                  <>
                    <div className="rounded-md border border-hairline bg-inset/30 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">Status</span>
                        <div className="flex items-center gap-1.5">
                          <Badge variant={statusBadgeVariant(subView.exempt ? 'active' : subView.status)} dot>
                            {subView.statusLabel}
                          </Badge>
                          {subView.exempt && <Badge variant="outline" className="px-1.5 py-0 text-[10px]">VIP</Badge>}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                        <p className="text-muted-foreground">Days left</p>
                        <p className="tabular-nums text-right">
                          {subView.daysRemaining !== null ? `${subView.daysRemaining}` : '—'}
                        </p>
                        <p className="text-muted-foreground">Ends</p>
                        <p className="text-right">{subView.periodEnd ? formatDate(subView.periodEnd) : '—'}</p>
                        <p className="text-muted-foreground">Trial ends</p>
                        <p className="text-right">{subView.trialExpiresAt ? formatDate(subView.trialExpiresAt) : '—'}</p>
                        {subView.pendingRequestId && (
                          <>
                            <p className="text-muted-foreground">Pending</p>
                            <p className="text-right">#{subView.pendingRequestId}</p>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="grant-days">Days to add</Label>
                      <div className="flex gap-2">
                        <Input
                          id="grant-days"
                          type="number"
                          min={1}
                          max={3650}
                          value={grantDays}
                          onChange={(e) => setGrantDays(e.target.value)}
                          className="w-28"
                          disabled={grantBusy}
                        />
                        <Button size="sm" onClick={handleGrantDays} disabled={grantBusy} loading={grantBusy}>
                          Grant
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={handleResetTrial} disabled={grantBusy}>
                        <RefreshCw className="h-3.5 w-3.5" /> Reset trial
                      </Button>
                      <Button variant="destructive" size="sm" onClick={handleRevokeSubscription} disabled={grantBusy}>
                        Revoke subscription
                      </Button>
                    </div>

                    <div className="flex items-center justify-between rounded-md border border-hairline bg-inset/30 p-3">
                      <p className="text-xs font-medium">Exempt</p>
                      <Switch checked={subView.exempt} onCheckedChange={handleToggleExemption} disabled={grantBusy} />
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">No subscription data.</p>
                )}
              </div>
            ) : dialog?.mode === 'create' || dialog?.mode === 'edit' ? (
              <div className="space-y-4">
                <Tabs>
                  <TabsList>
                    <TabsTrigger active={createTab === 'account'} onClick={() => setCreateTab('account')}>
                      Account
                    </TabsTrigger>
                    <TabsTrigger active={createTab === 'role'} onClick={() => setCreateTab('role')}>
                      Role
                    </TabsTrigger>
                    <TabsTrigger
                      active={createTab === 'permissions'}
                      onClick={() => setCreateTab('permissions')}
                      disabled={formRole === 'admin'}
                    >
                      Permissions
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                {createTab === 'account' && (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="form-username">Username</Label>
                      <Input
                        id="form-username"
                        type="text"
                        placeholder="Username"
                        value={formUsername}
                        onChange={(e) => setFormUsername(e.target.value)}
                        required
                        minLength={3}
                        autoComplete="username"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="form-email">Email</Label>
                      <Input
                        id="form-email"
                        type="email"
                        placeholder="Email"
                        value={formEmail}
                        onChange={(e) => setFormEmail(e.target.value)}
                        autoComplete="email"
                      />
                    </div>
                    {dialog?.mode === 'create' && (
                      <div className="space-y-2">
                        <Label htmlFor="form-password">Password</Label>
                        <Input
                          id="form-password"
                          type="password"
                          placeholder="Password"
                          value={formPassword}
                          onChange={(e) => setFormPassword(e.target.value)}
                          required
                          minLength={8}
                          autoComplete="new-password"
                        />
                      </div>
                    )}
                    {formRole === 'user' && (
                      <div className="space-y-2">
                        <Label htmlFor="form-validity">Validity</Label>
                        <Select
                          id="form-validity"
                          value={formValidity}
                          onChange={(e) => setFormValidity(e.target.value)}
                          options={
                            dialog?.mode === 'edit'
                              ? [{ value: 'none', label: 'No validity' }, ...VALIDITY_OPTIONS]
                              : VALIDITY_OPTIONS
                          }
                          placeholder={dialog?.mode === 'edit' ? 'Keep current' : 'No validity'}
                        />
                        {formValidity === 'custom' && (
                          <Input
                            id="form-validity-days"
                            type="number"
                            min={1}
                            max={3650}
                            placeholder="Days"
                            value={formValidityDays}
                            onChange={(e) => setFormValidityDays(e.target.value)}
                          />
                        )}
                        {dialog?.mode === 'edit' && (
                          <p className="text-xs text-muted-foreground">
                            {dialog.initialData?.validUntil
                              ? `Valid until ${formatDate(dialog.initialData.validUntil)}`
                              : 'No validity'}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {createTab === 'role' && (
                  <div className="space-y-3">
                    <Label>Role</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"

                        onClick={() => {
                          if (formRole === 'admin') return;
                          setFormRole('admin');
                          setFormPermissions([...ALL_PERMISSIONS]);
                        }}
                        className={cn(
                          'flex flex-col items-start gap-1 rounded-md border p-3 text-left transition-colors',
                          formRole === 'admin' ? 'border-primary bg-primary/5' : 'border-hairline hover:bg-accent/50',
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <ShieldCheck
                            className={cn('h-4 w-4', formRole === 'admin' ? 'text-primary' : 'text-muted-foreground')}
                            aria-hidden="true"
                          />
                          <span className="text-sm font-medium">Administrator</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">Full access</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (formRole === 'user') return;
                          setFormRole('user');

                          const initialPerms = dialog?.initialData?.permissions;
                          if (dialog?.mode === 'edit' && initialPerms && initialPerms.length > 0) {
                            setFormPermissions([...initialPerms]);
                          } else {
                            setFormPermissions([...DEFAULT_USER_PERMISSIONS]);
                          }
                        }}
                        className={cn(
                          'flex flex-col items-start gap-1 rounded-md border p-3 text-left transition-colors',
                          formRole === 'user' ? 'border-primary bg-primary/5' : 'border-hairline hover:bg-accent/50',
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <Shield
                            className={cn('h-4 w-4', formRole === 'user' ? 'text-primary' : 'text-muted-foreground')}
                          />
                          <span className="text-sm font-medium">User</span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">Customize permissions</p>
                      </button>
                    </div>
                    {formRole === 'admin' && (
                      <p className="rounded-md border border-warning/20 bg-warning/10 p-2 text-xs text-warning">
                        Admin users inherit every permission automatically.
                      </p>
                    )}
                  </div>
                )}

                {createTab === 'permissions' && formRole === 'user' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-muted-foreground">
                        <span className="tabular-nums font-medium text-foreground">{formPermissions.length}</span> of{' '}
                        <span className="tabular-nums">{ALL_PERMISSIONS.length}</span> granted
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          setFormPermissions(
                            formPermissions.length === ALL_PERMISSIONS.length ? [] : [...ALL_PERMISSIONS],
                          )
                        }
                      >
                        {formPermissions.length === ALL_PERMISSIONS.length ? 'Clear all' : 'Select all'}
                      </Button>
                    </div>
                    {renderPermissionGroups()}
                  </div>
                )}
              </div>
            ) : null}
          </DialogBody>

          {dialog?.mode !== 'deviceSecret' && dialog?.mode !== 'subscription' && (
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={closeDialog} disabled={dialogLoading}>
                Cancel
              </Button>
              {}
              {(dialog?.mode === 'create' || dialog?.mode === 'edit') && createTab !== 'account' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCreateTab(createTab === 'permissions' ? 'role' : 'account')}
                  disabled={dialogLoading}
                  className="mr-auto"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Back
                </Button>
              )}
              {(dialog?.mode === 'create' || dialog?.mode === 'edit') && createTab !== 'permissions' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCreateTab(createTab === 'account' ? 'role' : 'permissions')}
                  disabled={dialogLoading || (createTab === 'role' && formRole === 'admin')}
                  className="mr-auto"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              )}
              <Button
                size="sm"
                onClick={
                  dialog?.mode === 'create'
                    ? handleCreate
                    : dialog?.mode === 'edit'
                      ? handleEdit
                      : dialog?.mode === 'permissions'
                        ? handleSavePermissions
                        : handleResetPassword
                }
                loading={dialogLoading}
              >
                {dialog?.mode === 'create'
                  ? 'Create User'
                  : dialog?.mode === 'edit'
                    ? 'Save Changes'
                    : dialog?.mode === 'permissions'
                      ? 'Save Permissions'
                      : 'Reset Password'}
              </Button>
            </DialogFooter>
          )}

          {dialog?.mode === 'subscription' && (
            <DialogFooter>
              <Button variant="ghost" size="sm" onClick={closeDialog}>
                Close
              </Button>
            </DialogFooter>
          )}

          {dialog?.mode === 'deviceSecret' && (
            <DialogFooter>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRegenDialogOpen(true)}
                disabled={secretSaving}
                loading={secretSaving}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {secretValue ? 'Regenerate' : 'Generate'}
              </Button>
              <Button
                size="sm"
                onClick={handleSaveSecret}
                disabled={secretSaving || !secretDirty}
                loading={secretSaving}
              >
                <Save className="h-3.5 w-3.5" /> Save Secret
              </Button>
              <Button variant="ghost" size="sm" onClick={closeDialog}>
                Close
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={regenDialogOpen} onOpenChange={setRegenDialogOpen} size="sm">
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning" />
              {secretValue ? 'Regenerate Device Secret?' : 'Generate Device Secret?'}
            </DialogTitle>
            <DialogDescription>
              {secretValue
                ? `Replaces the current secret for ${dialog?.initialData?.username}. Existing APKs stop working and must be rebuilt.`
                : `A new random secret will be created for ${dialog?.initialData?.username} and embedded into APKs they build.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRegenDialogOpen(false)} disabled={secretSaving}>
              Cancel
            </Button>
            <Button variant="destructive" size="sm" onClick={handleRegenerateSecret} loading={secretSaving}>
              <RefreshCw className="h-3.5 w-3.5" />
              {secretValue ? 'Regenerate' : 'Generate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}

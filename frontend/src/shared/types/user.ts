import type { UserRole, Permission } from './auth.js';

export type UserSubscriptionStatus = 'trial' | 'active' | 'pending' | 'rejected' | 'expired' | 'none';

export interface UserSubscriptionSummary {
  userId: string;
  status: UserSubscriptionStatus;
  statusLabel: string;
  exempt: boolean;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  daysRemaining: number | null;
}

export interface UserSubscriptionAdminView extends UserSubscriptionSummary {
  pendingRequestId: number | null;
}

export interface UserItem {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  permissions: Permission[];
  isDefault: number;
  createdAt: string;
  lastLogin: string | null;
  banned?: boolean;
  deviceSecret?: string | null;
  validUntil?: string | null;
  subscription?: UserSubscriptionSummary | null;
}

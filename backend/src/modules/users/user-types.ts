import type { Permission, UserRole } from '../../shared/types/index.js';
import type { UserSubscriptionSummary } from '../subscription/subscription-service.js';

export interface CreateUserPayload {
  username?: string;
  email?: string;
  password?: string;
  role?: UserRole;
  permissions?: Permission[];
  validityDays?: number;
}

export interface UpdateUserPayload {
  username?: string;
  email?: string;
  role?: UserRole;
  permissions?: Permission[];
  validityDays?: number | null;
}

export interface UserPublicData {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  permissions: Permission[];
  isDefault: number | null;
  createdAt: Date;
  lastLogin: Date | null;
  banned: boolean | null;
  deviceSecret: string | null;
  validUntil: Date | null;
  subscription: UserSubscriptionSummary | null;
}

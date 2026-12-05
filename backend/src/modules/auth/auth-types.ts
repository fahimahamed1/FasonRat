import type { Permission, UserRole } from '../../shared/types/index.js';

export interface LoginPayload {
  username: string;
  password: string;
}

export interface AuthResponseData {
  id: string;
  token?: string;
  username: string;
  email: string;
  role: UserRole;
  permissions: Permission[];
  subscriptionEnabled: boolean;
}

export interface SessionInfo {
  id: string;
  userId: string;
  username: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
  isCurrent: boolean;
}

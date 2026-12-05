import type { Permission, UserRole } from '../../shared/types/index.js';

export interface CreateUserPayload {
  username?: string;
  email?: string;
  password?: string;
  role?: UserRole;
  permissions?: Permission[];
}

export interface UpdateUserPayload {
  username?: string;
  email?: string;
  role?: UserRole;
  permissions?: Permission[];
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
}

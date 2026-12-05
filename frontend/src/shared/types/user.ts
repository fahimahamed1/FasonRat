import type { UserRole, Permission } from './auth.js';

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
}

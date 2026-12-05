import { useAuthStore } from '@/store/auth';
import type { Permission } from '@/shared/types';

export function useCan(permission: Permission): boolean {
  const hasPermission = useAuthStore((state) => state.hasPermission);
  return hasPermission(permission);
}

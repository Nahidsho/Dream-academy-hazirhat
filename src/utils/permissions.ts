import type { AuthUserPublic, PermissionKey } from '../types/erp';

export function hasClientPermission(
  user: AuthUserPublic | null | undefined,
  perm: PermissionKey
): boolean {
  if (!user) return false;
  if (user.isMainAdmin || user.id === 'USR-ADMIN') return true;
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes(perm);
  }
  if (user.role === 'admin') return true;
  if (user.role === 'teacher') {
    return ['exams', 'attendance', 'notices', 'students'].includes(perm);
  }
  return false;
}

export function hasAnyClientPermission(
  user: AuthUserPublic | null | undefined,
  perms?: PermissionKey | PermissionKey[]
): boolean {
  if (!perms) return true;
  const list = Array.isArray(perms) ? perms : [perms];
  if (list.length === 0) return true;
  return list.some((p) => hasClientPermission(user, p));
}

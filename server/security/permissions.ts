/**
 * Central role/permission matrix.
 *
 * Server routes must never trust a client-provided role. This module is the
 * single place that maps a verified identity + stored profile to permissions.
 */

export type Role = 'master' | 'restricted' | 'member';

export type Permission =
  | 'cards:read_all'
  | 'cards:read_own'
  | 'cards:write_all'
  | 'cards:write_own'
  | 'cards:create'
  | 'cards:delete'
  | 'cards:assign'
  | 'admins:manage'
  | 'users:manage'
  | 'ads:manage'
  | 'ads:view_all'
  | 'scans:read_all'
  | 'scans:read_own'
  | 'ai:configure'
  | 'system:metrics';

const PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  master: new Set<Permission>([
    'cards:read_all',
    'cards:read_own',
    'cards:write_all',
    'cards:write_own',
    'cards:create',
    'cards:delete',
    'cards:assign',
    'admins:manage',
    'users:manage',
    'ads:manage',
    'ads:view_all',
    'scans:read_all',
    'scans:read_own',
    'ai:configure',
    'system:metrics',
  ]),
  restricted: new Set<Permission>([
    'cards:read_own',
    'cards:write_own',
    'scans:read_own',
  ]),
  member: new Set<Permission>([]),
};

export const ROLE_PERMISSION_MATRIX: Record<Role, Permission[]> = {
  master: [...PERMISSIONS.master].sort(),
  restricted: [...PERMISSIONS.restricted].sort(),
  member: [...PERMISSIONS.member].sort(),
};

export function isRole(value: unknown): value is Role {
  return value === 'master' || value === 'restricted' || value === 'member';
}

/**
 * Resolves the effective role. The master email is only honoured when the
 * identity's email has been verified by the auth provider.
 */
export function resolveRole(params: {
  email?: string | null;
  emailVerified?: boolean;
  storedRole?: string | null;
  masterEmail: string;
}): Role {
  const email = (params.email || '').trim().toLowerCase();
  const masterEmail = params.masterEmail.trim().toLowerCase();
  if (params.emailVerified && email && email === masterEmail) {
    return 'master';
  }
  return isRole(params.storedRole) ? params.storedRole : 'member';
}

export function can(role: Role, permission: Permission): boolean {
  return PERMISSIONS[role]?.has(permission) ?? false;
}

/**
 * Ownership check for resource-level access. UID wins; email is only a
 * fallback for legacy documents and must match exactly (normalized).
 */
export function ownsCard(
  user: { uid?: string | null; email?: string | null },
  card: { assignedToUid?: string | null; assignedToEmail?: string | null }
): boolean {
  if (user.uid && card.assignedToUid && user.uid === card.assignedToUid) return true;
  const email = (user.email || '').trim().toLowerCase();
  const assigned = (card.assignedToEmail || '').trim().toLowerCase();
  return Boolean(email && assigned && email === assigned);
}

export function canAccessCard(role: Role, user: { uid?: string | null; email?: string | null }, card: Parameters<typeof ownsCard>[1]): boolean {
  if (can(role, 'cards:read_all')) return true;
  if (!can(role, 'cards:read_own')) return false;
  return ownsCard(user, card);
}

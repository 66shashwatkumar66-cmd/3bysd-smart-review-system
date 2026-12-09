import { describe, expect, it } from 'vitest';
import {
  ROLE_PERMISSION_MATRIX,
  can,
  canAccessCard,
  ownsCard,
  resolveRole,
} from '../../server/security/permissions';

const MASTER = 'master@example.com';

describe('role and permission matrix', () => {
  it('only grants master to a verified master email', () => {
    expect(resolveRole({ email: MASTER, emailVerified: true, masterEmail: MASTER })).toBe('master');
    expect(resolveRole({ email: MASTER, emailVerified: false, masterEmail: MASTER })).toBe('member');
    expect(resolveRole({ email: 'other@example.com', emailVerified: true, masterEmail: MASTER, storedRole: 'restricted' })).toBe('restricted');
  });

  it('does not trust an unknown stored role', () => {
    expect(resolveRole({ email: 'x@y.z', emailVerified: true, storedRole: 'superuser', masterEmail: MASTER })).toBe('member');
  });

  it('grants master the administrative permissions', () => {
    expect(can('master', 'cards:write_all')).toBe(true);
    expect(can('master', 'admins:manage')).toBe(true);
    expect(can('master', 'system:metrics')).toBe(true);
    expect(can('restricted', 'admins:manage')).toBe(false);
    expect(can('member', 'cards:read_own')).toBe(false);
  });

  it('enforces immutable matrix contents', () => {
    expect(ROLE_PERMISSION_MATRIX.master).toContain('cards:delete');
    expect(ROLE_PERMISSION_MATRIX.restricted).not.toContain('cards:delete');
    expect(ROLE_PERMISSION_MATRIX.member).toEqual([]);
  });

  it('checks ownership by UID first, then normalized email', () => {
    expect(ownsCard({ uid: 'u1', email: 'a@b.c' }, { assignedToUid: 'u1' })).toBe(true);
    expect(ownsCard({ uid: 'u1', email: 'A@B.C' }, { assignedToEmail: 'a@b.c' })).toBe(true);
    expect(ownsCard({ uid: 'u1', email: 'a@b.c' }, { assignedToUid: 'u2', assignedToEmail: 'x@y.z' })).toBe(false);
  });

  it('gives master access to any card and restricted only to owned cards', () => {
    const card = { assignedToUid: 'u1', assignedToEmail: 'owner@example.com' };
    expect(canAccessCard('master', { uid: 'other', email: 'admin@example.com' }, card)).toBe(true);
    expect(canAccessCard('restricted', { uid: 'u1', email: 'owner@example.com' }, card)).toBe(true);
    expect(canAccessCard('restricted', { uid: 'u2', email: 'intruder@example.com' }, card)).toBe(false);
    expect(canAccessCard('member', { uid: 'u1', email: 'owner@example.com' }, card)).toBe(false);
  });
});

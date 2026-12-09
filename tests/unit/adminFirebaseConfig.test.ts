import { describe, expect, it } from 'vitest';
import { resolveAdminFirebaseTarget } from '../../server/integrations/adminFirestore';

const clientTarget = {
  VITE_FIREBASE_PROJECT_ID: 'test-project',
  VITE_FIRESTORE_DATABASE_ID: 'test-database',
};

describe('Firebase Admin target', () => {
  it('uses the same project and named database as the client', () => {
    expect(
      resolveAdminFirebaseTarget({
        ...clientTarget,
        FIREBASE_ADMIN_PROJECT_ID: 'test-project',
        FIRESTORE_DATABASE_ID: 'test-database',
      })
    ).toEqual({ projectId: 'test-project', databaseId: 'test-database' });
  });

  it('rejects project or database drift rather than silently using another target', () => {
    expect(() =>
      resolveAdminFirebaseTarget({
        ...clientTarget,
        FIREBASE_ADMIN_PROJECT_ID: 'other-project',
      })
    ).toThrow('Firebase Admin project must match VITE_FIREBASE_PROJECT_ID.');

    expect(() =>
      resolveAdminFirebaseTarget({
        ...clientTarget,
        FIRESTORE_DATABASE_ID: 'other-database',
      })
    ).toThrow('Firebase Admin database must match VITE_FIRESTORE_DATABASE_ID.');
  });
});

import { describe, expect, it } from 'vitest';
import { getFirebaseConfig } from '../../server/integrations/firebaseConfig';

describe('firebase configuration', () => {
  it('uses the selected environment values for the client and Firestore database', () => {
    expect(
      getFirebaseConfig({
        VITE_FIREBASE_API_KEY: 'test-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'test.example',
        VITE_FIREBASE_PROJECT_ID: 'test-project',
        VITE_FIREBASE_APP_ID: 'test-app',
        VITE_FIRESTORE_DATABASE_ID: 'test-database',
      })
    ).toMatchObject({
      apiKey: 'test-key',
      authDomain: 'test.example',
      projectId: 'test-project',
      appId: 'test-app',
      firestoreDatabaseId: 'test-database',
    });
  });

  it('uses the backend database environment when no browser-specific value is set', () => {
    expect(getFirebaseConfig({ FIRESTORE_DATABASE_ID: 'server-database' }).firestoreDatabaseId)
      .toBe('server-database');
  });

  it('does not inherit checked-in Firebase settings in production mode', () => {
    const config = getFirebaseConfig({ MODE: 'production' });

    expect(config.projectId).toBe('');
    expect(config.firestoreDatabaseId).toBe('');
    expect(config.storageBucket).toBe('');
    expect(config.oAuthClientId).toBe('');
  });
});

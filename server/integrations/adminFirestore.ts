import type { App } from 'firebase-admin/app';
import type { Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import { getFirebaseConfig } from './firebaseConfig';

/**
 * Optional Firebase Admin SDK integration.
 *
 * Admin credentials are never hardcoded or committed. The server uses:
 *   1. FIREBASE_ADMIN_PROJECT_ID / FIREBASE_ADMIN_CLIENT_EMAIL /
 *      FIREBASE_ADMIN_PRIVATE_KEY (explicit service account), or
 *   2. Application Default Credentials (Cloud Run / Workload Identity), or
 *   3. the Firestore emulator (FIRESTORE_EMULATOR_HOST) for local tests.
 *
 * When none of those are configured we return null and the caller falls back
 * to the legacy client path. That keeps local development working while making
 * the secure path the default in production.
 */

let adminAppPromise: Promise<App | null> | null = null;
let firestorePromise: Promise<Firestore | null> | null = null;
let authPromise: Promise<Auth | null> | null = null;

function hasExplicitCredentials(): boolean {
  return Boolean(
    process.env.FIREBASE_ADMIN_PROJECT_ID &&
      process.env.FIREBASE_ADMIN_CLIENT_EMAIL &&
      process.env.FIREBASE_ADMIN_PRIVATE_KEY
  );
}

function hasEmulator(): boolean {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST);
}

function hasAdc(): boolean {
  return Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.GCLOUD_PROJECT ||
      process.env.K_SERVICE ||
      process.env.FUNCTION_TARGET
  );
}

export function isAdminFirestoreConfigured(): boolean {
  return hasExplicitCredentials() || hasEmulator() || hasAdc();
}

export function resolveAdminFirebaseTarget(
  env: Record<string, string | undefined> = process.env
) {
  const clientConfig = getFirebaseConfig(env);
  const projectId =
    env.FIREBASE_ADMIN_PROJECT_ID ||
    env.GOOGLE_CLOUD_PROJECT ||
    env.GCLOUD_PROJECT ||
    clientConfig.projectId;
  const databaseId = env.FIRESTORE_DATABASE_ID || clientConfig.firestoreDatabaseId;

  if (projectId !== clientConfig.projectId) {
    throw new Error('Firebase Admin project must match VITE_FIREBASE_PROJECT_ID.');
  }
  if (databaseId !== clientConfig.firestoreDatabaseId) {
    throw new Error('Firebase Admin database must match VITE_FIRESTORE_DATABASE_ID.');
  }

  return { projectId, databaseId };
}

async function initAdminApp(): Promise<App | null> {
  if (!isAdminFirestoreConfigured()) return null;

  const { projectId } = resolveAdminFirebaseTarget();

  try {
    const { getApps, initializeApp, cert, applicationDefault } = await import('firebase-admin/app');

    const appName = 'server-admin';
    const existing = getApps().find((app) => app.name === appName);
    if (existing) return existing;

    return initializeApp(
      {
        projectId,
        credential: hasExplicitCredentials()
          ? cert({
              projectId: process.env.FIREBASE_ADMIN_PROJECT_ID,
              clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
              privateKey: String(process.env.FIREBASE_ADMIN_PRIVATE_KEY).replace(/\\n/g, '\n'),
            })
          : applicationDefault(),
      },
      appName
    );
  } catch (err) {
    console.warn(
      '[Server] Firebase Admin SDK unavailable; falling back to client SDK:',
      (err as Error)?.message
    );
    return null;
  }
}

/** Lazily initializes and returns the shared Admin app (or null when unconfigured). */
export function getAdminApp(): Promise<App | null> {
  if (!adminAppPromise) {
    adminAppPromise = initAdminApp();
  }
  return adminAppPromise;
}

/** Lazily initializes and returns the Admin Firestore instance. */
export function getAdminFirestore(): Promise<Firestore | null> {
  if (!firestorePromise) {
    firestorePromise = (async () => {
      const app = await getAdminApp();
      if (!app) return null;
      try {
        const { getFirestore } = await import('firebase-admin/firestore');
        const { databaseId } = resolveAdminFirebaseTarget();
        return databaseId && databaseId !== '(default)'
          ? getFirestore(app, databaseId)
          : getFirestore(app);
      } catch (err) {
        console.warn('[Server] Admin Firestore unavailable:', (err as Error)?.message);
        return null;
      }
    })();
  }
  return firestorePromise;
}

/** Lazily initializes and returns the Admin Auth instance. */
export function getAdminAuth(): Promise<Auth | null> {
  if (!authPromise) {
    authPromise = (async () => {
      const app = await getAdminApp();
      if (!app) return null;
      try {
        const { getAuth } = await import('firebase-admin/auth');
        return getAuth(app);
      } catch (err) {
        console.warn('[Server] Admin Auth unavailable:', (err as Error)?.message);
        return null;
      }
    })();
  }
  return authPromise;
}

/** Test helper. */
export function resetAdminFirestoreCache(): void {
  adminAppPromise = null;
  firestorePromise = null;
  authPromise = null;
}

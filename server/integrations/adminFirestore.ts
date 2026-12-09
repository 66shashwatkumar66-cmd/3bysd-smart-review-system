import type { Firestore } from 'firebase-admin/firestore';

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
 * to the legacy unauthenticated client path. That keeps local development
 * working while making the secure path the default in production.
 */

let cached: Promise<Firestore | null> | null = null;

function hasExplicitCredentials(): boolean {
  return Boolean(
    process.env.FIREBASE_ADMIN_PROJECT_ID &&
      process.env.FIREBASE_ADMIN_CLIENT_EMAIL &&
      process.env.FIREBASE_ADMIN_PRIVATE_KEY
  );
}

function hasEmulator(): boolean {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST);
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

async function initAdminFirestore(): Promise<Firestore | null> {
  if (!isAdminFirestoreConfigured()) return null;

  try {
    const { getApps, initializeApp, cert, applicationDefault } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');

    const appName = 'server-admin';
    const existing = getApps().find((app) => app.name === appName);
    const adminApp =
      existing ||
      initializeApp(
        {
          projectId:
            process.env.FIREBASE_ADMIN_PROJECT_ID ||
            process.env.GOOGLE_CLOUD_PROJECT ||
            process.env.GCLOUD_PROJECT,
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

    return getFirestore(adminApp);
  } catch (err) {
    console.warn('[Server] Firebase Admin SDK unavailable; falling back to client SDK:', (err as Error)?.message);
    return null;
  }
}

/** Lazily initializes and returns the Admin Firestore instance. */
export function getAdminFirestore(): Promise<Firestore | null> {
  if (!cached) {
    cached = initAdminFirestore();
  }
  return cached;
}

/** Test helper. */
export function resetAdminFirestoreCache(): void {
  cached = null;
}

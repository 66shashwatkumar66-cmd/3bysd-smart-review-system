export type FirebaseEnvironment = Record<string, string | undefined>;

export interface FirebaseConfigDefaults {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  oAuthClientId?: string;
  recaptchaSiteKey?: string;
}

export function getFirebaseConfig(
  env: FirebaseEnvironment,
  defaults: FirebaseConfigDefaults = {}
) {
  const isProduction =
    env.MODE === 'production' ||
    env.NODE_ENV === 'production' ||
    env.VERCEL_ENV === 'production';
  const fallback = (value: string | undefined) => (isProduction ? '' : value || '');

  return {
    apiKey: env.VITE_FIREBASE_API_KEY || fallback(defaults.apiKey) || '',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || fallback(defaults.authDomain) || '',
    projectId: env.VITE_FIREBASE_PROJECT_ID || fallback(defaults.projectId) || '',
    appId: env.VITE_FIREBASE_APP_ID || fallback(defaults.appId) || '',
    firestoreDatabaseId:
      env.VITE_FIRESTORE_DATABASE_ID ||
      env.FIRESTORE_DATABASE_ID ||
      fallback(defaults.firestoreDatabaseId) ||
      '',
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || fallback(defaults.storageBucket),
    messagingSenderId:
      env.VITE_FIREBASE_MESSAGING_SENDER_ID || fallback(defaults.messagingSenderId),
    measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || fallback(defaults.measurementId),
    oAuthClientId:
      env.VITE_FIREBASE_OAUTH_CLIENT_ID || fallback(defaults.oAuthClientId),
    recaptchaSiteKey:
      env.VITE_FIREBASE_RECAPTCHA_SITE_KEY || fallback(defaults.recaptchaSiteKey),
  };
}

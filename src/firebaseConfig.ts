import appletConfig from '../firebase-applet-config.json';
import { getFirebaseConfig } from './firebaseEnvironment';

export const firebaseConfig = import.meta.env.PROD
  ? {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
      appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
      firestoreDatabaseId: import.meta.env.VITE_FIRESTORE_DATABASE_ID || '',
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
      oAuthClientId: import.meta.env.VITE_FIREBASE_OAUTH_CLIENT_ID,
      recaptchaSiteKey: import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY,
    }
  : getFirebaseConfig(import.meta.env, appletConfig);

import express from 'express';
import { getApps, initializeApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  updateDoc,
} from 'firebase/firestore';
import { getFirebaseConfig } from '../../server/integrations/firebaseConfig';
import type { Advertisement, CardRecord } from '../../src/types';
import { isSubscriptionAccessible } from '../../src/utils/subscription';
import { createPublicRouter } from '../../server/http/publicRouter';
import { createLogger } from '../../server/observability/logger';
import { getAdminFirestore } from '../../server/integrations/adminFirestore';
import { createScanRecorder } from '../../server/services/scanRecorder';
import { sanitizePublicCard } from '../../server/services/publicCard';

if (process.env.VERCEL_ENV === 'production' || process.env.NODE_ENV === 'production') {
  const required = [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_APP_ID',
    'VITE_FIRESTORE_DATABASE_ID',
  ];
  const missing = required.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Production public API requires Firebase configuration: ${missing.join(', ')}`);
  }
}

const firebaseConfig = getFirebaseConfig(process.env);
const firebaseApp =
  getApps().find((app) => app.name === 'public-api') ||
  initializeApp(firebaseConfig, 'public-api');
const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId)
  : getFirestore(firebaseApp);
const logger = createLogger({ service: 'public-api' });
const scanRecorder = createScanRecorder({
  getAdminDb: getAdminFirestore,
  clientDb: db,
  logger,
});

const app = express();
app.use(express.json({ limit: '5kb' }));
app.use(
  '/api/public',
  createPublicRouter({
    getCard: async (id) => {
      const snap = await getDoc(doc(db, 'cards', id));
      return {
        card: snap.exists()
          ? ({ id: snap.id, ...snap.data() } as CardRecord)
          : null,
      };
    },
    getSubscription: isSubscriptionAccessible,
    sanitizeCard: sanitizePublicCard,
    recordScan: (input) => scanRecorder.record(input),
    listAds: async () => {
      const snap = await getDocs(collection(db, 'ads'));
      return snap.docs.map((item) => ({ id: item.id, ...item.data() }) as Advertisement);
    },
    recordAdMetric: async (id, metric) => {
      const field = metric === 'impression' ? 'impressions' : 'clicks';
      await updateDoc(doc(db, 'ads', id), { [field]: increment(1) });
      return true;
    },
    logger,
  })
);

export default app;

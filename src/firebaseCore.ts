import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

// Firebase app + Firestore only. Kept free of `firebase/auth` so the public
// review page (the path every QR/NFC scan hits) never downloads the Auth SDK.
export const app = initializeApp(firebaseConfig);

let firestoreInstance;
try {
  firestoreInstance = firebaseConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
} catch {
  firestoreInstance = getFirestore(app);
}

export { firebaseConfig };
export const db = firestoreInstance;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

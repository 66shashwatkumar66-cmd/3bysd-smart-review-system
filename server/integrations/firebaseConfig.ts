import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  getFirebaseConfig as resolveFirebaseConfig,
  type FirebaseConfigDefaults,
  type FirebaseEnvironment,
} from '../../src/firebaseEnvironment';

export function getFirebaseConfig(env: FirebaseEnvironment = process.env) {
  const isProduction =
    env.MODE === 'production' ||
    env.NODE_ENV === 'production' ||
    env.VERCEL_ENV === 'production';
  const defaults: FirebaseConfigDefaults = isProduction
    ? {}
    : JSON.parse(
        readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
      );
  return resolveFirebaseConfig(env, defaults);
}

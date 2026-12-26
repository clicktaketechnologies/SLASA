import { initializeApp } from 'firebase/app';
import { initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { connectFirestoreEmulator } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
// Use the provided firestoreDatabaseId if it exists, otherwise default to '(default)'
const databaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)';
// Long polling works around WebSocket blocking in sandboxed iframe
// previews (AI Studio). It is harmless on Firebase Hosting.
export const db = initializeFirestore(app, {
  experimentalForceLongPolling: true,
}, databaseId);
export const auth = getAuth(app);

// NOTE: firebase-applet-config.json carries the full 39-char web API key.
// Firebase web API keys are public client identifiers (they ship in every
// deployed build regardless) — access to data is gated by Authentication +
// the hardened firestore.rules, not by this key. If you fork the repo,
// replace the whole file with the config from your own Firebase console
// (Project settings → General → Your apps → Web app).
const useEmulators = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true';

// Local emulator support: run `firebase emulators:start` then the dev
// server — connects automatically, never in production builds.
if (useEmulators) {
  try {
    if (!/^AIza[0-9A-Za-z_-]{35}$/.test(firebaseConfig.apiKey ?? '')) {
      // eslint-disable-next-line no-console
      console.warn('firebase-applet-config.json has an invalid API key — using emulator dummy key.');
    }
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  } catch {
    /* already connected */
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  code: string;
  operationType: OperationType;
  path: string | null;
}

/**
 * Normalised error logging. v1 dumped the full auth object (e-mails,
 * provider data) into the console — a PII leak on shared devices.
 * v2 logs only the error code, message and target path.
 */
export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const err = error as { code?: string; message?: string } | null;
  const errInfo: FirestoreErrorInfo = {
    error: err?.message ?? String(error),
    code: err?.code ?? 'unknown',
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// One-shot connectivity probe, dev only (v1 logged on every page load).
if (import.meta.env.DEV) {
  (async () => {
    try {
      await getDocFromServer(doc(db, 'pages', 'health-check'));
      console.info('Firestore connection OK:', databaseId);
    } catch (error) {
      // 'not-found' means the connection itself works
      const code = (error as { code?: string })?.code ?? '';
      if (code.includes('not-found')) {
        console.info('Firestore connection OK (empty health-check doc)');
      } else {
        console.warn('Firestore connection check failed:', code);
      }
    }
  })();
}

export default app;

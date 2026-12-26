// ============================================================
// SLASA Academy — client data & auth entrypoints
// ============================================================
// v3: Firebase Auth + Firestore have been fully replaced by the
// Turso-backed API. This module now provides drop-in stand-ins:
//
//   db    — inert token. Every firestore call site passes it as
//           the first argument to collection()/doc()/etc., which
//           are now served by src/lib/firestoreShim.ts (aliased
//           in vite.config.ts from 'firebase/firestore').
//   auth  — session singleton kept in sync by AuthContext.
//           Portals read auth.currentUser (uid / email /
//           displayName) exactly as they did with Firebase.
//
// Real TypeScript types still come from the firebase package
// (devDependency, types-only) so all 36 call sites keep
// compiling unchanged.
// ============================================================
import type { Firestore } from 'firebase/firestore';
import type { SessionUser } from './lib/api';

// Inert database token — the runtime implementation is the
// Turso-backed REST shim; type-checking sees a Firestore.
export const db = {} as unknown as Firestore;

// ---------------- auth singleton ----------------
type AuthListener = (user: SessionUser | null) => void;

class AuthSingleton {
  currentUser: SessionUser | null = null;
  private listeners = new Set<AuthListener>();

  _setUser(user: SessionUser | null): void {
    this.currentUser = user;
    this.listeners.forEach((cb) => cb(user));
  }

  onAuthStateChanged(cb: AuthListener): () => void {
    this.listeners.add(cb);
    cb(this.currentUser);
    return () => this.listeners.delete(cb);
  }
}

export const auth = new AuthSingleton();

// ---------------- error normalisation (unchanged API) ----------------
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
 * Normalised error logging — logs only the error code, message
 * and target path (no PII), then re-throws for the caller's
 * catch block.
 */
export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const err = error as { code?: string; message?: string } | null;
  const errInfo: FirestoreErrorInfo = {
    error: err?.message ?? String(error),
    code: err?.code ?? 'unknown',
    operationType,
    path,
  };
  console.error('Database Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

if (import.meta.env.DEV) {
  // eslint-disable-next-line no-console
  console.info('SLASA data layer: Turso API mode (no Firebase SDK in the bundle)');
}

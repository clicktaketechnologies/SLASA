// ============================================================
// SLASA Academy — Firestore compatibility layer over the
// Turso-backed API (/api/data/**)
// ============================================================
// vite.config.ts aliases 'firebase/firestore' to this module,
// so every existing call site (36 files) keeps working with
// zero source changes while all reads/writes now go through
// the API server (Express + Turso) instead of Firestore.
//
// TypeScript still resolves TYPES from the real firebase
// package (kept in devDependencies), so type-checking is
// unchanged. Only the runtime is swapped.
//
// Realtime: onSnapshot() = immediate fetch + polling every 4s
// (the app's admin panels and public pages poll the same
// collections Firestore pushed updates for).
// ============================================================

const API_BASE: string = (import.meta.env.VITE_API_URL as string | undefined) || '';
const POLL_MS = 4000;

// ---------------- Timestamp (Firestore-compatible) ----------------
export class Timestamp {
  seconds: number;
  nanoseconds: number;
  constructor(seconds: number, nanoseconds = 0) {
    this.seconds = Math.floor(seconds);
    this.nanoseconds = nanoseconds;
  }
  toDate(): Date {
    return new Date(this.toMillis());
  }
  toMillis(): number {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
  }
  isEqual(other: unknown): boolean {
    return other instanceof Timestamp && other.toMillis() === this.toMillis();
  }
  static now(): Timestamp {
    return Timestamp.fromMillis(Date.now());
  }
  static fromDate(date: Date): Timestamp {
    return Timestamp.fromMillis(date.getTime());
  }
  static fromMillis(ms: number): Timestamp {
    return new Timestamp(Math.floor(ms / 1000), Math.floor((ms % 1000) * 1e6));
  }
}

// ---------------- field-value sentinels ----------------
export function serverTimestamp(): Timestamp {
  return Timestamp.now();
}
export function increment(n: number): { __type: 'increment'; n: number } {
  return { __type: 'increment', n };
}
export function arrayUnion(...items: unknown[]): { __type: 'arrayUnion'; items: unknown[] } {
  return { __type: 'arrayUnion', items };
}
export function arrayRemove(...items: unknown[]): { __type: 'arrayRemove'; items: unknown[] } {
  return { __type: 'arrayRemove', items };
}
export function deleteField(): { __type: 'deleteField' } {
  return { __type: 'deleteField' };
}

// ---------------- (de)serialisation ----------------
function prepareForWrite(value: any): any {
  if (value == null) return value;
  if (value instanceof Date) return { __type: 'date', iso: value.toISOString() };
  if (value instanceof Timestamp) return { __type: 'date', iso: new Date(value.toMillis()).toISOString() };
  if (Array.isArray(value)) return value.map(prepareForWrite);
  if (typeof value === 'object') {
    if (value.__type) return value; // sentinels pass through
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) out[k] = prepareForWrite(v);
    return out;
  }
  return value;
}

function fromServer(value: any): any {
  if (value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(fromServer);
  if (value.__type === 'date' && typeof value.iso === 'string') {
    return Timestamp.fromMillis(new Date(value.iso).getTime());
  }
  if (value.__type) return value;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) out[k] = fromServer(v);
  return out;
}

// ---------------- refs & constraints ----------------
export interface CollectionRef {
  type: 'collection';
  path: string;
}
export interface DocRef {
  type: 'doc';
  collection: string;
  id: string;
}
interface WhereConstraint { kind: 'where'; field: string; op: string; value: any; }
interface OrderConstraint { kind: 'orderBy'; field: string; dir: 'asc' | 'desc'; }
interface LimitConstraint { kind: 'limit'; n: number; }
export type QueryConstraint = WhereConstraint | OrderConstraint | LimitConstraint;

export interface QueryRef {
  type: 'query';
  collection: string;
  where: WhereConstraint[];
  orderBy: OrderConstraint | null;
  limit: LimitConstraint | null;
}

export function collection(_db: unknown, ...segments: (string | undefined)[]): CollectionRef {
  const path = segments.filter(Boolean).join('/');
  return { type: 'collection', path };
}

export function doc(_db: unknown, ...segments: (string | undefined)[]): DocRef {
  const parts = segments.filter(Boolean) as string[];
  if (parts.length === 0) throw new Error('doc() needs a collection path');
  const id = parts.length === 1 ? generateId() : parts[parts.length - 1];
  const coll = parts.slice(0, -1).join('/');
  return { type: 'doc', collection: coll, id };
}

export function where(field: string, op: string, value: any): QueryConstraint {
  return { kind: 'where', field, op, value: prepareForWrite(value) };
}
export function orderBy(field: string, dir: 'asc' | 'desc' = 'asc'): QueryConstraint {
  return { kind: 'orderBy', field, dir };
}
export function limit(n: number): QueryConstraint {
  return { kind: 'limit', n };
}

export function query(ref: CollectionRef | QueryRef, ...constraints: QueryConstraint[]): QueryRef {
  const base: QueryRef =
    ref.type === 'collection'
      ? { type: 'query', collection: ref.path, where: [], orderBy: null, limit: null }
      : { type: 'query', collection: ref.collection, where: [...ref.where], orderBy: ref.orderBy, limit: ref.limit };
  for (const c of constraints) {
    if (c.kind === 'where') base.where.push(c);
    else if (c.kind === 'orderBy') base.orderBy = c;
    else base.limit = c;
  }
  return base;
}

// ---------------- fetch plumbing ----------------
export class FirestoreLikeError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function apiFetch(method: string, path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) throw new FirestoreLikeError(data?.code || 'unknown', data?.message || `Request failed (${res.status})`);
  return data;
}

function generateId(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function queryUrl(ref: QueryRef): string {
  const params = new URLSearchParams();
  if (ref.where.length) params.set('where', JSON.stringify(ref.where.map((w) => [w.field, w.op, w.value])));
  if (ref.orderBy) params.set('orderBy', JSON.stringify([ref.orderBy.field, ref.orderBy.dir]));
  if (ref.limit) params.set('limit', String(ref.limit.n));
  const qs = params.toString();
  return `/api/data/${ref.collection}${qs ? `?${qs}` : ''}`;
}

// ---------------- snapshots ----------------
export interface DocumentData { [field: string]: any; }

export interface DocumentSnapshot {
  id: string;
  ref: DocRef;
  exists: () => boolean;
  data: () => DocumentData | undefined;
}

export interface QuerySnapshot {
  docs: DocumentSnapshot[];
  size: number;
  empty: boolean;
  forEach: (cb: (snap: DocumentSnapshot) => void) => void;
}

function makeDocSnap(ref: DocRef, data: any | null): DocumentSnapshot {
  return {
    id: ref.id,
    ref,
    exists: () => data != null,
    data: () => (data == null ? undefined : fromServer(data)),
  };
}

function makeQuerySnap(collectionPath: string, docs: Array<{ id: string; data: any }>): QuerySnapshot {
  const snaps = docs.map((d) => makeDocSnap({ type: 'doc', collection: collectionPath, id: d.id }, d.data));
  return {
    docs: snaps,
    size: snaps.length,
    empty: snaps.length === 0,
    forEach: (cb: (s: DocumentSnapshot) => void) => snaps.forEach(cb),
  };
}

// ---------------- reads ----------------
export async function getDoc(ref: DocRef): Promise<DocumentSnapshot> {
  try {
    const r = await apiFetch('GET', `/api/data/${ref.collection}/${encodeURIComponent(ref.id)}`);
    return makeDocSnap(ref, r.data);
  } catch (e: any) {
    if (e?.code === 'not-found') return makeDocSnap(ref, null);
    throw e;
  }
}
export const getDocFromServer = getDoc;

export async function getDocs(ref: CollectionRef | QueryRef): Promise<QuerySnapshot> {
  const q: QueryRef =
    ref.type === 'collection'
      ? { type: 'query', collection: ref.path, where: [], orderBy: null, limit: null }
      : ref;
  const r = await apiFetch('GET', queryUrl(q));
  return makeQuerySnap(q.collection, r.docs || []);
}

// ---------------- writes ----------------
export async function setDoc(ref: DocRef, data: DocumentData, options?: { merge?: boolean }): Promise<void> {
  await apiFetch('PUT', `/api/data/${ref.collection}/${encodeURIComponent(ref.id)}`, {
    data: prepareForWrite(data),
    merge: !!options?.merge,
  });
}

export async function updateDoc(ref: DocRef, patch: DocumentData): Promise<void> {
  await apiFetch('PATCH', `/api/data/${ref.collection}/${encodeURIComponent(ref.id)}`, {
    data: prepareForWrite(patch),
  });
}

export async function addDoc(collRef: CollectionRef, data: DocumentData): Promise<{ id: string }> {
  const r = await apiFetch('POST', `/api/data/${collRef.path}`, { data: prepareForWrite(data) });
  return { id: r.id };
}

export async function deleteDoc(ref: DocRef): Promise<void> {
  await apiFetch('DELETE', `/api/data/${ref.collection}/${encodeURIComponent(ref.id)}`);
}

// ---------------- realtime (polling) ----------------
export function onSnapshot(
  target: DocRef | CollectionRef | QueryRef,
  callback: (snapshot: any) => void,
  onError?: (error: Error) => void
): () => void {
  let active = true;
  let timer: ReturnType<typeof setInterval> | null = null;

  const poll = async () => {
    try {
      if (target.type === 'doc') {
        const snap = await getDoc(target);
        if (active) callback(snap);
      } else {
        const snap = await getDocs(target as CollectionRef | QueryRef);
        if (active) callback(snap);
      }
    } catch (e) {
      if (active && onError) onError(e as Error);
    }
  };

  poll();
  timer = setInterval(poll, POLL_MS);

  return () => {
    active = false;
    if (timer) clearInterval(timer);
  };
}

// ---------------- batch & transactions ----------------
export interface WriteBatch {
  set: (ref: DocRef, data: DocumentData, options?: { merge?: boolean }) => void;
  update: (ref: DocRef, patch: DocumentData) => void;
  delete: (ref: DocRef) => void;
  commit: () => Promise<void>;
}

export function writeBatch(_db: unknown): WriteBatch {
  const ops: Array<{ type: 'set' | 'update' | 'delete'; collection: string; id: string; data?: any; merge?: boolean }> = [];
  return {
    set(ref, data, options) {
      ops.push({ type: 'set', collection: ref.collection, id: ref.id, data: prepareForWrite(data), merge: !!options?.merge });
    },
    update(ref, patch) {
      ops.push({ type: 'update', collection: ref.collection, id: ref.id, data: prepareForWrite(patch) });
    },
    delete(ref) {
      ops.push({ type: 'delete', collection: ref.collection, id: ref.id });
    },
    async commit() {
      if (ops.length) await apiFetch('POST', '/api/data/batch', { ops });
    },
  };
}

export async function runTransaction<T>(_db: unknown, updateFn: (tx: any) => Promise<T>): Promise<T> {
  const ops: Array<{ type: 'set' | 'update' | 'delete'; collection: string; id: string; data?: any; merge?: boolean }> = [];
  const tx = {
    get: (ref: DocRef) => getDoc(ref),
    set: (ref: DocRef, data: DocumentData, options?: { merge?: boolean }) => {
      ops.push({ type: 'set', collection: ref.collection, id: ref.id, data: prepareForWrite(data), merge: !!options?.merge });
    },
    update: (ref: DocRef, patch: DocumentData) => {
      ops.push({ type: 'update', collection: ref.collection, id: ref.id, data: prepareForWrite(patch) });
    },
    delete: (ref: DocRef) => {
      ops.push({ type: 'delete', collection: ref.collection, id: ref.id });
    },
  };
  const result = await updateFn(tx);
  if (ops.length) await apiFetch('POST', '/api/data/batch', { ops });
  return result;
}

// ---------------- type re-exports (compat) ----------------
// The 36 call sites type-check against the REAL firebase
// package types (moduleResolution → node_modules/firebase);
// these runtime-safe aliases exist only for local typing.
export type { QueryRef as Query };

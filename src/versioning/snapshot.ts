// ============================================================
// SLASA Academy — Snapshot Engine
//
// Captures point-in-time snapshots of the CONTENT & CONFIG
// collections (settings, courses, pages, staff, testimonials,
// faqs, news, notification_templates) plus doc-count stats for
// operational collections, and stores them in Firestore:
//
//   system_snapshots/{id}                 → metadata (+ inline data)
//   system_snapshots/{id}/chunks/{n}      → payload when > 750 KB
//
// Snapshots are stored in Firestore (cloud) — never inside the
// ephemeral build output (dist/) — so redeployments can never
// wipe them. Downloads are plain JSON files.
//
// Restore policy (zero data loss):
//   • snapshot docs are upserted back over the live docs,
//   • live docs created AFTER the snapshot are flagged
//     `archivedAfterRollback: true` and hidden — never deleted,
//   • operational records (leads/students/payments…) are never
//     touched by a rollback.
// ============================================================

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
  orderBy,
  query,
  limit as fbLimit,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { logAudit } from '../lib/audit';
import {
  ReleaseActor,
  SNAPSHOT_CHUNK_LIMIT,
  SNAPSHOT_CONTENT_COLLECTIONS,
  SNAPSHOT_COUNT_ONLY_COLLECTIONS,
  SnapshotData,
  SnapshotMeta,
  SnapshotTrigger,
  SYSTEM_SNAPSHOTS_COL,
} from './version';
import { assertNotPreview } from './preview';

function currentActor(): ReleaseActor {
  const u = auth.currentUser;
  return {
    uid: u?.uid ?? 'system',
    name: u?.displayName || (u?.email ? u.email.split('@')[0] : 'System'),
  };
}

function actorFrom(actor?: ReleaseActor): ReleaseActor {
  return actor ?? currentActor();
}

/** FNV-1a checksum for quick integrity display (not cryptographic). */
function checksumOf(payload: unknown): string {
  const json = JSON.stringify(payload);
  let h = 0x811c9dc5;
  for (let i = 0; i < json.length; i++) {
    h ^= json.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function byteSize(value: unknown): number {
  return new Blob([JSON.stringify(value)]).size;
}

function snapshotDocId(): string {
  return `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Strip the synthetic `id` key before writing a doc back to Firestore. */
function withoutId(docData: { id: string } & Record<string, unknown>): Record<string, unknown> {
  const { id: _ignored, ...rest } = docData;
  return rest;
}

// ---------------- capture ----------------

export interface CaptureOptions {
  trigger: SnapshotTrigger;
  version: string;
  schemaVersion: number;
  actor?: ReleaseActor;
  /** Skip the audit log (used by the seed script / internal calls). */
  silent?: boolean;
}

/**
 * Capture a full content/config snapshot. Returns the stored
 * metadata. Runs OUTSIDE any transaction (it must not fail the
 * transaction that follows), but reads are consistent-enough for
 * config data.
 */
export async function captureSnapshot(opts: CaptureOptions): Promise<SnapshotMeta> {
  assertNotPreview('Capturing a snapshot');
  const actor = actorFrom(opts.actor);

  const data: SnapshotData = {};
  const stats: Record<string, number> = {};

  for (const name of SNAPSHOT_CONTENT_COLLECTIONS) {
    const snap = await getDocs(collection(db, name));
    stats[name] = snap.size;
    data[name] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }));
  }
  for (const name of SNAPSHOT_COUNT_ONLY_COLLECTIONS) {
    try {
      const snap = await getDocs(collection(db, name));
      stats[name] = snap.size;
    } catch {
      stats[name] = -1; // read-denied (fine: counts are informational)
    }
  }

  const size = byteSize(data);
  const id = snapshotDocId();
  // NOTE: the doc itself carries only the validated metadata keys —
  // the id lives in the document path (rules keep hasOnly strict).
  const base: Omit<SnapshotMeta, 'data' | 'created_at' | 'id'> = {
    version: opts.version,
    schema_version: opts.schemaVersion,
    trigger: opts.trigger,
    created_by: actor,
    size_bytes: size,
    chunk_count: 1,
    collection_stats: stats,
    checksum: checksumOf(data),
  };

  // Firestore documents are capped at 1 MiB — chunk large payloads.
  if (size <= SNAPSHOT_CHUNK_LIMIT) {
    await setDoc(doc(db, SYSTEM_SNAPSHOTS_COL, id), { ...base, created_at: serverTimestamp(), data });
  } else {
    // Greedy per-collection chunking.
    const chunks: SnapshotData[] = [];
    let current: SnapshotData = {};
    let currentSize = 0;
    for (const name of Object.keys(data)) {
      const part = { [name]: data[name] };
      const partSize = byteSize(part);
      if (currentSize + partSize > SNAPSHOT_CHUNK_LIMIT && Object.keys(current).length > 0) {
        chunks.push(current);
        current = {};
        currentSize = 0;
      }
      current[name] = data[name];
      currentSize += partSize;
    }
    if (Object.keys(current).length > 0) chunks.push(current);

    await setDoc(doc(db, SYSTEM_SNAPSHOTS_COL, id), {
      ...base,
      chunk_count: chunks.length,
      created_at: serverTimestamp(),
      data: null,
    });
    for (let i = 0; i < chunks.length; i++) {
      await setDoc(doc(db, SYSTEM_SNAPSHOTS_COL, id, 'chunks', String(i)), {
        index: i,
        collections: chunks[i],
      });
    }
  }

  if (!opts.silent) {
    await logAudit('snapshot.capture', 'system_snapshots', id, `${opts.trigger} snapshot for ${opts.version} (${size} bytes)`);
  }

  return { id, ...base, created_at: null, data: size <= SNAPSHOT_CHUNK_LIMIT ? data : null };
}

// ---------------- read ----------------

export async function getSnapshotMeta(id: string): Promise<SnapshotMeta | null> {
  const snap = await getDoc(doc(db, SYSTEM_SNAPSHOTS_COL, id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as Omit<SnapshotMeta, 'id'>) };
}

/** Load a snapshot's full data payload (inline or chunked). */
export async function loadSnapshotData(id: string): Promise<SnapshotData | null> {
  const meta = await getSnapshotMeta(id);
  if (!meta) return null;
  if (meta.data && Object.keys(meta.data).length > 0) return meta.data;

  const chunksSnap = await getDocs(
    query(collection(db, SYSTEM_SNAPSHOTS_COL, id, 'chunks'), orderBy('index', 'asc'))
  );
  if (chunksSnap.empty) return meta.data ?? null;
  const merged: SnapshotData = {};
  chunksSnap.docs.forEach((d) => {
    const part = (d.data().collections ?? {}) as SnapshotData;
    Object.keys(part).forEach((name) => {
      merged[name] = part[name];
    });
  });
  return merged;
}

// ---------------- download ----------------

/** Export a snapshot as a JSON backup file to the admin's machine. */
export async function downloadSnapshot(id: string): Promise<void> {
  assertNotPreview('Downloading a snapshot');
  const meta = await getSnapshotMeta(id);
  if (!meta) throw new Error(`Snapshot ${id} not found.`);
  const data = await loadSnapshotData(id);
  const exportPayload = {
    kind: 'slasa-snapshot',
    exported_at: new Date().toISOString(),
    meta: { ...meta, data: undefined },
    data,
  };
  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `slasa-snapshot-${meta.version}-${id}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  await logAudit('snapshot.download', 'system_snapshots', id, `Downloaded snapshot for ${meta.version}`);
}

// ---------------- restore ----------------

export interface RestoreResult {
  targetSnapshotId: string;
  safetySnapshotId: string;
  restoredCollections: string[];
  archivedDocs: number;
}

/**
 * Safely restore a snapshot's content/config data.
 *  1. capture a safety snapshot of the CURRENT live state,
 *  2. upsert the target snapshot's docs,
 *  3. flag (never delete) live docs created after the snapshot.
 * Operational records are never touched.
 */
export async function restoreSnapshot(
  id: string,
  targetVersion: string,
  targetSchema: number,
  actor?: ReleaseActor
): Promise<RestoreResult> {
  assertNotPreview('Restoring a snapshot');

  // 1. safety backup of the current live state first
  const safety = await captureSnapshot({
    trigger: 'pre_rollback',
    version: targetVersion,
    schemaVersion: targetSchema,
    actor,
  });

  // 2. load + re-apply the target snapshot
  const data = await loadSnapshotData(id);
  if (!data) throw new Error(`Snapshot ${id} has no restorable payload.`);

  let archivedDocs = 0;
  const restoredCollections: string[] = [];

  for (const name of SNAPSHOT_CONTENT_COLLECTIONS) {
    const snapDocs = data[name] ?? [];
    if (snapDocs.length === 0) continue;
    restoredCollections.push(name);

    const snapIds = new Set(snapDocs.map((d) => d.id));
    const live = await getDocs(collection(db, name));

    let batch = writeBatch(db);
    let ops = 0;

    // flag live docs that do not exist in the snapshot (kept, hidden)
    for (const liveDoc of live.docs) {
      if (snapIds.has(liveDoc.id)) continue;
      if (liveDoc.data().archivedAfterRollback === true) continue; // already flagged
      batch.set(liveDoc.ref, { archivedAfterRollback: true }, { merge: true });
      ops++;
      archivedDocs++;
      if (ops >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }

    // upsert the snapshot's docs
    for (const snapDoc of snapDocs) {
      batch.set(doc(db, name, snapDoc.id), withoutId(snapDoc), { merge: true });
      ops++;
      if (ops >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }

    if (ops > 0) await batch.commit();
  }

  await logAudit(
    'snapshot.restore',
    'system_snapshots',
    id,
    `Restored ${restoredCollections.length} collections to ${targetVersion}; ${archivedDocs} newer docs archived (not deleted); safety snapshot ${safety.id}`
  );

  return {
    targetSnapshotId: id,
    safetySnapshotId: safety.id,
    restoredCollections,
    archivedDocs,
  };
}

/** Stats helper used by the Versions page hero. */
export async function getSnapshotStats(): Promise<{ total: number; bytes: number }> {
  const snap = await getDocs(
    query(collection(db, SYSTEM_SNAPSHOTS_COL), orderBy('created_at', 'desc'), fbLimit(50))
  );
  let bytes = 0;
  snap.docs.forEach((d) => {
    bytes += (d.data().size_bytes as number) ?? 0;
  });
  return { total: snap.size, bytes };
}

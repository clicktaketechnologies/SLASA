// ============================================================
// SLASA Academy — MigrationManager (v2.1)
//
// Runs automatically on app initialisation for super admins
// (and on demand from the Versions page). It compares the
// stored schema_version in system_config/app_state against
// SCHEMA_VERSION and applies sequential migrations.
//
// ATOMICITY MODEL (web SDK constraint: transactions can only
// read single documents, not queries):
//   • each migration has a PREPARE phase that reads the affected
//     collections OUTSIDE the transaction and computes a list of
//     additive merge-patches,
//   • then a single Firestore transaction applies ALL patches +
//     the schema_version bump together — all-or-nothing. If any
//     write is rejected (rules, concurrent delete), nothing
//     commits and the schema version stays where it was.
//
// EXPAND-AND-CONTRACT RULES enforced by every migration:
//   • NEVER delete, overwrite-with-loss, or rename an existing
//     key. Migrations only ADD missing keys with safe defaults
//     via `set(..., { merge: true })`.
//   • migrations are idempotent — re-running on migrated data
//     produces zero patches, so crashes mid-sequence are safe
//     to retry.
//   • before the FIRST pending migration runs, a full data
//     snapshot is captured automatically ('pre_migration').
//
// Adding a future migration (developer workflow):
//   1. bump SCHEMA_VERSION in version.ts (e.g. 3 -> 4)
//   2. append { id: 'migrateV3ToV4', ... } to MIGRATIONS below
//   3. ship. Super admins' next session (or the Versions page
//      "Run migrations" button) applies it atomically.
// ============================================================

import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { logAudit } from '../lib/audit';
import {
  APP_STATE_DOC,
  APP_VERSION,
  GIT_BUILD_TAG,
  ReleaseActor,
  SCHEMA_VERSION,
  SYSTEM_CONFIG_COL,
  SYSTEM_MIGRATIONS_COL,
  SYSTEM_RELEASES_COL,
  SystemAppState,
} from './version';
import { captureSnapshot } from './snapshot';
import { assertNotPreview } from './preview';

export interface MigrationResult {
  migrationId: string;
  fromSchema: number;
  toSchema: number;
  docsTouched: number;
  notes: string;
}

/** A computed write from the prepare phase (applied inside the transaction). */
interface MigrationPlan {
  result: MigrationResult;
  /** Additive merge patches — never overwrite existing keys. */
  merges: Array<{ collection: string; docId: string; patch: Record<string, unknown> }>;
  /** Full documents to create when missing (registry bootstrap). */
  creates: Array<{ collection: string; docId: string; data: Record<string, unknown> }>;
}

interface Migration {
  id: string;
  toSchema: number;
  description: string;
  /**
   * Read phase — OUTSIDE the transaction. Returns the writes that
   * the transaction will apply atomically.
   */
  prepare: (ctx: MigrationContext) => Promise<MigrationPlan>;
}

interface MigrationContext {
  actor: ReleaseActor;
}

// ------------------------------------------------------------------
// The migration chain. Order matters; each entry bumps the schema
// version by exactly one.
// ------------------------------------------------------------------

const MIGRATIONS: Migration[] = [
  {
    id: 'migrateV1ToV2',
    toSchema: 2,
    description:
      'Admin panel baseline: inject safe defaults into v1 records (visibility flags, sort orders, empty note arrays) without removing or renaming anything.',
    prepare: async (): Promise<MigrationPlan> => {
      const merges: MigrationPlan['merges'] = [];
      let touched = 0;
      const notes: string[] = [];

      // per-collection additive defaults
      const defaults: Record<string, Record<string, unknown>> = {
        courses: { active: true, sortOrder: 999, modes: ['centre', 'online'] },
        staff: { active: true, order: 999, dbVerified: false },
        testimonials: { approved: true, order: 999 },
        faqs: { active: true, order: 999 },
        students: { notes: [] },
        leads: { notes: [] },
      };

      for (const [name, patch] of Object.entries(defaults)) {
        const snap = await getDocs(collection(db, name));
        let touchedHere = 0;
        snap.docs.forEach((d) => {
          const data = d.data();
          const missing = Object.keys(patch).filter((k) => data[k] == null);
          if (missing.length > 0) {
            const partial: Record<string, unknown> = {};
            missing.forEach((k) => {
              partial[k] = patch[k];
            });
            merges.push({ collection: name, docId: d.id, patch: partial });
            touched++;
            touchedHere++;
          }
        });
        notes.push(`${name}: ${snap.size} scanned, ${touchedHere} patched`);
      }

      // settings: ensure the announcement/socials/seo sub-maps exist
      const settingsSnap = await getDoc(doc(db, 'settings', 'site_settings'));
      if (settingsSnap.exists()) {
        const data = settingsSnap.data();
        const patch: Record<string, unknown> = {};
        if (data.announcement == null) {
          patch.announcement = { enabled: false, title: '', body: '' };
          touched++;
        }
        if (data.socials == null) {
          patch.socials = {};
          touched++;
        }
        if (data.seo == null) {
          patch.seo = { titleSuffix: 'Slasa Academy', description: '' };
          touched++;
        }
        if (Object.keys(patch).length > 0) {
          merges.push({ collection: 'settings', docId: 'site_settings', patch });
          notes.push('settings: sub-maps bootstrapped');
        }
      }

      return {
        result: {
          migrationId: 'migrateV1ToV2',
          fromSchema: 1,
          toSchema: 2,
          docsTouched: touched,
          notes: notes.join('; '),
        },
        merges,
        creates: [],
      };
    },
  },
  {
    id: 'migrateV2ToV3',
    toSchema: 3,
    description:
      'Version control release: bootstrap the system_config/app_state live registry and auto-register the running build in the system_releases changelog registry.',
    prepare: async (ctx: MigrationContext): Promise<MigrationPlan> => {
      const creates: MigrationPlan['creates'] = [];
      const merges: MigrationPlan['merges'] = [];
      let touched = 0;
      const notes: string[] = [];

      // Bootstrap app_state if missing (fresh install / pre-v2.1 database).
      const stateSnap = await getDoc(doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC));
      if (!stateSnap.exists()) {
        creates.push({
          collection: SYSTEM_CONFIG_COL,
          docId: APP_STATE_DOC,
          data: {
            app_version: APP_VERSION,
            schema_version: 2, // final bump in the transaction raises it to 3
            latest_release_id: null,
            last_snapshot_id: null,
            migration_status: 'idle',
            migration_error: null,
            lock_owner: null,
            lock_expires_at: null,
            updated_at: serverTimestamp(),
          },
        });
        touched++;
        notes.push('app_state bootstrapped');
      } else if (stateSnap.data().app_version == null) {
        merges.push({
          collection: SYSTEM_CONFIG_COL,
          docId: APP_STATE_DOC,
          patch: { app_version: APP_VERSION },
        });
        touched++;
        notes.push('app_version backfilled');
      }

      // Auto-register the running build in the release registry if this
      // version is not logged yet (honest entry: no fabricated history).
      const relId = `rel-${APP_VERSION.replace(/\./g, '-')}`;
      const relSnap = await getDoc(doc(db, SYSTEM_RELEASES_COL, relId));
      if (!relSnap.exists()) {
        creates.push({
          collection: SYSTEM_RELEASES_COL,
          docId: relId,
          data: {
            version: APP_VERSION,
            schema_version: SCHEMA_VERSION,
            release_title: 'Auto-registered during migration',
            release_type: 'patch',
            new_features: [],
            bug_fixes: [],
            breaking_changes: [],
            feature_flags: {},
            snapshot_ref: null,
            snapshot_size: null,
            git_tag: GIT_BUILD_TAG,
            is_active: true,
            status: 'deployed',
            deployed_by: ctx.actor,
            deployed_at: serverTimestamp(),
          },
        });
        touched++;
        notes.push('running build auto-registered in system_releases');
      }

      return {
        result: {
          migrationId: 'migrateV2ToV3',
          fromSchema: 2,
          toSchema: 3,
          docsTouched: touched,
          notes: notes.join('; ') || 'registry already consistent',
        },
        merges,
        creates,
      };
    },
  },
];

// ------------------------------------------------------------------
// Public API
// ------------------------------------------------------------------

/** Read the live registry state (public-readable doc). */
export async function getAppState(): Promise<SystemAppState | null> {
  const snap = await getDoc(doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC));
  if (!snap.exists()) return null;
  return snap.data() as SystemAppState;
}

export interface PendingMigrationsInfo {
  current: number; // live schema version (0 = no registry yet)
  target: number;
  pending: Migration[];
}

/** Which migrations are still outstanding? */
export async function getPendingMigrations(): Promise<PendingMigrationsInfo> {
  const state = await getAppState();
  const current = state?.schema_version ?? 0;
  const pending = MIGRATIONS.filter((m) => m.toSchema > current);
  return { current, target: SCHEMA_VERSION, pending };
}

export interface RunMigrationsResult {
  ran: MigrationResult[];
  preSnapshotId: string | null;
  fromSchema: number;
  toSchema: number;
}

/**
 * Run every outstanding migration, sequentially and atomically.
 * A 'pre_migration' snapshot is captured before the first one.
 * Concurrency-safe: a lock field in app_state (owner + 5 min
 * expiry) is claimed in the same transaction that runs the work.
 */
export async function runPendingMigrations(source = 'manual'): Promise<RunMigrationsResult> {
  assertNotPreview('Running migrations');
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in before running migrations.');
  const actor: ReleaseActor = {
    uid: user.uid,
    name: user.displayName || (user.email ?? 'admin').split('@')[0],
  };

  const stateRef = doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC);
  const stateSnap = await getDoc(stateRef);
  const state = stateSnap.exists() ? (stateSnap.data() as SystemAppState) : null;
  const currentSchema = state?.schema_version ?? 0;
  const pending = MIGRATIONS.filter((m) => m.toSchema > currentSchema);
  if (pending.length === 0) {
    return { ran: [], preSnapshotId: null, fromSchema: currentSchema, toSchema: currentSchema };
  }

  // ---- Pre-update auto-snapshot (outside the transaction) ----
  let preSnapshotId: string | null = null;
  try {
    const snap = await captureSnapshot({
      trigger: 'pre_migration',
      version: state?.app_version ?? APP_VERSION,
      schemaVersion: Math.max(currentSchema, 1),
      actor,
    });
    preSnapshotId = snap.id;
  } catch {
    // Snapshot failure must not block the migration (logged, audited).
    console.warn('MigrationManager: pre-migration snapshot failed — continuing.');
  }

  const ran: MigrationResult[] = [];
  let cursor = currentSchema;

  for (const migration of pending) {
    const startedAt = Date.now();
    try {
      // Read phase (outside the transaction).
      const plan = await migration.prepare({ actor });

      const applied = await runTransaction(db, async (tx): Promise<boolean> => {
        // Re-read the registry INSIDE the transaction: claim/verify the lock.
        const freshSnap = await tx.get(stateRef);
        const fresh = freshSnap.exists() ? (freshSnap.data() as SystemAppState) : null;
        const freshSchema = fresh?.schema_version ?? 0;

        // Another writer moved ahead between our check and this tx.
        if (freshSchema >= migration.toSchema) return false;

        // Lock check (auto-expires after 5 minutes).
        const lock = fresh?.lock_expires_at;
        if (
          fresh?.lock_owner &&
          fresh.lock_owner !== actor.uid &&
          lock &&
          lock.seconds * 1000 > Date.now()
        ) {
          throw new Error(
            'Another migration is in progress (lock held by another admin). Try again in a few minutes.'
          );
        }

        // Claim the lock + mark running.
        tx.set(
          stateRef,
          {
            lock_owner: actor.uid,
            lock_expires_at: new Date(Date.now() + 5 * 60 * 1000),
            migration_status: 'running',
            migration_error: null,
          },
          { merge: true }
        );

        // Apply ALL computed writes atomically (additive merges first).
        for (const m of plan.merges) {
          tx.set(doc(db, m.collection, m.docId), m.patch, { merge: true });
        }
        for (const c of plan.creates) {
          tx.set(doc(db, c.collection, c.docId), c.data, { merge: true });
        }

        // Bump the schema version + release the lock atomically.
        tx.set(
          stateRef,
          {
            app_version: APP_VERSION,
            schema_version: migration.toSchema,
            lock_owner: null,
            lock_expires_at: null,
            migration_status: 'idle',
            updated_at: serverTimestamp(),
          },
          { merge: true }
        );

        return true;
      });

      if (!applied) {
        // Skipped by a concurrent writer — log and continue.
        await logMigration({
          migration_id: migration.id,
          from_schema: cursor,
          to_schema: migration.toSchema,
          status: 'skipped',
          started_at: new Date(startedAt),
          finished_at: new Date(),
          duration_ms: Date.now() - startedAt,
          actor,
          docs_touched: 0,
          notes: 'Schema already at target (concurrent migration detected) — skipped.',
          error: null,
        });
        cursor = migration.toSchema;
        continue;
      }

      ran.push(plan.result);
      cursor = migration.toSchema;

      await logMigration({
        migration_id: migration.id,
        from_schema: plan.result.fromSchema,
        to_schema: plan.result.toSchema,
        status: 'completed',
        started_at: new Date(startedAt),
        finished_at: new Date(),
        duration_ms: Date.now() - startedAt,
        actor,
        docs_touched: plan.result.docsTouched,
        notes: `${plan.result.notes} (source: ${source}, pre-snapshot: ${preSnapshotId ?? 'n/a'})`,
        error: null,
      });
    } catch (err) {
      // The transaction rolled back atomically — nothing was half-written.
      await logMigration({
        migration_id: migration.id,
        from_schema: cursor,
        to_schema: migration.toSchema,
        status: 'failed',
        started_at: new Date(startedAt),
        finished_at: new Date(),
        duration_ms: Date.now() - startedAt,
        actor,
        docs_touched: 0,
        notes: '',
        error: (err as Error).message,
      }).catch(() => undefined);
      // Surface the failure state on app_state for the Versions page.
      await setDoc(
        stateRef,
        {
          migration_status: 'error',
          migration_error: (err as Error).message,
          lock_owner: null,
          lock_expires_at: null,
          updated_at: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => undefined);
      throw err;
    }
  }

  await logAudit(
    'migration.run',
    SYSTEM_MIGRATIONS_COL,
    `schema ${currentSchema} -> ${cursor}`,
    `${ran.length} migration(s) applied; pre-snapshot ${preSnapshotId ?? 'n/a'}; source: ${source}`
  );

  return { ran, preSnapshotId, fromSchema: currentSchema, toSchema: cursor };
}

async function logMigration(entry: {
  migration_id: string;
  from_schema: number;
  to_schema: number;
  status: 'completed' | 'failed' | 'skipped';
  started_at: Date;
  finished_at: Date;
  duration_ms: number;
  actor: ReleaseActor;
  docs_touched: number;
  notes: string;
  error: string | null;
}): Promise<void> {
  const id = `mig-${entry.migration_id}-${Date.now().toString(36)}`;
  await setDoc(doc(db, SYSTEM_MIGRATIONS_COL, id), {
    migration_id: entry.migration_id,
    from_schema: entry.from_schema,
    to_schema: entry.to_schema,
    status: entry.status,
    started_at: entry.started_at,
    finished_at: entry.finished_at,
    duration_ms: entry.duration_ms,
    actor: entry.actor,
    docs_touched: entry.docs_touched,
    notes: entry.notes,
    error: entry.error,
  });
}

/** Boot hook: auto-run for super admins when the schema is behind. */
export async function autoMigrateIfSuperAdmin(role: string | null | undefined): Promise<void> {
  if (role !== 'super_admin') return;
  try {
    const info = await getPendingMigrations();
    if (info.pending.length === 0) return;
    await runPendingMigrations('boot');
  } catch (err) {
    console.warn('MigrationManager: boot migration failed:', (err as Error).message);
  }
}

interface MigrationLogRow {
  id: string;
  migration_id?: string;
  from_schema?: number;
  to_schema?: number;
  status?: string;
  finished_at?: { seconds: number; nanoseconds: number } | null;
  duration_ms?: number;
  docs_touched?: number;
  notes?: string;
  error?: string | null;
}

/** List recent migration log entries for the Versions page. */
export async function listMigrationLog(limit = 10): Promise<MigrationLogRow[]> {
  const snap = await getDocs(collection(db, SYSTEM_MIGRATIONS_COL));
  const entries = snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Record<string, unknown>),
  })) as MigrationLogRow[];
  entries.sort((a, b) => (b.finished_at?.seconds ?? 0) - (a.finished_at?.seconds ?? 0));
  return entries.slice(0, limit);
}

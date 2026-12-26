// ============================================================
// SLASA Academy — Release Registry Service (v2.1)
//
// Backend-equivalent API layer for the Versions & Releases
// admin page. In this Firebase client-side architecture the
// "API routes" are this service + Firestore security rules
// (system_releases / system_config are super-admin-gated for
// writes). The same functions can be lifted into Cloud
// Functions later without changing the UI.
//
//   publishRelease()  – pre-release snapshot -> registry entry
//                       -> app_state bump -> audit log
//   rollbackToRelease() – safety snapshot -> restore snapshot
//                       -> registry flags -> audit log
//   compareReleases() – diff between a version and its predecessor
// ============================================================

import {
  collection,
  doc,
  getDoc,
  getDocs,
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
  ReleaseType,
  SCHEMA_VERSION,
  SEMVER_RE,
  SYSTEM_CONFIG_COL,
  SYSTEM_RELEASES_COL,
  SystemRelease,
  changelogLabel,
} from './version';
import { captureSnapshot, restoreSnapshot } from './snapshot';
import { assertNotPreview } from './preview';

function currentActor(): ReleaseActor {
  const u = auth.currentUser;
  if (!u) throw new Error('Sign in before publishing a release.');
  return {
    uid: u.uid,
    name: u.displayName || (u.email ?? 'admin').split('@')[0],
  };
}

export function releaseDocId(version: string): string {
  return `rel-${version.replace(/\./g, '-')}`;
}

/** All releases, newest first (client-side sort — no index needed). */
export async function listReleases(): Promise<SystemRelease[]> {
  const snap = await getDocs(collection(db, SYSTEM_RELEASES_COL));
  const releases = snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<SystemRelease, 'id'>),
  }));
  releases.sort(
    (a, b) => (b.deployed_at?.seconds ?? 0) - (a.deployed_at?.seconds ?? 0)
  );
  return releases;
}

/** The currently active release (is_active == true), if any. */
export async function getActiveRelease(): Promise<SystemRelease | null> {
  const releases = await listReleases();
  return releases.find((r) => r.is_active) ?? null;
}

// ---------------- publish ----------------

export interface PublishReleaseInput {
  version: string;
  release_title: string;
  release_type: ReleaseType;
  new_features: string[];
  bug_fixes: string[];
  breaking_changes?: string[];
  schema_version?: number;
  git_tag?: string;
  /** Capture a pre-release snapshot before logging (default: true). */
  capture_snapshot?: boolean;
}

export interface PublishReleaseResult {
  releaseId: string;
  snapshotId: string | null;
  snapshotSize: number | null;
}

/**
 * Log + publish a new version release:
 *  1. validate input (semver, no duplicate version),
 *  2. capture the pre-release snapshot of the current data,
 *  3. write the registry entry (active),
 *  4. demote the previously active release to 'archived',
 *  5. bump system_config/app_state,
 *  6. audit log.
 * Clients pick the new version up on their next boot (clientSync).
 */
export async function publishRelease(input: PublishReleaseInput): Promise<PublishReleaseResult> {
  assertNotPreview('Publishing a release');
  const actor = currentActor();

  const version = input.version.trim().toLowerCase();
  if (!SEMVER_RE.test(version)) {
    throw new Error('Version must look like v1.2.3 (v-prefixed semantic versioning).');
  }
  if (!input.release_title.trim()) throw new Error('Give the release a short title.');

  const clean = (arr: string[] | undefined) =>
    (arr ?? []).map((s) => s.trim()).filter((s) => s.length > 0);

  const features = clean(input.new_features);
  const fixes = clean(input.bug_fixes);
  const breaking = clean(input.breaking_changes);

  // Duplicate check — the registry is append-only, versions are unique.
  const releaseId = releaseDocId(version);
  const existing = await getDoc(doc(db, SYSTEM_RELEASES_COL, releaseId));
  if (existing.exists()) {
    throw new Error(`Version ${version} is already logged in the registry. Bump the version number.`);
  }

  // Capture the currently-active release BEFORE writing anything —
  // it gets demoted once the new version is logged.
  const prevActive = await getActiveRelease();

  // 2. pre-release snapshot of the CURRENT data
  let snapshotId: string | null = null;
  let snapshotSize: number | null = null;
  if (input.capture_snapshot !== false) {
    const stateSnap = await getDoc(doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC));
    const state = stateSnap.exists() ? stateSnap.data() : null;
    const snap = await captureSnapshot({
      trigger: 'pre_release',
      version,
      schemaVersion: input.schema_version ?? state?.schema_version ?? SCHEMA_VERSION,
      actor,
    });
    snapshotId = snap.id;
    snapshotSize = snap.size_bytes;
  }

  // 3. registry entry
  await setDoc(doc(db, SYSTEM_RELEASES_COL, releaseId), {
    version,
    schema_version: input.schema_version ?? SCHEMA_VERSION,
    release_title: input.release_title.trim(),
    release_type: input.release_type,
    new_features: features,
    bug_fixes: fixes,
    breaking_changes: breaking,
    feature_flags: {},
    snapshot_ref: snapshotId,
    snapshot_size: snapshotSize,
    git_tag: input.git_tag?.trim() || GIT_BUILD_TAG,
    is_active: true,
    status: 'deployed',
    deployed_by: actor,
    deployed_at: serverTimestamp(),
  });

  // 4. demote the previous active release (archived, data intact)
  if (prevActive && prevActive.id !== releaseId) {
    await setDoc(
      doc(db, SYSTEM_RELEASES_COL, prevActive.id),
      { is_active: false, status: 'archived' },
      { merge: true }
    );
  }

  // 5. live registry bump
  await setDoc(
    doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC),
    {
      app_version: version,
      schema_version: input.schema_version ?? SCHEMA_VERSION,
      latest_release_id: releaseId,
      last_snapshot_id: snapshotId,
      migration_status: 'idle',
      migration_error: null,
      updated_at: serverTimestamp(),
    },
    { merge: true }
  );

  await logAudit(
    'release.publish',
    SYSTEM_RELEASES_COL,
    releaseId,
    `${version} (${input.release_type}) published with ${features.length} feature(s), ${fixes.length} fix(es); pre-release snapshot ${snapshotId ?? 'n/a'}`
  );

  return { releaseId, snapshotId, snapshotSize };
}

/** Manual safety snapshot from the hero card ("Create Manual Snapshot"). */
export async function createManualSnapshot(version?: string): Promise<string> {
  assertNotPreview('Creating a snapshot');
  const actor = currentActor();
  const stateSnap = await getDoc(doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC));
  const state = stateSnap.exists() ? stateSnap.data() : null;
  const snap = await captureSnapshot({
    trigger: 'manual',
    version: version ?? state?.app_version ?? APP_VERSION,
    schemaVersion: state?.schema_version ?? SCHEMA_VERSION,
    actor,
  });
  await setDoc(
    doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC),
    { last_snapshot_id: snap.id, updated_at: serverTimestamp() },
    { merge: true }
  );
  return snap.id;
}

// ---------------- rollback ----------------

export interface RollbackResult {
  releaseId: string;
  version: string;
  safetySnapshotId: string;
  restoredCollections: string[];
  archivedDocs: number;
}

/**
 * Safe rollback to a previous release:
 *  1. safety snapshot of the CURRENT live state (always),
 *  2. restore that release's pre-update snapshot (upsert, no deletes),
 *  3. registry: target becomes active/deployed, current becomes rolled_back,
 *  4. app_state reflects the rolled-back data schema (the running build
 *     stays v2.1 — the MigrationManager will then offer re-upgrading),
 *  5. audit log.
 */
export async function rollbackToRelease(releaseId: string): Promise<RollbackResult> {
  assertNotPreview('Rolling back');
  const actor = currentActor();

  const targetSnap = await getDoc(doc(db, SYSTEM_RELEASES_COL, releaseId));
  if (!targetSnap.exists()) throw new Error('Release not found in the registry.');
  const target = { id: targetSnap.id, ...(targetSnap.data() as Omit<SystemRelease, 'id'>) };

  const current = await getActiveRelease();
  if (current && current.id === releaseId) {
    throw new Error(`${target.version} is already the active version.`);
  }
  if (!target.snapshot_ref) {
    throw new Error(
      `Version ${target.version} has no linked snapshot, so its data cannot be restored. Preview is still available for releases with snapshots.`
    );
  }

  // 1 + 2. safety backup, then restore (both inside restoreSnapshot)
  const restore = await restoreSnapshot(
    target.snapshot_ref,
    target.version,
    target.schema_version,
    actor
  );

  // 3. registry flags
  if (current) {
    await setDoc(
      doc(db, SYSTEM_RELEASES_COL, current.id),
      { is_active: false, status: 'rolled_back' },
      { merge: true }
    );
  }
  await setDoc(
    doc(db, SYSTEM_RELEASES_COL, releaseId),
    { is_active: true, status: 'deployed' },
    { merge: true }
  );

  // 4. live registry: data is back at the target schema (build unchanged)
  await setDoc(
    doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC),
    {
      app_version: target.version,
      schema_version: target.schema_version,
      latest_release_id: releaseId,
      last_snapshot_id: restore.safetySnapshotId,
      updated_at: serverTimestamp(),
    },
    { merge: true }
  );

  await logAudit(
    'release.rollback',
    SYSTEM_RELEASES_COL,
    releaseId,
    `Rolled back to ${target.version}; safety snapshot ${restore.safetySnapshotId}; ${restore.restoredCollections.length} collection(s) restored; ${restore.archivedDocs} newer doc(s) archived (not deleted)`
  );

  return {
    releaseId,
    version: target.version,
    safetySnapshotId: restore.safetySnapshotId,
    restoredCollections: restore.restoredCollections,
    archivedDocs: restore.archivedDocs,
  };
}

// ---------------- compare / diff ----------------

export interface ReleaseDiff {
  a: SystemRelease;
  b: SystemRelease;
  schemaChanged: boolean;
  featuresAdded: string[];
  featuresRemoved: string[];
  fixesAdded: string[];
  fixesRemoved: string[];
  breakingAdded: string[];
  typeChanged: boolean;
  snapshotSizeDelta: number | null;
  daysBetween: number | null;
}

/** Diff release B (newer) against release A (older). */
export function compareReleases(a: SystemRelease, b: SystemRelease): ReleaseDiff {
  const diffLists = (x: string[] = [], y: string[] = []) => {
    const setX = new Set(x);
    const setY = new Set(y);
    return {
      added: y.filter((v) => !setX.has(v)),
      removed: x.filter((v) => !setY.has(v)),
    };
  };

  const featLabels = (r: SystemRelease) => (r.new_features ?? []).map(changelogLabel);
  const fixLabels = (r: SystemRelease) => (r.bug_fixes ?? []).map(changelogLabel);
  const breakLabels = (r: SystemRelease) => (r.breaking_changes ?? []).map(changelogLabel);

  const features = diffLists(featLabels(a), featLabels(b));
  const fixes = diffLists(fixLabels(a), fixLabels(b));
  const breaking = diffLists(breakLabels(a), breakLabels(b));

  const aMs = a.deployed_at?.seconds ? a.deployed_at.seconds * 1000 : null;
  const bMs = b.deployed_at?.seconds ? b.deployed_at.seconds * 1000 : null;

  return {
    a,
    b,
    schemaChanged: a.schema_version !== b.schema_version,
    featuresAdded: features.added,
    featuresRemoved: features.removed,
    fixesAdded: fixes.added,
    fixesRemoved: fixes.removed,
    breakingAdded: breaking.added,
    typeChanged: a.release_type !== b.release_type,
    snapshotSizeDelta:
      a.snapshot_size != null && b.snapshot_size != null ? b.snapshot_size - a.snapshot_size : null,
    daysBetween: aMs && bMs ? Math.round((bMs - aMs) / 86400000) : null,
  };
}

/** Diff a release against its chronological predecessor. */
export async function diffAgainstPrevious(releaseId: string): Promise<ReleaseDiff | null> {
  const releases = await listReleases();
  const idx = releases.findIndex((r) => r.id === releaseId);
  if (idx === -1) return null;
  // listReleases is newest-first: predecessor is at idx + 1
  const newer = releases[idx];
  const older = releases[idx + 1];
  if (!older) return null;
  return compareReleases(older, newer);
}

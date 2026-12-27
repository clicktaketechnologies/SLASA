// ============================================================
// SLASA Academy — Version & Release Control (v2.1)
//
// SINGLE SOURCE OF TRUTH for the application version, target
// database schema version and the current release notes.
//
// `public/version.json` is generated from this file by
// `scripts/sync-version.mjs` (runs automatically via `prebuild`),
// so the static manifest and the compiled app can never drift.
//
// EXPAND-AND-CONTRACT CONTRACT (see migrations.ts):
//  - never delete / rename existing Firestore keys or
//    localStorage keys; only ADD new namespaced keys.
//  - old records without new fields must render via
//    `record.newField ?? default` coalescing in the UI.
// ============================================================

/** Semantic application version of the deployed frontend build. */
export const APP_VERSION = 'v3.5.0';

/** Target database schema version. Bump when a data migration is added. */
export const SCHEMA_VERSION = 3;

/** Build/deployment tag (git tag or CI build id) recorded on publish. */
export const GIT_BUILD_TAG = 'v3.5.0+build.2026-12-28';

/** Fallback notes shown in "What's New" when the registry is unreachable. */
export const CURRENT_RELEASE_NOTES = {
  title: 'Academic Management Suite',
  new_features: [
    'Homework & Assignments module — tutors set homework per key stage (KS1–A Level) with due dates and attachments; students submit work and see marks & tutor feedback (Pending / Submitted / Checked / Late)',
    'MCQs & Quizzes — question bank with difficulty, explanations and CSV/JSON bulk import; students take timed quizzes with auto-submit, score breakdowns and weak-topic tags',
    'Student Portal essentials — timetable with live class links and attendance, study materials library (PDF/video embeds), progress trend chart and a Doubt Q&A thread',
    'AMS integration — the Students module now shows records synced read-only from the Academy Management System (ams.clicktaketech.com) with a Synced / Cached / Offline badge and retry',
    'Admin sidebar rebuilt as a full-height sticky panel with grouped sections (Operations, Academic Management, System) — no more white gap below Logout',
  ],
  bug_fixes: [
    'Admin sidebar now spans the full viewport height and scrolls internally on smaller screens',
    'AMS outages never affect local CMS or academic records — the panel falls back to cached data, then clearly-labelled demo data',
  ],
};

// ---------------- types: release registry ----------------

export type ReleaseType = 'major' | 'minor' | 'patch' | 'hotfix';
export type ReleaseStatus = 'deployed' | 'rolled_back' | 'archived';
export type SnapshotTrigger =
  | 'pre_release'
  | 'pre_rollback'
  | 'pre_migration'
  | 'manual'
  | 'seed';

/** Changelog bullet — plain string or { title, detail } object. */
export type ChangelogItem = string | { title: string; detail?: string };

export interface ReleaseActor {
  uid: string;
  name: string;
}

/** Firestore: system_releases/{id} */
export interface SystemRelease {
  id: string;
  version: string; // 'v2.1.0' (semver, v-prefixed)
  schema_version: number;
  release_title: string;
  release_type: ReleaseType;
  new_features: ChangelogItem[];
  bug_fixes: ChangelogItem[];
  breaking_changes?: ChangelogItem[];
  /** Feature flags as they were at this version (drives preview mode). */
  feature_flags?: Record<string, boolean>;
  /** Pre-update snapshot linked to this release (null = none captured). */
  snapshot_ref?: string | null;
  snapshot_size?: number | null; // bytes
  git_tag?: string;
  is_active: boolean;
  status: ReleaseStatus;
  deployed_by: ReleaseActor;
  deployed_at: { seconds: number; nanoseconds: number } | null;
}

/** Firestore: system_config/app_state — live runtime registry. */
export interface SystemAppState {
  app_version: string;
  schema_version: number;
  latest_release_id?: string | null;
  last_snapshot_id?: string | null;
  migration_status?: 'idle' | 'running' | 'error';
  migration_error?: string | null;
  lock_owner?: string | null;
  lock_expires_at?: { seconds: number; nanoseconds: number } | null;
  updated_at?: { seconds: number; nanoseconds: number } | null;
}

/** Firestore: system_snapshots/{id} metadata (+ optional inline data). */
export interface SnapshotMeta {
  id: string;
  version: string;
  schema_version: number;
  trigger: SnapshotTrigger;
  created_by: ReleaseActor;
  created_at: { seconds: number; nanoseconds: number } | null;
  size_bytes: number;
  chunk_count: number;
  collection_stats: Record<string, number>; // collection -> doc count
  checksum?: string;
  /** Inline when the snapshot fits one document (~<750 KB). */
  data?: SnapshotData | null;
}

/** Firestore: system_migrations/{id} — append-only migration log. */
export interface MigrationLogEntry {
  id: string;
  migration_id: string;
  from_schema: number;
  to_schema: number;
  status: 'completed' | 'failed' | 'skipped';
  started_at: { seconds: number; nanoseconds: number } | null;
  finished_at: { seconds: number; nanoseconds: number } | null;
  duration_ms?: number;
  actor?: ReleaseActor | null;
  docs_touched: number;
  notes?: string;
  error?: string | null;
}

/** In-memory snapshot payload: { collection: [docs with id] }. */
export type SnapshotData = Record<string, Array<{ id: string } & Record<string, unknown>>>;

// ---------------- storage keys (client) ----------------
// Namespaced + versioned. Keys are only ever ADDED (expand-and-
// contract); old keys are left in place and simply not read.
export const LS_APP_VERSION = 'slasa:v2.1:app_version';
export const SS_PREVIEW_MODE = 'slasa:v2.1:preview_mode';

// ---------------- snapshot policy ----------------

/**
 * Content & configuration collections captured FULLY in every
 * snapshot (and restorable on rollback). Operational records
 * (leads, students, payments…) are counted for reporting only —
 * restoring operational data is deliberately out of scope so a
 * rollback can never silently lose student/lead/payment rows.
 */
export const SNAPSHOT_CONTENT_COLLECTIONS = [
  'settings',
  'courses',
  'pages',
  'staff',
  'testimonials',
  'faqs',
  'news',
  'notification_templates',
] as const;

/** Counted-only (never restored). */
export const SNAPSHOT_COUNT_ONLY_COLLECTIONS = [
  'leads',
  'assessments',
  'students',
  'sessions',
  'payments',
  'feedbacks',
  'users',
  'newsletter_subscribers',
] as const;

/** Firestore hard document limit is 1 MiB — stay well under it. */
export const SNAPSHOT_CHUNK_LIMIT = 750 * 1024; // bytes

/** Collection + registry document ids. */
export const APP_STATE_DOC = 'app_state';
export const SYSTEM_CONFIG_COL = 'system_config';
export const SYSTEM_RELEASES_COL = 'system_releases';
export const SYSTEM_SNAPSHOTS_COL = 'system_snapshots';
export const SYSTEM_MIGRATIONS_COL = 'system_migrations';

// ---------------- helpers ----------------

export const SEMVER_RE = /^v\d+\.\d+\.\d+$/;

/** Compare two v-prefixed semver strings (negative => a < b). */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}

/** Suggest the next version for the publish form based on a bump type. */
export function nextVersion(current: string, bump: ReleaseType): string {
  const p = current.replace(/^v/, '').split('.').map(Number);
  const [maj = 0, min = 0, pat = 0] = p;
  if (bump === 'major') return `v${maj + 1}.0.0`;
  if (bump === 'minor') return `v${maj}.${min + 1}.0`;
  return `v${maj}.${min}.${pat + 1}`;
}

/** Normalise a ChangelogItem to a display string. */
export function changelogText(item: ChangelogItem): string {
  return typeof item === 'string' ? item : item.detail ? `${item.title} — ${item.detail}` : item.title;
}

/** ChangelogItem label (title only, for diffing). */
export function changelogLabel(item: ChangelogItem): string {
  return typeof item === 'string' ? item : item.title;
}

/** Human file size. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

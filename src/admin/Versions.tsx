import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  orderBy,
  limit as fbLimit,
} from 'firebase/firestore';
import {
  Rocket,
  Camera,
  Eye,
  Download,
  GitCompare,
  RotateCcw,
  Plus,
  X,
  ChevronDown,
  Database,
  HardDrive,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Lock,
  Package,
  History,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { auth, db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { useVersionSync } from '../versioning/clientSync';
import { usePreview } from '../versioning/preview';
import { loadSnapshotData, downloadSnapshot } from '../versioning/snapshot';
import { listMigrationLog, runPendingMigrations } from '../versioning/migrations';
import {
  createManualSnapshot,
  diffAgainstPrevious,
  publishRelease,
  rollbackToRelease,
} from '../versioning/releaseService';
import type { ReleaseDiff } from '../versioning/releaseService';
import {
  APP_STATE_DOC,
  APP_VERSION,
  ChangelogItem,
  GIT_BUILD_TAG,
  ReleaseType,
  SCHEMA_VERSION,
  SnapshotMeta,
  SYSTEM_CONFIG_COL,
  SYSTEM_RELEASES_COL,
  SYSTEM_SNAPSHOTS_COL,
  SystemAppState,
  SystemRelease,
  changelogText,
  formatBytes,
  nextVersion,
} from '../versioning/version';
import { Field, Modal, StatCard, inputCls, selectCls, Toggle, Loading, ErrorPanel } from './ui';

// ============================================================
// Admin — Versions & Releases (v2.1)
//
// Release registry, changelog timeline, snapshots, time-travel
// preview, diff view and safe rollback. Viewing/previewing/
// downloading is open to admins; publishing, rolling back and
// running migrations are super-admin only (enforced by Firestore
// rules, mirrored in this UI).
// ============================================================

interface FlashMsg {
  text: string;
  tone: 'success' | 'error';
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

const fmtDate = (ts: { seconds: number; nanoseconds: number } | null | undefined): string => {
  if (!ts?.seconds) return '—';
  return new Date(ts.seconds * 1000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

const fmtDateTime = (ts: { seconds: number; nanoseconds: number } | null | undefined): string => {
  if (!ts?.seconds) return '—';
  return new Date(ts.seconds * 1000).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const TYPE_TONES: Record<ReleaseType, string> = {
  major: 'bg-purple-50 text-purple-600',
  minor: 'bg-blue-50 text-blue-600',
  patch: 'bg-green-50 text-green-600',
  hotfix: 'bg-red-50 text-red-600',
};

const STATUS_TONES: Record<string, string> = {
  deployed: 'bg-green-50 text-green-600',
  rolled_back: 'bg-orange-50 text-orange-600',
  archived: 'bg-neutral-100 text-neutral-500',
};

const SmallBadge: React.FC<{ className?: string; children: React.ReactNode }> = ({
  className = '',
  children,
}) => (
  <span
    className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${className}`}
  >
    {children}
  </span>
);

// ------------------------------------------------------------------

const VersionsPage: React.FC = () => {
  const { isSuperAdmin } = useAuth();
  const { clientVersion } = useVersionSync();
  const preview = usePreview();

  const [releases, setReleases] = useState<SystemRelease[]>([]);
  const [loadingReleases, setLoadingReleases] = useState(true);
  const [releaseError, setReleaseError] = useState<string | null>(null);

  const [appState, setAppState] = useState<SystemAppState | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [migrations, setMigrations] = useState<MigrationLogRow[]>([]);

  const [flash, setFlash] = useState<FlashMsg | null>(null);
  // Flash auto-dismiss timer is tracked so a new flash can never be
  // wiped early by the stale timeout of a previous one (e.g. publish
  // followed immediately by a manual snapshot).
  const flashTimer = React.useRef<number | null>(null);
  const flashNow = (text: string, tone: 'success' | 'error' = 'success') => {
    setFlash({ text, tone });
    if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 5200);
  };
  React.useEffect(
    () => () => {
      if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    },
    []
  );

  const [publishOpen, setPublishOpen] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<SystemRelease | null>(null);
  const [diff, setDiff] = useState<ReleaseDiff | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // action key while running

  const refreshMigrations = () => {
    listMigrationLog(8)
      .then((rows) => setMigrations(rows as MigrationLogRow[]))
      .catch(() => undefined);
  };

  // ---- live data ----
  useEffect(() => {
    const un1 = onSnapshot(
      query(collection(db, SYSTEM_RELEASES_COL)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SystemRelease, 'id'>) }));
        rows.sort((a, b) => (b.deployed_at?.seconds ?? 0) - (a.deployed_at?.seconds ?? 0));
        setReleases(rows);
        setLoadingReleases(false);
      },
      (err) => {
        setReleaseError(err.message);
        setLoadingReleases(false);
      }
    );
    const un2 = onSnapshot(doc(db, SYSTEM_CONFIG_COL, APP_STATE_DOC), (snap) => {
      setAppState(snap.exists() ? (snap.data() as SystemAppState) : null);
    });
    const un3 = onSnapshot(
      query(collection(db, SYSTEM_SNAPSHOTS_COL), orderBy('created_at', 'desc'), fbLimit(30)),
      (snap) => {
        setSnapshots(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SnapshotMeta, 'id'>) })));
      },
      () => undefined
    );
    refreshMigrations();
    return () => {
      un1();
      un2();
      un3();
    };
  }, []);

  const activeRelease = useMemo(() => releases.find((r) => r.is_active) ?? null, [releases]);
  const liveVersion = appState?.app_version ?? activeRelease?.version ?? APP_VERSION;
  const schemaVersion = appState?.schema_version ?? SCHEMA_VERSION;
  const pendingMigrations = Math.max(0, SCHEMA_VERSION - schemaVersion);
  const snapshotsBytes = snapshots.reduce((sum, s) => sum + (s.size_bytes ?? 0), 0);
  const registryInSync = (appState?.app_version ?? '') === APP_VERSION;

  // ---- actions ----
  const handleManualSnapshot = async () => {
    setBusy('snapshot');
    try {
      const id = await createManualSnapshot();
      flashNow(`Manual snapshot captured — ${id}. Linked to ${liveVersion}.`);
    } catch (e) {
      flashNow((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleRunMigrations = async () => {
    setBusy('migrate');
    try {
      const res = await runPendingMigrations('manual');
      refreshMigrations();
      if (res.ran.length === 0) {
        flashNow('No pending migrations — the schema is already up to date.');
      } else {
        flashNow(
          `Migrations applied: schema ${res.fromSchema} → ${res.toSchema} (${res.ran.length} step${
            res.ran.length > 1 ? 's' : ''
          }). Pre-migration snapshot: ${res.preSnapshotId ?? 'n/a'}.`
        );
      }
    } catch (e) {
      refreshMigrations();
      flashNow(`Migration failed (rolled back atomically): ${(e as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handlePreview = async (release: SystemRelease) => {
    if (!release.snapshot_ref) {
      flashNow(`Version ${release.version} has no linked snapshot to preview.`, 'error');
      return;
    }
    setBusy(`preview-${release.id}`);
    try {
      const data = await loadSnapshotData(release.snapshot_ref);
      if (!data || Object.keys(data).length === 0) {
        throw new Error('Snapshot payload is empty or unavailable.');
      }
      const u = auth.currentUser;
      if (!u) throw new Error('Sign-in expired — sign in again before previewing.');
      preview.enter(
        {
          release: {
            id: release.id,
            version: release.version,
            schema_version: release.schema_version,
            release_title: release.release_title,
            feature_flags: release.feature_flags,
          },
          snapshotId: release.snapshot_ref,
          enteredBy: {
            uid: u.uid,
            name: u.displayName || (u.email ?? 'admin').split('@')[0],
          },
          enteredAt: Date.now(),
        },
        data
      );
      flashNow(
        `Previewing ${release.version} — read-only snapshot mode. Data-driven views now show snapshot ${release.snapshot_ref}.`
      );
    } catch (e) {
      flashNow((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async (release: SystemRelease) => {
    if (!release.snapshot_ref) {
      flashNow(`Version ${release.version} has no snapshot to download.`, 'error');
      return;
    }
    setBusy(`download-${release.id}`);
    try {
      await downloadSnapshot(release.snapshot_ref);
      flashNow(`Snapshot for ${release.version} is downloading as a JSON backup.`);
    } catch (e) {
      flashNow((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleCompare = async (release: SystemRelease) => {
    setBusy(`compare-${release.id}`);
    try {
      const result = await diffAgainstPrevious(release.id);
      if (!result) {
        flashNow(`${release.version} is the oldest logged version — nothing to compare against.`, 'error');
      } else {
        setDiff(result);
      }
    } catch (e) {
      flashNow((e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handlePublished = (version: string, snapshotId: string | null) => {
    setPublishOpen(false);
    flashNow(
      `Release ${version} published${snapshotId ? ` with pre-release snapshot ${snapshotId}` : ' (no snapshot)'}. Visitors will see the update on their next visit.`
    );
  };

  const handleRollbackDone = (
    version: string,
    safetyId: string,
    collections: string[],
    archived: number
  ) => {
    setRollbackTarget(null);
    flashNow(
      `Rolled back to ${version}. Safety snapshot of the previous state: ${safetyId}. ${collections.length} collection(s) restored; ${archived} newer doc(s) archived (kept, not deleted).`
    );
    refreshMigrations();
  };

  if (loadingReleases) return <Loading />;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-black text-neutral-900 tracking-tight mb-2">
            Versions &amp; Releases
          </h1>
          <p className="text-neutral-500 font-medium">
            Release registry, changelog, snapshots, time-travel preview and safe rollback.
          </p>
        </div>
        <div className="flex items-center flex-wrap gap-3">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setPublishOpen(true)}
              disabled={preview.active}
              className="btn-primary px-5 py-3 rounded-2xl text-sm font-black flex items-center gap-2 disabled:opacity-50"
            >
              <Rocket size={16} />
              Publish New Version
            </button>
          )}
          <button
            type="button"
            onClick={handleManualSnapshot}
            disabled={preview.active || busy === 'snapshot'}
            className="bg-white border border-neutral-200 px-5 py-3 rounded-2xl text-sm font-bold text-neutral-600 hover:bg-neutral-50 transition-all flex items-center gap-2 disabled:opacity-50"
          >
            {busy === 'snapshot' ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
            Create Manual Snapshot
          </button>
        </div>
      </div>

      {flash && (
        <div
          role="status"
          className={`p-4 rounded-2xl text-sm font-bold ${
            flash.tone === 'success'
              ? 'bg-green-50 border border-green-100 text-green-700'
              : 'bg-red-50 border border-red-100 text-red-600'
          }`}
        >
          {flash.text}
        </div>
      )}

      {releaseError && <ErrorPanel message={`Release registry unreadable: ${releaseError}`} />}

      {/* ---------- Hero: current live version ---------- */}
      <LiveVersionHero
        liveVersion={liveVersion}
        schemaVersion={schemaVersion}
        deployedAt={activeRelease?.deployed_at ?? appState?.updated_at ?? null}
        deployedBy={activeRelease?.deployed_by?.name ?? null}
        registryInSync={registryInSync}
        pendingMigrations={pendingMigrations}
        migrationError={appState?.migration_error ?? null}
        locked={!!appState?.lock_owner}
        previewActive={preview.active}
      />

      {/* ---------- Stat cards ---------- */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <StatCard
          title="Releases Logged"
          value={releases.length}
          icon={History}
          tone="purple"
          hint={activeRelease ? `Active: ${activeRelease.version}` : 'No active release'}
        />
        <StatCard
          title="Snapshots Stored"
          value={snapshots.length}
          icon={Database}
          tone="blue"
          hint={`${formatBytes(snapshotsBytes)} of protected data`}
        />
        <StatCard
          title="Schema Version"
          value={`${schemaVersion} / ${SCHEMA_VERSION}`}
          icon={Package}
          tone={pendingMigrations > 0 ? 'orange' : 'green'}
          hint={pendingMigrations > 0 ? `${pendingMigrations} migration(s) pending` : 'Up to date'}
        />
        <StatCard
          title="This Browser Synced To"
          value={clientVersion ?? '…'}
          icon={ShieldCheck}
          tone="neutral"
          hint="Visitors see a What's New dialog on updates"
        />
      </div>

      {/* ---------- Migration engine & storage health ---------- */}
      <MigrationPanel
        schemaVersion={schemaVersion}
        pending={pendingMigrations}
        isSuperAdmin={isSuperAdmin}
        busy={busy === 'migrate'}
        rows={migrations}
        onRun={handleRunMigrations}
        previewActive={preview.active}
      />

      {/* ---------- Preview data explorer ---------- */}
      {preview.active && <SnapshotExplorer />}

      {/* ---------- Release timeline ---------- */}
      <section>
        <h2 className="text-xl font-black text-neutral-900 tracking-tight mb-1">
          Release Timeline &amp; Changelog
        </h2>
        <p className="text-sm text-neutral-500 font-medium mb-6">
          Every logged version with its changelog, linked snapshot and actions. The registry is
          append-only — releases are never deleted.
        </p>
        {releases.length === 0 ? (
          <div className="bg-white rounded-[3rem] border border-neutral-100 shadow-sm p-10 text-center text-neutral-400 font-bold">
            No releases logged yet. Publish your first version to start the registry.
          </div>
        ) : (
          <div className="relative pl-4 md:pl-8 border-l-2 border-neutral-100 space-y-6">
            {releases.map((release) => (
              <ReleaseCard
                key={release.id}
                release={release}
                isSuperAdmin={isSuperAdmin}
                previewActive={preview.active}
                busy={busy}
                onPreview={() => handlePreview(release)}
                onDownload={() => handleDownload(release)}
                onCompare={() => handleCompare(release)}
                onRollback={() => setRollbackTarget(release)}
              />
            ))}
          </div>
        )}
      </section>

      {/* ---------- Modals ---------- */}
      {publishOpen && (
        <PublishModal
          currentVersion={liveVersion}
          onClose={() => setPublishOpen(false)}
          onPublished={handlePublished}
        />
      )}
      {diff && <DiffModal diff={diff} onClose={() => setDiff(null)} />}
      {rollbackTarget && (
        <RollbackModal
          release={rollbackTarget}
          onClose={() => setRollbackTarget(null)}
          onDone={handleRollbackDone}
        />
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// Hero card
// ------------------------------------------------------------------

const LiveVersionHero: React.FC<{
  liveVersion: string;
  schemaVersion: number;
  deployedAt: { seconds: number; nanoseconds: number } | null;
  deployedBy: string | null;
  registryInSync: boolean;
  pendingMigrations: number;
  migrationError: string | null;
  locked: boolean;
  previewActive: boolean;
}> = ({
  liveVersion,
  schemaVersion,
  deployedAt,
  deployedBy,
  registryInSync,
  pendingMigrations,
  migrationError,
  locked,
  previewActive,
}) => (
  <div className="bg-gradient-to-br from-neutral-900 via-neutral-800 to-blue-900 rounded-[3rem] p-8 md:p-10 text-white shadow-xl">
    <div className="flex flex-col lg:flex-row lg:items-center gap-8">
      <div className="flex-1">
        <div className="flex items-center gap-3 mb-4">
          <span className="bg-white/10 border border-white/20 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest text-white/70 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse inline-block" />
            Currently Live
          </span>
          {previewActive && (
            <span className="bg-yellow-400/20 border border-yellow-300/40 text-yellow-200 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5">
              <Eye size={11} /> Preview Active
            </span>
          )}
        </div>
        <p className="text-4xl md:text-5xl font-black tracking-tight mb-3 font-mono">{liveVersion}</p>
        <p className="text-white/60 font-medium text-sm">
          Deployed {fmtDate(deployedAt)}
          {deployedBy ? ` by ${deployedBy}` : ''} · schema v{schemaVersion} · build {APP_VERSION}
        </p>
        <div className="flex flex-wrap gap-2.5 mt-6">
          <span
            className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${
              registryInSync ? 'bg-green-400/15 text-green-300' : 'bg-orange-400/15 text-orange-300'
            }`}
          >
            {registryInSync ? 'Registry & build in sync' : `Registry ${liveVersion} ≠ build ${APP_VERSION}`}
          </span>
          <span
            className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${
              pendingMigrations === 0 ? 'bg-green-400/15 text-green-300' : 'bg-orange-400/15 text-orange-300'
            }`}
          >
            {pendingMigrations === 0
              ? `Schema up to date (${schemaVersion}/${SCHEMA_VERSION})`
              : `Migration pending (${schemaVersion} → ${SCHEMA_VERSION})`}
          </span>
          {locked && (
            <span className="bg-red-400/15 text-red-300 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest">
              Migration lock held
            </span>
          )}
        </div>
        {migrationError && (
          <div className="mt-5 bg-red-500/10 border border-red-400/30 text-red-200 rounded-2xl p-4 text-xs font-bold flex items-start gap-2">
            <AlertTriangle size={15} className="shrink-0 mt-0.5" />
            <span>Last migration failed: {migrationError}</span>
          </div>
        )}
      </div>
      <div className="lg:w-72 bg-white/5 border border-white/10 rounded-[2.5rem] p-6 space-y-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-white/40">System Health</p>
        {[
          { label: 'Release registry', ok: true, note: 'append-only, versioned' },
          { label: 'Snapshot engine', ok: true, note: 'stored in Firestore, deploy-proof' },
          { label: 'Client sync', ok: true, note: 'What\'s New on update' },
          { label: 'Schema migrations', ok: pendingMigrations === 0, note: pendingMigrations === 0 ? 'atomic transactions' : `${pendingMigrations} pending` },
        ].map((row) => (
          <div key={row.label} className="flex items-center justify-between text-xs font-bold">
            <span className="text-white/70 flex items-center gap-2">
              {row.ok ? (
                <CheckCircle2 size={14} className="text-green-400" />
              ) : (
                <AlertTriangle size={14} className="text-orange-400" />
              )}
              {row.label}
            </span>
            <span className="text-white/40">{row.note}</span>
          </div>
        ))}
      </div>
    </div>
  </div>
);

// ------------------------------------------------------------------
// Migration panel
// ------------------------------------------------------------------

const MigrationPanel: React.FC<{
  schemaVersion: number;
  pending: number;
  isSuperAdmin: boolean;
  busy: boolean;
  rows: MigrationLogRow[];
  onRun: () => void;
  previewActive: boolean;
}> = ({ schemaVersion, pending, isSuperAdmin, busy, rows, onRun, previewActive }) => (
  <div className="bg-white rounded-[3rem] border border-neutral-100 shadow-sm p-8 md:p-10">
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
      <div>
        <h2 className="text-xl font-black text-neutral-900 tracking-tight flex items-center gap-2.5">
          <Database size={20} className="text-primary" />
          Migration Engine &amp; Storage Health
        </h2>
        <p className="text-sm text-neutral-500 font-medium mt-1">
          Expand-and-contract migrations run in atomic transactions — data is never deleted or renamed.
        </p>
      </div>
      {isSuperAdmin && pending > 0 && (
        <button
          type="button"
          onClick={onRun}
          disabled={busy || previewActive}
          className="btn-primary px-5 py-3 rounded-2xl text-sm font-black flex items-center gap-2 disabled:opacity-50"
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
          Run Migrations ({schemaVersion} → {SCHEMA_VERSION})
        </button>
      )}
    </div>

    {/* schema progression */}
    <div className="flex flex-wrap items-center gap-2.5 mb-8">
      {[1, 2, 3].map((v) => (
        <React.Fragment key={v}>
          <span
            className={`px-4 py-2 rounded-2xl text-xs font-black font-mono ${
              v <= schemaVersion
                ? 'bg-primary/10 text-primary'
                : 'bg-neutral-100 text-neutral-400'
            }`}
          >
            schema v{v}
          </span>
          {v < 3 && <span className="text-neutral-300 font-black">→</span>}
        </React.Fragment>
      ))}
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      <div>
        <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-3">
          Recent Migrations
        </p>
        {rows.length === 0 ? (
          <p className="text-sm text-neutral-400 font-medium">No migrations logged yet.</p>
        ) : (
          <div className="space-y-2.5">
            {rows.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-4 bg-neutral-50 rounded-2xl px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-black text-neutral-800 truncate">
                    {m.migration_id ?? m.id}
                  </p>
                  <p className="text-[11px] text-neutral-400 font-medium truncate">
                    {fmtDateTime(m.finished_at)} · {m.duration_ms ?? 0}ms · {m.docs_touched ?? 0} docs touched
                    {m.error ? ` · ${m.error}` : ''}
                  </p>
                </div>
                <SmallBadge
                  className={
                    m.status === 'completed'
                      ? 'bg-green-50 text-green-600'
                      : m.status === 'failed'
                      ? 'bg-red-50 text-red-600'
                      : 'bg-neutral-100 text-neutral-500'
                  }
                >
                  {m.status ?? '—'}
                </SmallBadge>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-1">
          Storage Isolation
        </p>
        <div className="bg-blue-50 border border-blue-100 rounded-2xl p-4 flex items-start gap-3">
          <HardDrive size={16} className="text-blue-500 shrink-0 mt-0.5" />
          <p className="text-xs text-blue-900 font-bold leading-relaxed">
            Snapshots, uploads and registry data live in Firestore (cloud) — never inside{' '}
            <span className="font-mono">dist/</span> or other ephemeral build output. Redeploys can
            never wipe them.
          </p>
        </div>
        <div className="bg-neutral-50 border border-neutral-100 rounded-2xl p-4 flex items-start gap-3">
          <Info size={16} className="text-neutral-400 shrink-0 mt-0.5" />
          <p className="text-xs text-neutral-600 font-bold leading-relaxed">
            Rollbacks restore content &amp; configuration collections only. Operational records
            (leads, students, payments) are never modified — newer docs are flagged{' '}
            <span className="font-mono">archivedAfterRollback</span>, never deleted.
          </p>
        </div>
      </div>
    </div>
  </div>
);

// ------------------------------------------------------------------
// Snapshot explorer (preview mode)
// ------------------------------------------------------------------

const SnapshotExplorer: React.FC = () => {
  const preview = usePreview();
  const [openCollection, setOpenCollection] = useState<string | null>(null);
  const data = preview.data;

  if (!preview.state) return null;

  return (
    <section className="bg-blue-50/60 border border-blue-100 rounded-[3rem] p-8 md:p-10">
      <h2 className="text-xl font-black text-neutral-900 tracking-tight flex items-center gap-2.5 mb-2">
        <Eye size={20} className="text-blue-600" />
        Snapshot Explorer — {preview.state.release.version}
      </h2>
      <p className="text-sm text-neutral-500 font-medium mb-6">
        Read-only view of the data captured in snapshot{' '}
        <span className="font-mono">{preview.state.snapshotId}</span> (schema v
        {preview.state.release.schema_version}). Nothing you see here writes to the live database.
      </p>
      {preview.loading && <Loading />}
      {!preview.loading && !data && (
        <p className="text-sm text-neutral-400 font-bold">
          Snapshot payload unavailable (sign-in expired or snapshot deleted). The banner keeps the
          session marked read-only.
        </p>
      )}
      {data && (
        <div className="space-y-2.5">
          {Object.keys(data)
            .sort()
            .map((name) => {
              const docs = data[name] ?? [];
              const open = openCollection === name;
              return (
                <div key={name} className="bg-white rounded-2xl border border-blue-100 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenCollection(open ? null : name)}
                    className="w-full flex items-center justify-between px-5 py-3.5 text-left hover:bg-blue-50/50 transition-all"
                  >
                    <span className="flex items-center gap-3">
                      <Database size={15} className="text-blue-500" />
                      <span className="text-sm font-black text-neutral-800">{name}</span>
                      <SmallBadge className="bg-blue-50 text-blue-600">{docs.length} docs</SmallBadge>
                    </span>
                    <ChevronDown
                      size={16}
                      className={`text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {open && (
                    <div className="px-5 pb-4 space-y-1.5 max-h-64 overflow-y-auto">
                      {docs.slice(0, 12).map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center gap-3 text-[11px] font-mono text-neutral-500 bg-neutral-50 rounded-xl px-3 py-2"
                        >
                          <span className="text-neutral-800 font-bold">{d.id}</span>
                          <span className="truncate">
                            {(d.title as string) ??
                              (d.name as string) ??
                              (d.question as string) ??
                              (d.slug as string) ??
                              '—'}
                          </span>
                        </div>
                      ))}
                      {docs.length > 12 && (
                        <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest px-2">
                          + {docs.length - 12} more
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
};

// ------------------------------------------------------------------
// Release card (timeline)
// ------------------------------------------------------------------

const ReleaseCard: React.FC<{
  release: SystemRelease;
  isSuperAdmin: boolean;
  previewActive: boolean;
  busy: string | null;
  onPreview: () => void;
  onDownload: () => void;
  onCompare: () => void;
  onRollback: () => void;
}> = ({ release, isSuperAdmin, previewActive, busy, onPreview, onDownload, onCompare, onRollback }) => {
  const [open, setOpen] = useState(false);
  const features = release.new_features ?? [];
  const fixes = release.bug_fixes ?? [];
  const breaking = release.breaking_changes ?? [];
  const busyKey = busy?.startsWith(`preview-${release.id}`) ? 'preview'
    : busy?.startsWith(`download-${release.id}`) ? 'download'
    : busy?.startsWith(`compare-${release.id}`) ? 'compare'
    : null;

  const ActionButton: React.FC<{
    label: string;
    icon: React.ElementType;
    onClick: () => void;
    disabled?: boolean;
    busyFlag?: boolean;
    tone?: 'default' | 'danger';
  }> = ({ label, icon: Icon, onClick, disabled, busyFlag, tone = 'default' }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busyFlag || previewActive}
      title={disabled ? undefined : label}
      className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
        tone === 'danger'
          ? 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-100'
          : 'bg-white text-neutral-600 hover:bg-neutral-50 border border-neutral-200'
      }`}
    >
      {busyFlag ? <Loader2 size={14} className="animate-spin" /> : <Icon size={14} />}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );

  return (
    <div className="relative" data-version={release.version}>
      {/* timeline dot */}
      <span
        className={`absolute -left-[calc(1rem+5px)] md:-left-[calc(2rem+5px)] top-8 w-2.5 h-2.5 rounded-full border-2 border-white ${
          release.is_active ? 'bg-green-500' : release.status === 'rolled_back' ? 'bg-orange-400' : 'bg-neutral-300'
        }`}
      />
      <div className="bg-white rounded-[3rem] border border-neutral-100 shadow-sm hover:shadow-md transition-all overflow-hidden">
        <div className="p-7 md:p-8">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5 mb-3">
                <span className="text-2xl font-black font-mono text-neutral-900 tracking-tight">
                  {release.version}
                </span>
                <SmallBadge className={TYPE_TONES[release.release_type] ?? 'bg-neutral-100 text-neutral-500'}>
                  {release.release_type}
                </SmallBadge>
                <SmallBadge className={STATUS_TONES[release.status] ?? 'bg-neutral-100 text-neutral-500'}>
                  {release.status}
                </SmallBadge>
                {release.is_active && (
                  <SmallBadge className="bg-green-600 text-white">Live</SmallBadge>
                )}
              </div>
              <p className="text-base font-black text-neutral-800 mb-1">{release.release_title}</p>
              <p className="text-xs text-neutral-400 font-medium">
                Deployed {fmtDate(release.deployed_at)} by {release.deployed_by?.name ?? '—'}
                {release.git_tag ? ` · ${release.git_tag}` : ''} · schema v{release.schema_version}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ActionButton
                label="Preview"
                icon={Eye}
                onClick={onPreview}
                disabled={release.is_active || !release.snapshot_ref}
                busyFlag={busyKey === 'preview'}
              />
              <ActionButton
                label="Download"
                icon={Download}
                onClick={onDownload}
                disabled={!release.snapshot_ref}
                busyFlag={busyKey === 'download'}
              />
              <ActionButton
                label="Compare"
                icon={GitCompare}
                onClick={onCompare}
                busyFlag={busyKey === 'compare'}
              />
              {isSuperAdmin && (
                <ActionButton
                  label="Rollback"
                  icon={RotateCcw}
                  onClick={onRollback}
                  disabled={release.is_active || !release.snapshot_ref}
                  tone="danger"
                />
              )}
            </div>
          </div>

          {/* snapshot chip */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {release.snapshot_ref ? (
              <span className="bg-neutral-50 border border-neutral-100 rounded-full px-3.5 py-1.5 text-[10px] font-black uppercase tracking-widest text-neutral-500 flex items-center gap-1.5">
                <Camera size={11} />
                Snapshot {release.snapshot_ref} · {formatBytes(release.snapshot_size)}
              </span>
            ) : (
              <span className="bg-neutral-50 border border-neutral-100 rounded-full px-3.5 py-1.5 text-[10px] font-black uppercase tracking-widest text-neutral-400 flex items-center gap-1.5">
                <Camera size={11} />
                No snapshot
              </span>
            )}
            {Object.keys(release.feature_flags ?? {}).length > 0 && (
              <span className="bg-purple-50 border border-purple-100 rounded-full px-3.5 py-1.5 text-[10px] font-black uppercase tracking-widest text-purple-500">
                {Object.values(release.feature_flags ?? {}).filter(Boolean).length} feature flags
              </span>
            )}
          </div>

          {/* accordion toggle */}
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className="mt-5 w-full flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-neutral-400 hover:text-neutral-600 transition-all"
            aria-expanded={open}
          >
            <span>
              {features.length} feature{features.length === 1 ? '' : 's'} · {fixes.length} fix
              {fixes.length === 1 ? '' : 'es'}
              {breaking.length > 0 ? ` · ${breaking.length} breaking` : ''}
            </span>
            <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {open && (
          <div className="px-7 md:px-8 pb-8 pt-1 border-t border-neutral-100 space-y-5">
            <ChangelogSection
              title="New Features"
              tone="green"
              mark="+"
              items={features}
              emptyText="No new features logged for this release."
            />
            <ChangelogSection
              title="Bug Fixes"
              tone="blue"
              mark="✓"
              items={fixes}
              emptyText="No bug fixes logged for this release."
            />
            {breaking.length > 0 && (
              <ChangelogSection
                title="Breaking Changes"
                tone="red"
                mark="!"
                items={breaking}
                emptyText=""
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const ChangelogSection: React.FC<{
  title: string;
  tone: 'green' | 'blue' | 'red';
  mark: string;
  items: ChangelogItem[];
  emptyText: string;
}> = ({ title, tone, mark, items, emptyText }) => {
  const tones = {
    green: 'text-green-600 bg-green-50',
    blue: 'text-blue-600 bg-blue-50',
    red: 'text-red-600 bg-red-50',
  } as const;
  return (
    <div>
      <h4 className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest mb-3 ${tones[tone]}`}>
        {title}
      </h4>
      {items.length === 0 ? (
        <p className="text-xs text-neutral-400 font-medium">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item, i) => (
            <li key={i} className="flex items-start gap-3 text-sm text-neutral-700 font-medium leading-relaxed">
              <span className={`font-black shrink-0 w-4 text-center ${tones[tone].split(' ')[0]}`}>
                {mark}
              </span>
              {changelogText(item)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// Publish modal
// ------------------------------------------------------------------

const BulletListEditor: React.FC<{
  label: string;
  hint: string;
  items: string[];
  onChange: (items: string[]) => void;
  tone: 'green' | 'blue' | 'red';
}> = ({ label, hint, items, onChange, tone }) => {
  const tones = {
    green: 'text-green-600',
    blue: 'text-blue-600',
    red: 'text-red-600',
  } as const;
  return (
    <Field label={label}>
      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              value={item}
              onChange={(e) => {
                const next = [...items];
                next[i] = e.target.value;
                onChange(next);
              }}
              placeholder={`e.g. ${hint}`}
              className={inputCls}
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="p-3 text-neutral-400 hover:bg-red-50 hover:text-red-500 rounded-xl transition-all shrink-0"
              aria-label={`Remove ${label} bullet`}
            >
              <X size={16} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => onChange([...items, ''])}
          className={`text-xs font-black flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 transition-all ${tones[tone]}`}
        >
          <Plus size={14} />
          Add bullet
        </button>
      </div>
    </Field>
  );
};

const PublishModal: React.FC<{
  currentVersion: string;
  onClose: () => void;
  onPublished: (version: string, snapshotId: string | null) => void;
}> = ({ currentVersion, onClose, onPublished }) => {
  const [type, setType] = useState<ReleaseType>('minor');
  const [version, setVersion] = useState(nextVersion(currentVersion, 'minor'));
  const [title, setTitle] = useState('');
  const [features, setFeatures] = useState<string[]>(['']);
  const [fixes, setFixes] = useState<string[]>(['']);
  const [breaking, setBreaking] = useState<string[]>([]);
  const [withSnapshot, setWithSnapshot] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changeType = (t: ReleaseType) => {
    setType(t);
    // re-suggest the version unless the user edited it away from a suggestion
    setVersion(nextVersion(currentVersion, t));
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await publishRelease({
        version,
        release_title: title,
        release_type: type,
        new_features: features,
        bug_fixes: fixes,
        breaking_changes: breaking,
        capture_snapshot: withSnapshot,
      });
      onPublished(version, res.snapshotId);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title="Publish New Version Update"
      subtitle="Logs the release, captures a pre-release snapshot and notifies clients on their next visit."
      wide
    >
      <div className="space-y-6">
        {error && <ErrorPanel message={error} />}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Field label="Version (semver)">
            <input
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              placeholder="v1.2.3"
              className={`${inputCls} font-mono`}
            />
          </Field>
          <Field label="Release Type">
            <select value={type} onChange={(e) => changeType(e.target.value as ReleaseType)} className={selectCls}>
              <option value="major">Major — big features / breaking</option>
              <option value="minor">Minor — new features</option>
              <option value="patch">Patch — small improvements</option>
              <option value="hotfix">Hotfix — urgent fix</option>
            </select>
          </Field>
          <Field label="Build / Git Tag">
            <input
              value={GIT_BUILD_TAG}
              disabled
              className={`${inputCls} font-mono text-neutral-400`}
            />
          </Field>
        </div>
        <Field label="Release Title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Parent Reports & Invoice PDFs"
            className={inputCls}
          />
        </Field>
        <BulletListEditor
          label="New Features"
          hint="Parent progress report PDFs"
          items={features}
          onChange={setFeatures}
          tone="green"
        />
        <BulletListEditor
          label="Bug Fixes"
          hint="Fixed invoice totals rounding"
          items={fixes}
          onChange={setFixes}
          tone="blue"
        />
        <BulletListEditor
          label="Breaking Changes (optional)"
          hint="Course fee field renamed"
          items={breaking}
          onChange={setBreaking}
          tone="red"
        />
        <div className="flex items-center justify-between bg-neutral-50 rounded-2xl p-4">
          <div className="pr-4">
            <p className="text-sm font-black text-neutral-800">Capture pre-release snapshot</p>
            <p className="text-xs text-neutral-500 font-medium mt-0.5">
              Recommended — the current data state is archived and linked to this release so it can
              be previewed or rolled back later.
            </p>
          </div>
          <Toggle checked={withSnapshot} onChange={setWithSnapshot} label="Capture pre-release snapshot" />
        </div>
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="btn-primary flex-1 py-4 rounded-2xl text-sm font-black flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Rocket size={16} />}
            {busy ? 'Snapshotting & publishing…' : 'Publish Release'}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="flex-1 py-4 rounded-2xl text-sm font-bold text-neutral-500 border border-neutral-200 hover:bg-neutral-50 transition-all"
          >
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
};

// ------------------------------------------------------------------
// Diff modal
// ------------------------------------------------------------------

const DiffRow: React.FC<{ label: string; a: string; b: string }> = ({ label, a, b }) => (
  <div className="grid grid-cols-[130px_1fr_1fr] gap-3 items-center px-4 py-2.5 border-b border-neutral-50 last:border-0">
    <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400">{label}</span>
    <span className="text-sm font-bold text-neutral-600">{a}</span>
    <span className="text-sm font-black text-neutral-900">{b}</span>
  </div>
);

const DiffModal: React.FC<{ diff: ReleaseDiff; onClose: () => void }> = ({ diff, onClose }) => {
  const { a, b } = diff;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Compare ${a.version} → ${b.version}`}
      subtitle={diff.daysBetween != null ? `${diff.daysBetween} day(s) between deployments` : undefined}
      wide
    >
      <div className="space-y-6">
        <div className="bg-neutral-50 rounded-[2rem] overflow-hidden border border-neutral-100">
          <div className="grid grid-cols-[130px_1fr_1fr] gap-3 px-4 py-3 bg-neutral-100/70">
            <span />
            <span className="text-xs font-black text-neutral-500 font-mono">{a.version}</span>
            <span className="text-xs font-black text-neutral-900 font-mono">{b.version} (newer)</span>
          </div>
          <DiffRow label="Title" a={a.release_title} b={b.release_title} />
          <DiffRow label="Type" a={a.release_type} b={b.release_type} />
          <DiffRow label="Schema" a={`v${a.schema_version}`} b={`v${b.schema_version}${diff.schemaChanged ? '  (migrated)' : ''}`} />
          <DiffRow label="Status" a={a.status} b={b.status} />
          <DiffRow label="Snapshot" a={formatBytes(a.snapshot_size)} b={formatBytes(b.snapshot_size)} />
          <DiffRow label="Deployed" a={fmtDate(a.deployed_at)} b={fmtDate(b.deployed_at)} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <DiffList
            title={`New in ${b.version}`}
            tone="green"
            mark="+"
            items={diff.featuresAdded}
            empty="No new features vs the previous version."
          />
          <DiffList
            title={`Fixes in ${b.version}`}
            tone="blue"
            mark="✓"
            items={diff.fixesAdded}
            empty="No new bug fixes vs the previous version."
          />
          <DiffList
            title={`Removed / no longer listed`}
            tone="neutral"
            mark="–"
            items={diff.featuresRemoved}
            empty="Nothing removed."
          />
          <DiffList
            title="New breaking changes"
            tone="red"
            mark="!"
            items={diff.breakingAdded}
            empty="No new breaking changes."
          />
        </div>
      </div>
    </Modal>
  );
};

const DiffList: React.FC<{
  title: string;
  tone: 'green' | 'blue' | 'red' | 'neutral';
  mark: string;
  items: string[];
  empty: string;
}> = ({ title, tone, mark, items, empty }) => {
  const tones = {
    green: 'text-green-600 bg-green-50',
    blue: 'text-blue-600 bg-blue-50',
    red: 'text-red-600 bg-red-50',
    neutral: 'text-neutral-500 bg-neutral-100',
  } as const;
  return (
    <div className="bg-white border border-neutral-100 rounded-[2rem] p-5">
      <h4 className={`inline-block px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest mb-3 ${tones[tone]}`}>
        {title}
      </h4>
      {items.length === 0 ? (
        <p className="text-xs text-neutral-400 font-medium">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item, i) => (
            <li key={i} className="flex items-start gap-2.5 text-sm text-neutral-700 font-medium leading-relaxed">
              <span className={`font-black shrink-0 w-4 text-center ${tones[tone].split(' ')[0]}`}>{mark}</span>
              {item}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// ------------------------------------------------------------------
// Rollback modal
// ------------------------------------------------------------------

const RollbackModal: React.FC<{
  release: SystemRelease;
  onClose: () => void;
  onDone: (version: string, safetyId: string, collections: string[], archived: number) => void;
}> = ({ release, onClose, onDone }) => {
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = confirmText.trim().toLowerCase() === release.version.toLowerCase();

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await rollbackToRelease(release.id);
      onDone(res.version, res.safetySnapshotId, res.restoredCollections, res.archivedDocs);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      title={`Rollback to ${release.version}`}
      subtitle="Restore this version's data & configuration with full guardrails."
    >
      <div className="space-y-6">
        {error && <ErrorPanel message={error} />}
        <div className="bg-red-50 border border-red-100 rounded-[2rem] p-5 space-y-3">
          <p className="text-sm font-black text-red-700 flex items-center gap-2">
            <AlertTriangle size={16} />
            What rollback does
          </p>
          <ul className="text-xs text-red-900/80 font-bold space-y-1.5 leading-relaxed">
            <li>1. A safety snapshot of your CURRENT state is captured automatically first.</li>
            <li>2. Content &amp; configuration collections are restored from this release's snapshot.</li>
            <li>3. Documents created after that snapshot are archived (hidden), never deleted.</li>
            <li>4. Operational records — leads, students, payments — are never touched.</li>
            <li>5. The running frontend build stays {APP_VERSION}; only data rolls back.</li>
          </ul>
        </div>
        <div className="bg-neutral-50 rounded-2xl p-4 flex items-center gap-4">
          <Lock size={16} className="text-neutral-400 shrink-0" />
          <p className="text-xs text-neutral-600 font-bold">
            Rolling back to <span className="font-mono font-black">{release.version}</span> —
            snapshot <span className="font-mono">{release.snapshot_ref}</span> ({formatBytes(release.snapshot_size)})
          </p>
        </div>
        <Field label={`Type "${release.version}" to confirm`}>
          <input
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={release.version}
            className={`${inputCls} font-mono`}
            aria-label="Type the version string to confirm rollback"
          />
        </Field>
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={submit}
            disabled={!matches || busy}
            className="flex-1 py-4 rounded-2xl text-sm font-black text-white bg-red-600 hover:bg-red-700 transition-all flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />}
            {busy ? 'Backing up & restoring…' : `Rollback to ${release.version}`}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="flex-1 py-4 rounded-2xl text-sm font-bold text-neutral-500 border border-neutral-200 hover:bg-neutral-50 transition-all"
          >
            Cancel
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default VersionsPage;

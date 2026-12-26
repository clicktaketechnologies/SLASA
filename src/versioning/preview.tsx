// ============================================================
// SLASA Academy — Read-only "Time-Travel" Preview Mode
//
// A Super Admin / Admin can preview any previous release. The
// preview state lives in sessionStorage (per-tab, dies with the
// session) and the selected snapshot is loaded into an isolated
// in-memory cache. While active:
//   • data-driven UI (site settings, snapshot explorer) serves
//     the snapshot instead of live Firestore,
//   • a persistent banner shows the previewed version,
//   • every write API in this module throws PreviewModeError.
//
// The live database is never touched: preview writes are blocked
// client-side in releaseService / snapshot / migrations, and the
// restore/publish endpoints themselves call assertNotPreview().
// ============================================================

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  ReleaseActor,
  SS_PREVIEW_MODE,
  SnapshotData,
  SystemRelease,
} from './version';
import { loadSnapshotData } from './snapshot';

export class PreviewModeError extends Error {
  constructor(action = 'This action') {
    super(`${action} is blocked while previewing a previous version (Read-Only Snapshot Mode). Exit preview mode first.`);
    this.name = 'PreviewModeError';
  }
}

export interface PreviewState {
  release: Pick<SystemRelease, 'id' | 'version' | 'schema_version' | 'release_title' | 'feature_flags'>;
  snapshotId: string | null;
  enteredBy: ReleaseActor;
  enteredAt: number; // epoch ms
}

interface PreviewContextValue {
  active: boolean;
  state: PreviewState | null;
  data: SnapshotData | null;
  /** True while the snapshot payload is being fetched after a refresh. */
  loading: boolean;
  enter: (state: PreviewState, data: SnapshotData | null) => void;
  exit: () => void;
}

// ---------------- module-level store ----------------
let previewState: PreviewState | null = null;
let previewData: SnapshotData | null = null;
const listeners = new Set<() => void>();

function readSession(): PreviewState | null {
  try {
    const raw = sessionStorage.getItem(SS_PREVIEW_MODE);
    return raw ? (JSON.parse(raw) as PreviewState) : null;
  } catch {
    return null;
  }
}

function writeSession(state: PreviewState | null) {
  try {
    if (state) sessionStorage.setItem(SS_PREVIEW_MODE, JSON.stringify(state));
    else sessionStorage.removeItem(SS_PREVIEW_MODE);
  } catch {
    /* storage unavailable — in-memory only */
  }
}

function notify() {
  listeners.forEach((l) => l());
}

export function isPreviewActive(): boolean {
  return previewState != null;
}

export function getPreviewState(): PreviewState | null {
  return previewState;
}

export function getPreviewData(): SnapshotData | null {
  return previewData;
}

export function subscribePreview(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Throw when a write is attempted during preview mode. */
export function assertNotPreview(action = 'This action'): void {
  if (previewState) throw new PreviewModeError(action);
}

// ---------------- React provider ----------------

const PreviewContext = createContext<PreviewContextValue>({
  active: false,
  state: null,
  data: null,
  loading: false,
  enter: () => undefined,
  exit: () => undefined,
});

export const usePreview = (): PreviewContextValue => useContext(PreviewContext);

export const PreviewProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // On boot, restore the module-level store from sessionStorage so
  // isPreviewActive()/getPreviewData() work immediately after a
  // mid-preview page reload (e.g. navigating to the public site).
  const [state, setState] = useState<PreviewState | null>(() => {
    const restored = readSession();
    previewState = restored;
    return restored;
  });
  const [data, setData] = useState<SnapshotData | null>(null);
  const [loading, setLoading] = useState(false);
  const { user, role, loading: authLoading } = useAuth();

  // Restore the in-memory snapshot payload after a page refresh
  // (the preview pointer survives in sessionStorage; the data does not).
  useEffect(() => {
    let cancelled = false;
    const current = readSession();
    if (!current || previewData) return;
    const canReadSnapshots = !authLoading && user != null && (role === 'super_admin' || role === 'admin');
    if (!canReadSnapshots) return;
    if (!current.snapshotId) return;
    setLoading(true);
    loadSnapshotData(current.snapshotId)
      .then((payload) => {
        if (cancelled) return;
        previewData = payload;
        setData(payload);
        notify(); // re-render preview-aware hooks (e.g. site settings)
      })
      .catch(() => {
        /* stays in preview with banner; explorer shows "unavailable" */
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user, role]);

  const enter = (next: PreviewState, payload: SnapshotData | null) => {
    previewState = next;
    previewData = payload;
    writeSession(next);
    setState(next);
    setData(payload);
    notify();
  };

  const exit = () => {
    previewState = null;
    previewData = null;
    writeSession(null);
    setState(null);
    setData(null);
    notify();
  };

  // Keep module state in sync if another tab changed the session key.
  useEffect(() => {
    const onStorage = () => {
      const next = readSession();
      previewState = next;
      setState(next);
      if (!next) {
        previewData = null;
        setData(null);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const value = useMemo(
    () => ({ active: state != null, state, data, loading, enter, exit }),
    [state, data, loading]
  );

  return <PreviewContext.Provider value={value}>{children}</PreviewContext.Provider>;
};

// ---------------- persistent top banner ----------------

/**
 * Persistent, app-wide banner shown while preview mode is active.
 * Rendered once at the root of the app (public site AND admin).
 */
export const PreviewBanner: React.FC = () => {
  const { active, state, exit } = usePreview();
  if (!active || !state) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-0 left-0 right-0 z-[130] h-12 bg-gradient-to-r from-blue-900 via-blue-800 to-indigo-800 text-white flex items-center justify-center gap-3 px-4 shadow-lg"
    >
      <span className="flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-black uppercase tracking-widest">
        <Eye size={13} />
        Read-Only
      </span>
      <p className="text-xs md:text-sm font-bold text-center truncate">
        Previewing Version{' '}
        <span className="font-black text-yellow-300">{state.release.version}</span> (Read-Only Snapshot
        Mode) — data &amp; settings shown from snapshot
        {state.snapshotId ? ` ${state.snapshotId}` : ''}
      </p>
      <button
        type="button"
        onClick={exit}
        className="flex items-center gap-1.5 bg-white text-blue-900 rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-widest hover:bg-yellow-300 transition-colors shrink-0"
        aria-label="Exit preview to live version"
      >
        <EyeOff size={13} />
        <span className="hidden sm:inline">Exit to Live Version</span>
        <span className="sm:hidden">Exit</span>
      </button>
    </div>
  );
};

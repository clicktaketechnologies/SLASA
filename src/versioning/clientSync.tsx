// ============================================================
// SLASA Academy — Smart Frontend Cache & Client Sync (v2.1)
//
// On boot (before rendering) the provider:
//   1. fetches the static manifest /version.json (cache-busted;
//      kept in sync with src/versioning/version.ts by the
//      prebuild script),
//   2. compares it with localStorage 'slasa:v2.1:app_version',
//   3. when it differs:
//        • clears stale UI / Service-Worker caches ONLY
//          (Cache Storage — auth tokens and user state live in
//          Firebase Auth persistence and are never touched),
//        • records the new version (localStorage keys are only
//          ever ADDED, never removed — expand-and-contract),
//        • shows a non-intrusive "New Update Available —
//          What's New" dialog with the changelog, then reloads
//          cleanly.
// ============================================================

import React, { createContext, useContext, useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, RefreshCw, X } from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import {
  APP_VERSION,
  CURRENT_RELEASE_NOTES,
  LS_APP_VERSION,
  SYSTEM_RELEASES_COL,
} from './version';

interface UpdateInfo {
  version: string;
  title: string;
  new_features: string[];
  bug_fixes: string[];
}

interface VersionSyncContextValue {
  clientVersion: string | null;
  update: UpdateInfo | null;
  dismiss: () => void;
  reload: () => void;
}

const VersionSyncContext = createContext<VersionSyncContextValue>({
  clientVersion: null,
  update: null,
  dismiss: () => undefined,
  reload: () => undefined,
});

export const useVersionSync = (): VersionSyncContextValue => useContext(VersionSyncContext);

/** Fetch the deployed manifest, falling back to the compiled constant. */
async function fetchManifestVersion(): Promise<string> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { appVersion?: string };
      if (data.appVersion) return data.appVersion;
    }
  } catch {
    /* offline / dev server without manifest — fall back */
  }
  return APP_VERSION;
}

/**
 * Clear stale UI / Service-Worker caches. ONLY Cache Storage keys
 * are removed: Firebase Auth tokens (IndexedDB + localStorage)
 * and all other local state survive the update.
 */
async function clearStaleCaches(): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch {
    /* Cache API unavailable — SW caches not in use anyway */
  }
}

/** Pull the changelog for a version from the release registry. */
async function fetchReleaseNotes(version: string): Promise<UpdateInfo> {
  try {
    const snap = await getDocs(collection(db, SYSTEM_RELEASES_COL));
    const rel = snap.docs
      .map((d) => d.data())
      .find((d) => d.version === version);
    if (rel) {
      return {
        version,
        title: (rel.release_title as string) ?? 'Update',
        new_features: (rel.new_features as string[]) ?? [],
        bug_fixes: (rel.bug_fixes as string[]) ?? [],
      };
    }
  } catch {
    /* registry unreachable — fall back to compiled notes */
  }
  return {
    version,
    title: CURRENT_RELEASE_NOTES.title,
    new_features: CURRENT_RELEASE_NOTES.new_features,
    bug_fixes: CURRENT_RELEASE_NOTES.bug_fixes,
  };
}

export const VersionSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [clientVersion, setClientVersion] = useState<string | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const deployed = await fetchManifestVersion();
      if (cancelled) return;
      setClientVersion(deployed);

      let stored: string | null = null;
      try {
        stored = localStorage.getItem(LS_APP_VERSION);
      } catch {
        return; // storage unavailable — nothing to compare
      }

      if (!stored) {
        // First visit on this device: remember the version, no dialog.
        try {
          localStorage.setItem(LS_APP_VERSION, deployed);
        } catch {
          /* ignore */
        }
        return;
      }

      if (stored !== deployed) {
        // New deployment detected: refresh caches (auth untouched),
        // remember the new version, then show the What's New dialog.
        await clearStaleCaches();
        try {
          localStorage.setItem(LS_APP_VERSION, deployed);
        } catch {
          /* ignore */
        }
        const notes = await fetchReleaseNotes(deployed);
        if (!cancelled) setUpdate(notes);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const dismiss = () => setUpdate(null);
  const reload = () => window.location.reload();

  return (
    <VersionSyncContext.Provider value={{ clientVersion, update, dismiss, reload }}>
      {children}
      {update && <UpdateDialog info={update} onReload={reload} onDismiss={dismiss} />}
    </VersionSyncContext.Provider>
  );
};

// ---------------- What's New dialog ----------------
// Self-contained (no motion import) so the entry bundle stays lean.

const UpdateDialog: React.FC<{
  info: UpdateInfo;
  onReload: () => void;
  onDismiss: () => void;
}> = ({ info, onReload, onDismiss }) => (
  <div className="fixed inset-0 z-[110] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="New update available">
    <div className="absolute inset-0 bg-neutral-900/60 backdrop-blur-sm" onClick={onDismiss} aria-hidden />
    <div className="relative bg-white rounded-[2.5rem] shadow-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-8 md:p-10">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div className="flex items-center gap-4">
          <div className="bg-primary/10 text-primary rounded-2xl p-4">
            <Sparkles size={26} />
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mb-1">
              New Update Available
            </p>
            <h2 className="text-2xl font-black text-neutral-900 tracking-tight">
              {info.version} — What&rsquo;s New
            </h2>
            <p className="text-sm text-neutral-500 font-medium mt-0.5">{info.title}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-3 text-neutral-400 hover:bg-neutral-100 rounded-full transition-all"
          aria-label="Dismiss update notice"
        >
          <X size={22} />
        </button>
      </div>

      {info.new_features.length > 0 && (
        <section className="mb-5">
          <h3 className="text-[10px] font-black uppercase tracking-widest text-green-600 mb-2">
            New Features
          </h3>
          <ul className="space-y-2">
            {info.new_features.map((f, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm text-neutral-700 font-medium leading-relaxed">
                <span className="text-green-600 font-black shrink-0">+</span>
                {f}
              </li>
            ))}
          </ul>
        </section>
      )}

      {info.bug_fixes.length > 0 && (
        <section className="mb-7">
          <h3 className="text-[10px] font-black uppercase tracking-widest text-blue-600 mb-2">
            Bug Fixes
          </h3>
          <ul className="space-y-2">
            {info.bug_fixes.map((f, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm text-neutral-700 font-medium leading-relaxed">
                <CheckCircle2 size={15} className="text-blue-500 shrink-0 mt-0.5" />
                {f}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          type="button"
          onClick={onReload}
          className="btn-primary flex-1 py-3.5 rounded-2xl text-sm font-black flex items-center justify-center gap-2"
        >
          <RefreshCw size={16} />
          Reload to Update
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="flex-1 py-3.5 rounded-2xl text-sm font-bold text-neutral-500 border border-neutral-200 hover:bg-neutral-50 transition-all"
        >
          Maybe Later
        </button>
      </div>
      <p className="text-[11px] text-neutral-400 font-medium mt-4 text-center">
        Caches were refreshed automatically — you stay signed in.
      </p>
    </div>
  </div>
);

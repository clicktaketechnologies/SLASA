import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { DEFAULT_SITE_SETTINGS, SiteSettings } from '../types';
import { SnapshotData } from '../versioning/version';
import {
  isPreviewActive,
  getPreviewData,
  subscribePreview,
} from '../versioning/preview';

let cache: SiteSettings | null = null;
const listeners = new Set<(s: SiteSettings) => void>();

/** Extract site settings from a snapshot payload (time-travel preview). */
function settingsFromSnapshot(data: SnapshotData | null): SiteSettings | null {
  const row = data?.settings?.find((d) => d.id === 'site_settings');
  if (!row) return null;
  const partial = row as Partial<SiteSettings>;
  return {
    ...DEFAULT_SITE_SETTINGS,
    ...partial,
    announcement: { ...DEFAULT_SITE_SETTINGS.announcement, ...(partial.announcement ?? {}) },
    socials: { ...(partial.socials ?? {}) },
    seo: { ...DEFAULT_SITE_SETTINGS.seo, ...(partial.seo ?? {}) },
  };
}

/**
 * Live site settings from Firestore doc settings/site_settings,
 * falling back to typed defaults when unset or unreadable.
 * Shared cache so Navbar/Footer/Home don't open extra listeners.
 *
 * v2.1: when the app is in read-only Time-Travel preview mode the
 * settings are served from the previewed version's SNAPSHOT
 * instead of the live database — the public site then renders
 * exactly the data of that release without touching Firestore.
 */
export function useSiteSettings(): SiteSettings {
  const [settings, setSettings] = useState<SiteSettings>(
    () => (isPreviewActive() ? settingsFromSnapshot(getPreviewData()) : null) ?? cache ?? DEFAULT_SITE_SETTINGS
  );
  const [previewTick, setPreviewTick] = useState(0);

  // Re-render when preview mode is entered/exited or its data loads.
  useEffect(() => {
    const unsub = subscribePreview(() => setPreviewTick((t) => t + 1));
    return unsub;
  }, []);

  // Live listener — suspended while previewing a snapshot.
  useEffect(() => {
    if (previewTick >= 0 && isPreviewActive()) return () => undefined;
    if (listeners.has(setSettings)) return () => undefined;

    listeners.add(setSettings);
    let unsub = () => undefined as void;
    try {
      unsub = onSnapshot(
        doc(db, 'settings', 'site_settings'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as Partial<SiteSettings>;
            const merged: SiteSettings = {
              ...DEFAULT_SITE_SETTINGS,
              ...data,
              announcement: { ...DEFAULT_SITE_SETTINGS.announcement, ...(data.announcement ?? {}) },
              socials: { ...(data.socials ?? {}) },
              seo: { ...DEFAULT_SITE_SETTINGS.seo, ...(data.seo ?? {}) },
            };
            cache = merged;
            listeners.forEach((l) => l(merged));
          } else {
            cache = DEFAULT_SITE_SETTINGS;
            listeners.forEach((l) => l(DEFAULT_SITE_SETTINGS));
          }
        },
        () => {
          /* offline / permission — keep defaults */
        }
      );
    } catch {
      /* offline — keep defaults */
    }

    return () => {
      listeners.delete(setSettings);
      unsub();
    };
  }, [previewTick]);

  // Serve snapshot data while previewing.
  if (isPreviewActive()) {
    const fromSnapshot = settingsFromSnapshot(getPreviewData());
    if (fromSnapshot) return fromSnapshot;
  }

  return settings;
}

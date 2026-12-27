// ============================================================
// SLASA Academy — AMS (Academy Management System) API layer
// ============================================================
// Centralised client for the external AMS portal:
//   https://ams.clicktaketech.com/slasa
//
// Build-time configuration (.env / Vite):
//   VITE_AMS_API_BASE_URL  base URL of the AMS REST API
//                           (default: https://ams.clicktaketech.com/slasa)
//   VITE_AMS_API_TOKEN     optional bearer token (Authorization: Bearer …)
//   VITE_AMS_API_KEY       optional API key (X-API-Key header)
//   VITE_AMS_TIMEOUT_MS    request timeout (default 12000)
//   VITE_AMS_FALLBACK      'off' disables the mock fallback adapter
//
// Resilience contract (spec v3.5):
//   - AMS data NEVER overwrites local CMS/academic records — this
//     layer is read-only against the AMS and writes nothing to the
//     local DB. Consumers keep their own collections.
//   - When the AMS is unreachable (CORS, timeout, 5xx…) the client
//     falls back to the last successful response cached in
//     localStorage, then to a clearly-labelled demo dataset.
//   - Every resource surfaces a sync status:
//       'live'    → fresh data from the AMS
//       'cached'  → AMS unreachable, stale-but-real cached data
//       'offline' → no cache either; demo data is shown
// ============================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AmsAttendanceSummary,
  AmsEnrollment,
  AmsInvoice,
  AmsStudent,
  AmsSyncStatus,
} from '../types';

// ---------------- configuration ----------------

export const AMS_BASE_URL: string =
  (import.meta.env.VITE_AMS_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ||
  'https://ams.clicktaketech.com/slasa';

const AMS_TOKEN = (import.meta.env.VITE_AMS_API_TOKEN as string | undefined) || '';
const AMS_API_KEY = (import.meta.env.VITE_AMS_API_KEY as string | undefined) || '';
const TIMEOUT_MS = Number(import.meta.env.VITE_AMS_TIMEOUT_MS || 12000);
const FALLBACK_DISABLED = import.meta.env.VITE_AMS_FALLBACK === 'off';
const CACHE_PREFIX = 'slasa:v3.5:ams:';

// ---------------- low-level fetch ----------------

export class AmsError extends Error {
  kind: 'network' | 'cors' | 'timeout' | 'http' | 'parse';
  status?: number;
  constructor(kind: AmsError['kind'], message: string, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (AMS_TOKEN) headers.Authorization = `Bearer ${AMS_TOKEN}`;
  if (AMS_API_KEY) headers['X-API-Key'] = AMS_API_KEY;
  return headers;
}

/** True when the AMS lives on another origin than the app (typical — Firebase front / AMS API). */
const isCrossOrigin = (): boolean => {
  try {
    return new URL(AMS_BASE_URL).origin !== window.location.origin;
  } catch {
    return true;
  }
};

/** Raw AMS request with timeout + typed failure modes. */
async function amsFetch(path: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${AMS_BASE_URL}${path}`, {
      method: 'GET',
      headers: authHeaders(),
      signal: controller.signal,
    });
  } catch (err) {
    const aborted = (err as Error)?.name === 'AbortError';
    // A fetch that rejects before a response means the AMS was
    // unreachable, DNS failed, or the browser blocked the call
    // (missing CORS headers) — indistinguishable from JS.
    throw new AmsError(
      aborted ? 'timeout' : isCrossOrigin() ? 'cors' : 'network',
      aborted ? 'AMS request timed out' : 'AMS endpoint unreachable (network/CORS)'
    );
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new AmsError('http', `AMS responded ${res.status}`, res.status);
  try {
    return await res.json();
  } catch {
    throw new AmsError('parse', 'AMS returned a non-JSON body');
  }
}

// ---------------- normalisation ----------------

/** Accepts AMS list payloads in any common envelope: array, {data}, {results}, {items}, {students}… */
function asArray(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    for (const key of ['data', 'results', 'items', 'records', 'students', 'rows']) {
      const inner = obj[key];
      if (Array.isArray(inner)) return inner as Record<string, unknown>[];
      if (inner && typeof inner === 'object') {
        const nested = asArray(inner);
        if (nested.length) return nested;
      }
    }
  }
  return [];
}

const str = (v: unknown, fallback = ''): string =>
  typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : fallback;
const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : fallback;
};
const isoOrNull = (v: unknown): string | null => {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export function normalizeStudent(raw: Record<string, unknown>): AmsStudent {
  return {
    id: str(raw.id ?? raw.studentId ?? raw.uuid) || `ams-${Math.random().toString(36).slice(2, 10)}`,
    name: str(raw.name ?? raw.full_name ?? raw.student_name ?? raw.fullName, 'Unnamed'),
    email: str(raw.email ?? raw.email_address ?? raw.contact_email),
    phone: str(raw.phone ?? raw.mobile ?? raw.phone_number ?? raw.contact_phone),
    yearGroup: str(raw.yearGroup ?? raw.year_group ?? raw.year ?? raw.grade, '—'),
    keyStage: str(raw.keyStage ?? raw.key_stage ?? raw.stage, '—'),
    status: str(raw.status ?? raw.student_status, 'active').toLowerCase(),
    guardianName: str(raw.guardianName ?? raw.parent_name ?? raw.parentName ?? raw.guardian),
    guardianPhone: str(raw.guardianPhone ?? raw.parent_phone ?? raw.parentPhone ?? raw.guardian_phone),
  };
}

export function normalizeEnrollment(raw: Record<string, unknown>): AmsEnrollment {
  return {
    id: str(raw.id ?? raw.enrollmentId ?? raw.enrolment_id) || `enr-${Math.random().toString(36).slice(2, 10)}`,
    studentId: str(raw.studentId ?? raw.student_id),
    courseTitle: str(raw.courseTitle ?? raw.course ?? raw.course_title ?? raw.programme, 'Unnamed course'),
    batch: str(raw.batch ?? raw.batch_name ?? raw.class_name ?? raw.group, '—'),
    subject: str(raw.subject ?? raw.subject_name, '—'),
    progressPct: Math.max(0, Math.min(100, num(raw.progressPct ?? raw.progress ?? raw.progress_pct))),
    startDate: isoOrNull(raw.startDate ?? raw.start_date),
    endDate: isoOrNull(raw.endDate ?? raw.end_date),
  };
}

export function normalizeAttendance(raw: Record<string, unknown>): AmsAttendanceSummary {
  const present = num(raw.present ?? raw.present_count);
  const absent = num(raw.absent ?? raw.absent_count);
  const late = num(raw.late ?? raw.late_count);
  const excused = num(raw.excused ?? raw.excused_count);
  const rateRaw = num(raw.ratePct ?? raw.rate ?? raw.attendance_rate, -1);
  const total = num(raw.totalSessions ?? raw.total ?? raw.sessions) || present + absent + late + excused;
  return {
    studentId: str(raw.studentId ?? raw.student_id),
    present,
    absent,
    late,
    excused,
    totalSessions: total,
    ratePct: rateRaw >= 0 ? rateRaw : total ? Math.round(((present + late) / total) * 100) : 0,
  };
}

export function normalizeInvoice(raw: Record<string, unknown>): AmsInvoice {
  return {
    id: str(raw.id ?? raw.invoiceId ?? raw.invoice_id) || `inv-${Math.random().toString(36).slice(2, 10)}`,
    studentId: str(raw.studentId ?? raw.student_id),
    studentName: str(raw.studentName ?? raw.student_name, '—'),
    description: str(raw.description ?? raw.item ?? raw.title ?? raw.notes, 'Tuition'),
    amount: num(raw.amount ?? raw.total ?? raw.value ?? raw.fee),
    currency: str(raw.currency, 'GBP'),
    status: str(raw.status ?? raw.payment_status, 'pending').toLowerCase(),
    dueDate: isoOrNull(raw.dueDate ?? raw.due_date),
    paidDate: isoOrNull(raw.paidDate ?? raw.paid_date ?? raw.paidAt),
  };
}

// ---------------- mock / demo adapter ----------------
// Served only when the AMS is unreachable AND no cache exists —
// clearly labelled "AMS demo data" in the UI.

export const AMS_MOCK = {
  students: [
    { id: 'AMS-1001', name: 'Aisha Rahman', email: 'guardian.rahman@example.com', phone: '07700 900123', yearGroup: 'Y10', keyStage: 'GCSE', status: 'active', guardianName: 'Farhana Rahman', guardianPhone: '07700 900123' },
    { id: 'AMS-1002', name: 'Daniel Okoye', email: 'd.okoye@example.com', phone: '07700 900223', yearGroup: 'Y6', keyStage: 'KS2', status: 'active', guardianName: 'Grace Okoye', guardianPhone: '07700 900223' },
    { id: 'AMS-1003', name: 'Hafsa Malik', email: 'h.malik@example.com', phone: '07700 900323', yearGroup: 'Y12', keyStage: 'A Level', status: 'active', guardianName: 'Imran Malik', guardianPhone: '07700 900323' },
    { id: 'AMS-1004', name: 'Leo Fischer', email: 'l.fischer@example.com', phone: '07700 900423', yearGroup: 'Y3', keyStage: 'KS2', status: 'paused', guardianName: 'Marie Fischer', guardianPhone: '07700 900423' },
    { id: 'AMS-1005', name: 'Sana Iqbal', email: 's.iqbal@example.com', phone: '07700 900523', yearGroup: 'Y9', keyStage: 'KS3', status: 'active', guardianName: 'Tariq Iqbal', guardianPhone: '07700 900523' },
    { id: 'AMS-1006', name: 'Jacob Wright', email: 'j.wright@example.com', phone: '07700 900623', yearGroup: 'Y11', keyStage: 'GCSE', status: 'active', guardianName: 'Emma Wright', guardianPhone: '07700 900623' },
  ] as AmsStudent[],
  enrollments: [
    { id: 'E-1', studentId: 'AMS-1001', courseTitle: 'GCSE Maths Group', batch: 'Sat 10:00 (Basford)', subject: 'Maths', progressPct: 68, startDate: '2026-09-06T00:00:00.000Z', endDate: null },
    { id: 'E-2', studentId: 'AMS-1001', courseTitle: 'GCSE Triple Science', batch: 'Sun 12:00 (Online)', subject: 'Science', progressPct: 41, startDate: '2026-09-08T00:00:00.000Z', endDate: null },
    { id: 'E-3', studentId: 'AMS-1002', courseTitle: 'KS2 English Group', batch: 'Wed 17:00 (Basford)', subject: 'English', progressPct: 77, startDate: '2026-09-09T00:00:00.000Z', endDate: null },
    { id: 'E-4', studentId: 'AMS-1003', courseTitle: 'A Level Maths', batch: 'Fri 18:00 (Online)', subject: 'Maths', progressPct: 55, startDate: '2026-09-10T00:00:00.000Z', endDate: null },
    { id: 'E-5', studentId: 'AMS-1005', courseTitle: 'KS3 Science Club', batch: 'Thu 17:30 (Basford)', subject: 'Science', progressPct: 30, startDate: '2026-11-04T00:00:00.000Z', endDate: null },
    { id: 'E-6', studentId: 'AMS-1006', courseTitle: 'GCSE English Group', batch: 'Sat 09:00 (Basford)', subject: 'English', progressPct: 82, startDate: '2026-09-05T00:00:00.000Z', endDate: null },
  ] as AmsEnrollment[],
  attendance: [
    { studentId: 'AMS-1001', present: 21, absent: 2, late: 1, excused: 1, totalSessions: 25, ratePct: 88 },
    { studentId: 'AMS-1002', present: 24, absent: 0, late: 2, excused: 0, totalSessions: 26, ratePct: 100 },
    { studentId: 'AMS-1003', present: 15, absent: 3, late: 2, excused: 1, totalSessions: 21, ratePct: 81 },
    { studentId: 'AMS-1004', present: 8, absent: 4, late: 0, excused: 2, totalSessions: 14, ratePct: 57 },
    { studentId: 'AMS-1005', present: 10, absent: 1, late: 1, excused: 0, totalSessions: 12, ratePct: 92 },
    { studentId: 'AMS-1006', present: 22, absent: 1, late: 3, excused: 0, totalSessions: 26, ratePct: 96 },
  ] as AmsAttendanceSummary[],
  invoices: [
    { id: 'INV-2026-001', studentId: 'AMS-1001', studentName: 'Aisha Rahman', description: 'GCSE Maths Group — December', amount: 120, currency: 'GBP', status: 'paid', dueDate: '2026-12-01T00:00:00.000Z', paidDate: '2026-11-28T00:00:00.000Z' },
    { id: 'INV-2026-002', studentId: 'AMS-1001', studentName: 'Aisha Rahman', description: 'GCSE Triple Science — December', amount: 120, currency: 'GBP', status: 'pending', dueDate: '2027-01-05T00:00:00.000Z', paidDate: null },
    { id: 'INV-2026-003', studentId: 'AMS-1002', studentName: 'Daniel Okoye', description: 'KS2 English Group — December', amount: 120, currency: 'GBP', status: 'paid', dueDate: '2026-12-01T00:00:00.000Z', paidDate: '2026-12-01T00:00:00.000Z' },
    { id: 'INV-2026-004', studentId: 'AMS-1003', studentName: 'Hafsa Malik', description: 'A Level Maths — December', amount: 200, currency: 'GBP', status: 'overdue', dueDate: '2026-12-05T00:00:00.000Z', paidDate: null },
    { id: 'INV-2026-005', studentId: 'AMS-1005', studentName: 'Sana Iqbal', description: 'KS3 Science Club — November', amount: 100, currency: 'GBP', status: 'paid', dueDate: '2026-11-25T00:00:00.000Z', paidDate: '2026-11-24T00:00:00.000Z' },
    { id: 'INV-2026-006', studentId: 'AMS-1006', studentName: 'Jacob Wright', description: 'GCSE English Group — December', amount: 120, currency: 'GBP', status: 'pending', dueDate: '2027-01-05T00:00:00.000Z', paidDate: null },
  ] as AmsInvoice[],
};

// ---------------- cache ----------------

interface CacheEntry<T> {
  data: T;
  syncedAt: number; // epoch ms
}

function readCache<T>(key: string): CacheEntry<T> | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.syncedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ data, syncedAt: Date.now() } satisfies CacheEntry<T>));
  } catch {
    /* storage full / disabled — cache is best-effort */
  }
}

export function clearAmsCache(): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

// ---------------- resource loader (live → cached → demo) ----------------

export interface AmsResource<T> {
  data: T;
  status: AmsSyncStatus;
  /** true when the mock/demo dataset is being served. */
  isDemo: boolean;
  lastSyncedAt: number | null;
  error: string | null;
}

async function loadAms<T>(cacheKey: string, fetcher: () => Promise<T>, demo?: () => T): Promise<AmsResource<T>> {
  try {
    const data = await fetcher();
    writeCache(cacheKey, data);
    return { data, status: 'live', isDemo: false, lastSyncedAt: Date.now(), error: null };
  } catch (err) {
    const message = err instanceof AmsError ? err.message : 'AMS unreachable';
    const cached = readCache<T>(cacheKey);
    if (cached) {
      // Real AMS data, possibly stale — kept (never dropped) while offline.
      return { data: cached.data, status: 'cached', isDemo: false, lastSyncedAt: cached.syncedAt, error: message };
    }
    if (demo && !FALLBACK_DISABLED) {
      // Last resort: clearly-labelled demo data keeps the panel usable.
      return { data: demo(), status: 'offline', isDemo: true, lastSyncedAt: null, error: message };
    }
    return { data: [] as unknown as T, status: 'offline', isDemo: false, lastSyncedAt: null, error: message };
  }
}

// ---------------- endpoints ----------------

export const amsApi = {
  students: () =>
    loadAms<AmsStudent[]>(
      'students',
      async () => asArray(await amsFetch('/api/students')).map(normalizeStudent),
      () => AMS_MOCK.students
    ),
  enrollments: () =>
    loadAms<AmsEnrollment[]>(
      'enrollments',
      async () => asArray(await amsFetch('/api/enrollments')).map(normalizeEnrollment),
      () => AMS_MOCK.enrollments
    ),
  attendance: () =>
    loadAms<AmsAttendanceSummary[]>(
      'attendance',
      async () => asArray(await amsFetch('/api/attendance')).map(normalizeAttendance),
      () => AMS_MOCK.attendance
    ),
  invoices: () =>
    loadAms<AmsInvoice[]>(
      'invoices',
      async () => asArray(await amsFetch('/api/invoices')).map(normalizeInvoice),
      () => AMS_MOCK.invoices
    ),
  /** Convenience: one bundled snapshot (parallel, single sync status). */
  snapshot: async (): Promise<
    AmsResource<{ students: AmsStudent[]; enrollments: AmsEnrollment[]; attendance: AmsAttendanceSummary[]; invoices: AmsInvoice[] }>
  > => {
    const [students, enrollments, attendance, invoices] = await Promise.all([
      amsApi.students(),
      amsApi.enrollments(),
      amsApi.attendance(),
      amsApi.invoices(),
    ]);
    const degraded = [students, enrollments, attendance, invoices].find((r) => r.status !== 'live') ?? students;
    return {
      data: {
        students: students.data,
        enrollments: enrollments.data,
        attendance: attendance.data,
        invoices: invoices.data,
      },
      status: degraded.status,
      isDemo: students.isDemo || enrollments.isDemo || attendance.isDemo || invoices.isDemo,
      lastSyncedAt: students.lastSyncedAt,
      error: degraded.error,
    };
  },
};

// ---------------- React hooks ----------------

/** Load one AMS resource with loading state + manual retry. */
export function useAmsResource<T>(
  loader: () => Promise<AmsResource<T>>,
  deps: unknown[] = [],
  /** Initial data while the first request is in flight (defaults to `[] as T`). */
  initial?: T
): AmsResource<T> & { loading: boolean; retry: () => void } {
  const [state, setState] = useState<AmsResource<T>>({
    data: initial !== undefined ? initial : ([] as unknown as T),
    status: 'offline',
    isDemo: false,
    lastSyncedAt: null,
    error: null,
  });
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const key = JSON.stringify(deps);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loaderRef
      .current()
      .then((r) => {
        if (!cancelled) setState(r);
      })
      .catch((err: Error) => {
        if (!cancelled) setState((prev) => ({ ...prev, error: err.message, status: 'offline' }));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reloadKey]);

  const retry = useCallback(() => setReloadKey((k) => k + 1), []);
  return { ...state, loading, retry };
}

/** "Synced with AMS" / "Cached / Offline" pill used wherever AMS data appears. */
export const amsStatusMeta = (
  status: AmsSyncStatus,
  isDemo: boolean
): { label: string; cls: string; dot: string } => {
  if (isDemo) {
    return { label: 'AMS demo data', cls: 'bg-blue-50 text-blue-700 border-blue-100', dot: 'bg-blue-500' };
  }
  if (status === 'live') {
    return { label: 'Synced with AMS', cls: 'bg-green-50 text-green-700 border-green-100', dot: 'bg-green-500' };
  }
  if (status === 'cached') {
    return { label: 'Cached / AMS offline', cls: 'bg-amber-50 text-amber-700 border-amber-100', dot: 'bg-amber-500' };
  }
  return { label: 'Offline / AMS unreachable', cls: 'bg-red-50 text-red-700 border-red-100', dot: 'bg-red-500' };
};

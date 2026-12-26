// ============================================================
// Tiny fetch client for the Turso-backed API (/api/auth/*).
//
// - Local dev: Vite proxies /api → http://127.0.0.1:4001
//   (same-origin from the browser's view, cookie just works).
// - Production: the site is on Firebase Hosting and the API runs
//   on Render → calls go cross-origin with the session cookie
//   (SameSite=None; Secure + CORS are handled server-side).
//   Override at build time with VITE_API_URL if the Render
//   service is renamed.
// ============================================================
export const API_BASE: string =
  (import.meta.env.VITE_API_URL as string | undefined)
  || (import.meta.env.PROD ? 'https://slasa-api.onrender.com' : '');

export interface SessionUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoURL: string | null;
  role: string;
  status: string;
  phone: string;
  metadata: { creationTime: string | null; lastSignInTime: string | null };
}

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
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
    /* non-JSON */
  }
  if (!res.ok) {
    throw new ApiError(data?.code || 'unknown', data?.message || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

/** {__type:'date', iso} → Firestore-like {seconds} for fmtDate()/fmtDateTime(). */
export const toSeconds = (v: unknown): { seconds: number; nanoseconds: number } | null => {
  if (!v || typeof v !== 'object') return null;
  const s = v as { __type?: string; iso?: string };
  if (s.__type !== 'date' || !s.iso) return null;
  const ms = new Date(s.iso).getTime();
  return { seconds: Math.floor(ms / 1000), nanoseconds: 0 };
};

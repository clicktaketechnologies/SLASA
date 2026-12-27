// ============================================================
// SLASA Academy — Turso-backed API (auth + data layer)
// ============================================================
// Runs as:
//   1. A Firebase Cloud Function (functions/index.mjs wraps this)
//   2. A standalone Node server (root server.mjs)
//
// All state lives in Turso (libSQL/SQLite):
//   users          — panel logins (email + scrypt password hash + role)
//   sessions       — server-side session tokens (httpOnly cookie)
//   login_events   — every panel login attempt (success + failure)
//   records        — generic document store for all panel/site data
// ============================================================
import express from 'express';
import crypto from 'node:crypto';
import { createClient } from '@libsql/client/web';
import { ensureSchema, seedIfEmpty } from './seed.mjs';

// ---------------- env ----------------
const TURSO_URL = (process.env.TURSO_DATABASE_URL || '').replace(/^libsql:\/\//, 'https://');
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN || '';
const SESSION_SECRET = process.env.SESSION_SECRET || 'slasa-dev-secret';
const COOKIE_NAME = 'slasa_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
// Comma-separated list of browser origins allowed to call this
// API with credentials (e.g. https://slasa-uk.web.app). Empty =
// fall back to the known production frontends (see below).
const CONFIGURED_ORIGINS = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
// Safety net: when ALLOWED_ORIGIN is not configured on the host
// (Render), the CORS middleware used to be disabled entirely —
// browser sign-ins then failed with "Failed to fetch" (preflight
// 404). Default to the production frontends instead so logins
// always work; set ALLOWED_ORIGIN to override.
const DEFAULT_ORIGINS = ['https://slasa-uk.web.app', 'https://slasa-uk.firebaseapp.com'];
const ALLOWED_ORIGINS = CONFIGURED_ORIGINS.length > 0 ? CONFIGURED_ORIGINS : DEFAULT_ORIGINS;

if (!TURSO_URL || !TURSO_TOKEN) {
  console.warn('[api] TURSO_DATABASE_URL / TURSO_AUTH_TOKEN missing — API will fail. Check .env');
}

// Crash-safe client creation: an empty/invalid URL must NEVER throw at
// import time (it would kill the process before the server can bind its
// port — the Render "Application loading" crash-loop). With a placeholder
// host every query simply fails, which the retry loop in server.mjs
// handles; the moment real values are set the process restarts with a
// working client.
const SAFE_TURSO_URL = TURSO_URL && /^https:\/\//.test(TURSO_URL)
  ? TURSO_URL
  : 'https://database-not-configured.invalid';

const db = createClient({ url: SAFE_TURSO_URL, authToken: TURSO_TOKEN || 'not-configured' });

const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const dateSentinel = (iso) => ({ __type: 'date', iso: iso ?? nowIso() });

// ---------------- password hashing (scrypt) ----------------
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}
export function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const candidate = crypto.scryptSync(password, salt, 64);
    return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

// ---------------- RBAC ----------------
const RANK = { super_admin: 50, admin: 40, staff: 30, teacher: 20, student: 10, parent: 10 };
const isAdmin = (u) => !!u && RANK[u.role] >= RANK.admin;
const isStaff = (u) => !!u && RANK[u.role] >= RANK.staff;
const isSuperAdmin = (u) => !!u && RANK[u.role] >= RANK.super_admin;

const PUBLIC_READ = new Set(['pages', 'staff', 'settings', 'testimonials', 'faqs', 'courses', 'news', 'gallery', 'feedbacks', 'system_releases', 'system_config']);

// Per-role document filters for role-scoped reads. Mirrors (and slightly
// improves on) the old Firestore rules: parents can now read their own
// children's student records, students see only their own sessions.
// Returns null when no doc-level filtering is needed.
function docFilter(root, user) {
  switch (root) {
    case 'sessions':
      if (!user) return () => false; // anonymous read is denied anyway (defence in depth)
      if (isStaff(user) || user.role === 'teacher') return null;
      return (doc) => Array.isArray(doc.studentIds) && doc.studentIds.includes(user.id);
    case 'feedback':
      if (!user) return () => false;
      if (isAdmin(user)) return null;
      if (user.role === 'teacher') return (doc) => doc.teacherId === user.id;
      return (doc) => doc.studentId === user.id;
    case 'submissions':
      if (!user) return () => false;
      if (isStaff(user) || user.role === 'teacher') return null;
      return (doc) => doc.studentId === user.id;
    case 'homework':
      // Students/parents only see homework aimed at them ('all' audience or explicit id).
      if (!user) return () => false;
      if (isStaff(user) || user.role === 'teacher') return null;
      return (doc) =>
        doc.audience === 'all' ||
        (Array.isArray(doc.studentIds) && doc.studentIds.includes(user.id));
    case 'homework_submissions':
      if (!user) return () => false;
      if (isStaff(user) || user.role === 'teacher') return null;
      return (doc) => doc.studentId === user.id;
    case 'quiz_attempts':
      if (!user) return () => false;
      if (isStaff(user) || user.role === 'teacher') return null;
      return (doc) => doc.studentId === user.id;
    case 'doubt_threads':
      if (!user) return () => false;
      if (isStaff(user) || user.role === 'teacher') return null;
      return (doc) => doc.studentId === user.id;
    default:
      return null;
  }
}

function canReadCollection(root, user) {
  if (PUBLIC_READ.has(root)) return true;
  if (!user) return false;
  switch (root) {
    case 'users':
      return isStaff(user) || user.role === 'teacher';
    case 'lessons':
      return true; // any authenticated (same as old rules)
    case 'leads':
    case 'assessments':
    case 'payments':
      return isStaff(user);
    case 'students':
      return isStaff(user) || user.role === 'teacher' || user.role === 'parent';
    case 'sessions':
    case 'feedback':
    case 'submissions':
      return true; // any authenticated, doc-filtered
    // ---- Academic Management (v3.5) ----
    case 'homework':
    case 'homework_submissions':
    case 'question_bank':
    case 'quiz_attempts':
    case 'study_materials':
    case 'doubt_threads':
      return true; // any authenticated, doc-filtered where relevant
    case 'audit_log':
    case 'newsletter_subscribers':
    case 'notification_templates':
    case 'system_snapshots':
    case 'system_migrations':
      return isAdmin(user);
    default:
      return isAdmin(user);
  }
}

function canWrite(op, root, user, existingDoc, incomingData) {
  if (!user) return false;
  const data = incomingData || {};
  const isCreate = op === 'create';
  const isGrader = isStaff(user) || user.role === 'teacher';
  switch (root) {
    case 'users':
      return false; // panel logins are managed via /api/auth/users only
    case 'pages':
    case 'staff':
    case 'testimonials':
    case 'faqs':
    case 'courses':
    case 'news':
    case 'gallery':
    case 'notification_templates':
    case 'settings':
      return isAdmin(user);
    case 'leads':
      return isStaff(user);
    case 'assessments':
      return isStaff(user);
    case 'students':
      return isStaff(user);
    case 'sessions':
      if (isStaff(user)) return true;
      return user.role === 'teacher' && data.tutorId === user.id;
    case 'payments':
      return isAdmin(user);
    case 'lessons':
      if (isCreate) return user.role === 'teacher' && data.teacherId === user.id;
      return isAdmin(user) || (user.role === 'teacher' && existingDoc?.teacherId === user.id && data.teacherId === undefined);
    case 'feedback':
      if (isCreate) return user.role === 'teacher' && data.teacherId === user.id;
      return isAdmin(user) || (user.role === 'teacher' && existingDoc?.teacherId === user.id);
    case 'submissions':
      if (isCreate) return data.studentId === user.id;
      return isAdmin(user) || user.role === 'teacher' || existingDoc?.studentId === user.id;
    // ---- Academic Management (v3.5) ----
    case 'homework':
      // Staff and teachers set, update and delete homework.
      return isGrader;
    case 'homework_submissions':
      // Students create their own submissions; staff/teachers grade (update) anything.
      if (isCreate) return data.studentId === user.id || isGrader;
      return isGrader || existingDoc?.studentId === user.id;
    case 'question_bank':
      // Question bank is maintained by staff and teachers.
      return isGrader;
    case 'quiz_attempts':
      // Attempts are written by the student themselves (never edited after the fact).
      return isCreate && data.studentId === user.id;
    case 'study_materials':
      return isGrader;
    case 'doubt_threads':
      // Students ask; staff/teachers answer (update).
      if (isCreate) return data.studentId === user.id;
      return isGrader;
    case 'feedbacks':
      return isAdmin(user); // moderation
    case 'newsletter_subscribers':
      return isAdmin(user);
    case 'audit_log':
      return isCreate && isStaff(user);
    case 'system_releases':
    case 'system_config':
    case 'system_migrations':
      return isSuperAdmin(user);
    case 'system_snapshots':
      return op === 'create' ? isAdmin(user) : isSuperAdmin(user);
    default:
      return isSuperAdmin(user);
  }
}

// Public (unauthenticated) creates — strictly validated, like the old rules.
const isEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
const okStr = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;

function validatePublicCreate(root, data) {
  const sizeOk = Object.keys(data).length <= 30 && Object.values(data).every((v) => {
    if (v == null || typeof v !== 'object') return true;
    return Array.isArray(v) ? v.length <= 50 : true;
  });
  if (!sizeOk) return { ok: false, error: 'Payload too large.' };
  switch (root) {
    case 'leads':
      if (!okStr(String(data.name ?? ''), 150) || !isEmail(data.email)) return { ok: false, error: 'A valid name and e-mail are required.' };
      return { ok: true, force: { status: 'new', createdAt: dateSentinel() } };
    case 'assessments':
      if (!okStr(String(data.parentName ?? ''), 150) || !isEmail(data.email) || !okStr(String(data.phone ?? ''), 40) || !okStr(String(data.childName ?? ''), 150) || !Array.isArray(data.subjects)) return { ok: false, error: 'Invalid assessment request.' };
      return { ok: true, force: { status: 'requested', createdAt: dateSentinel() } };
    case 'feedbacks':
      if (!okStr(String(data.parentName ?? ''), 100) || !okStr(String(data.studentName ?? ''), 100) || !okStr(String(data.contactNo ?? ''), 40) || !isEmail(data.email) || !okStr(String(data.comments ?? ''), 3000)) return { ok: false, error: 'Invalid feedback submission.' };
      return { ok: true, force: { approved: false, createdAt: dateSentinel() } };
    case 'newsletter_subscribers':
      if (!isEmail(data.email) || Object.keys(data).some((k) => !['email', 'createdAt', 'source'].includes(k))) return { ok: false, error: 'Invalid subscription.' };
      return { ok: true, force: { createdAt: dateSentinel() } };
    default:
      return { ok: false, error: 'Not found' };
  }
}

// ---------------- query engine (over records JSON) ----------------
const norm = (v) => (v && typeof v === 'object' && !Array.isArray(v) && v.__type === 'date' ? v.iso : v);

function matches(doc, [field, op, value]) {
  const target = norm(doc[field]);
  const val = norm(value);
  switch (op) {
    case '==': return target === val;
    case '!=': return target !== val;
    case 'in': return Array.isArray(val) && val.includes(target);
    case 'not-in': return Array.isArray(val) && !val.includes(target);
    case 'array-contains': return Array.isArray(target) && target.includes(val);
    case 'array-contains-any': return Array.isArray(target) && Array.isArray(val) && val.some((x) => target.includes(x));
    case '>': return target != null && val != null && target > val;
    case '>=': return target != null && val != null && target >= val;
    case '<': return target != null && val != null && target < val;
    case '<=': return target != null && val != null && target <= val;
    default: return false;
  }
}

function runQuery(docs, { where = [], orderBy: ob, limit }) {
  let out = docs.filter((d) => where.every((w) => matches(d, w)));
  if (ob) {
    const [field, dir = 'asc'] = ob;
    out = [...out].sort((a, b) => {
      const av = norm(a[field]);
      const bv = norm(b[field]);
      const cmp = av == null || bv == null ? (av == null ? -1 : 1) : av < bv ? -1 : av > bv ? 1 : 0;
      return dir === 'desc' ? -cmp : cmp;
    });
  }
  if (limit && Number.isFinite(+limit)) out = out.slice(0, +limit);
  return out;
}

// ---------------- doc transforms (updateDoc sentinels) ----------------
function applyTransforms(existing, patch) {
  const out = { ...existing };
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (v.__type === 'increment') out[k] = (Number(out[k]) || 0) + (Number(v.n) || 0);
      else if (v.__type === 'arrayUnion') out[k] = Array.from(new Set([...(Array.isArray(out[k]) ? out[k] : []), ...(v.items || [])]));
      else if (v.__type === 'arrayRemove') out[k] = (Array.isArray(out[k]) ? out[k] : []).filter((x) => !(v.items || []).some((i) => JSON.stringify(i) === JSON.stringify(x)));
      else if (v.__type === 'deleteField') delete out[k];
      else out[k] = v; // {__type:'date', iso} etc.
    } else {
      out[k] = v;
    }
  }
  return out;
}

// ---------------- records helpers ----------------
async function getRecord(collection, id) {
  const r = await db.execute({ sql: 'SELECT data FROM records WHERE collection = ? AND id = ?', args: [collection, id] });
  return r.rows.length ? JSON.parse(r.rows[0].data) : null;
}
async function putRecord(collection, id, data, { merge = false } = {}) {
  const existing = await getRecord(collection, id);
  const finalData = merge && existing ? { ...existing, ...data } : data;
  await db.execute({
    sql: `INSERT INTO records (collection, id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    args: [collection, id, JSON.stringify(finalData), nowIso(), nowIso()],
  });
  return finalData;
}
async function deleteRecord(collection, id) {
  await db.execute({ sql: 'DELETE FROM records WHERE collection = ? AND id = ?', args: [collection, id] });
}
async function listRecords(collection) {
  const r = await db.execute({ sql: 'SELECT id, data FROM records WHERE collection = ?', args: [collection] });
  return r.rows.map((row) => ({ id: row.id, ...JSON.parse(row.data) }));
}

// ---------------- session middleware ----------------
function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

async function attachUser(req, _res, next) {
  req.user = null;
  req.sessionId = null;
  const token = parseCookies(req)[COOKIE_NAME];
  if (token) {
    try {
      const r = await db.execute({
        sql: `SELECT s.id AS sid, s.expires_at, u.id, u.email, u.display_name, u.role, u.phone, u.status, u.created_at, u.last_login_at
              FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
        args: [token],
      });
      if (r.rows.length) {
        const row = r.rows[0];
        if (new Date(row.expires_at) > new Date() && row.status === 'active') {
          req.user = {
            id: row.id, uid: row.id, email: row.email, displayName: row.display_name, role: row.role,
            phone: row.phone, status: row.status, createdAt: row.created_at, lastLogin: row.last_login_at,
          };
          req.sessionId = row.sid;
          // sliding expiry refresh
          if (new Date(row.expires_at) < new Date(Date.now() + SESSION_TTL_MS - 60 * 60 * 1000)) {
            await db.execute({ sql: 'UPDATE sessions SET expires_at = ? WHERE id = ?', args: [new Date(Date.now() + SESSION_TTL_MS).toISOString(), token] }).catch(() => {});
          }
        }
      }
    } catch { /* fallthrough as anonymous */ }
  }
  next();
}

function publicUser(u) {
  return {
    uid: u.id,
    email: u.email,
    emailVerified: true,
    displayName: u.display_name || u.displayName || (u.email || '').split('@')[0],
    photoURL: null,
    role: u.role,
    status: u.status,
    phone: u.phone || '',
    metadata: { creationTime: u.created_at, lastSignInTime: u.last_login_at || u.lastLogin || null },
  };
}

async function logLoginEvent({ user, email, success, reason, req }) {
  await db.execute({
    sql: 'INSERT INTO login_events (id, user_id, email, role, success, reason, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    args: [
      uid(),
      user?.id ?? null,
      (email || user?.email || '').toLowerCase(),
      user?.role ?? null,
      success ? 1 : 0,
      reason || '',
      (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '',
      String(req.headers['user-agent'] || '').slice(0, 250),
      nowIso(),
    ],
  }).catch(() => {});
}

// simple in-memory login rate limit (per email+ip)
const loginAttempts = new Map();
function rateLimited(key) {
  const now = Date.now();
  const rec = loginAttempts.get(key);
  if (!rec || now - rec.first > 5 * 60 * 1000) {
    loginAttempts.set(key, { first: now, count: 1 });
    return false;
  }
  rec.count += 1;
  return rec.count > 12;
}

// ---------------- app ----------------
export function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '6mb' }));
  app.use(attachUser);

  // ---------------- CORS (frontend on Firebase Hosting, API on Render) ----------------
  const crossOrigin = ALLOWED_ORIGINS.length > 0;
  if (crossOrigin) {
    app.use((req, res, next) => {
      const origin = req.headers.origin || '';
      if (origin && ALLOWED_ORIGINS.includes(origin)) {
        // Echo the exact request origin — required when cookies are sent.
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Max-Age', '86400');
      }
      if (req.method === 'OPTIONS') return res.sendStatus(204);
      next();
    });
  }

  // ---------------- DB readiness ----------------
  // Data/auth routes wait for the schema init; if the database is
  // unreachable (e.g. missing Turso env vars on Render), answer 503
  // with a clear message instead of crashing the process.
  // /api/health is exempt so the Render health check keeps the
  // service live while the database connects in the background.
  app.use('/api', (req, res, next) => {
    if (req.path === '/health') return next();
    initDb()
      .then(() => next())
      .catch(() => res.status(503).json({
        code: 'db-unavailable',
        message: 'The data service is starting up. Please try again in a moment.',
      }));
  });

  const setSessionCookie = (res, token, maxAgeSec = SESSION_TTL_MS / 1000) => {
    // Cross-origin (Render API + Firebase Hosting frontend) needs
    // SameSite=None + Secure so the browser keeps sending the cookie.
    const attrs = crossOrigin ? '; SameSite=None; Secure' : '; SameSite=Lax';
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=${token}; Path=/; HttpOnly${attrs}; Max-Age=${maxAgeSec}`);
  };
  const clearSessionCookie = (res) => {
    const attrs = crossOrigin ? '; SameSite=None; Secure' : '; SameSite=Lax';
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly${attrs}; Max-Age=0`);
  };

  // ======================= health =======================
  app.get('/api/health', async (_req, res) => {
    try {
      const users = await db.execute('SELECT COUNT(*) AS n FROM users');
      const records = await db.execute('SELECT COUNT(*) AS n FROM records');
      res.json({ ok: true, db: true, users: users.rows[0].n, records: records.rows[0].n, time: nowIso() });
    } catch {
      // The API process itself is up — report 200 so the host's health
      // check keeps the service live; data routes answer 503 until the
      // background retry loop (server.mjs) connects to the database.
      res.status(200).json({
        ok: true,
        db: false,
        time: nowIso(),
        hint: 'API is up but the database is unreachable — set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (Render dashboard → Environment).',
      });
    }
  });

  // ======================= auth =======================
  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body || {};
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized || !password) return res.status(400).json({ code: 'invalid-credentials', message: 'Enter your e-mail address and password.' });
    if (rateLimited(`${normalized}|${req.ip}`)) return res.status(429).json({ code: 'too-many-requests', message: 'Too many attempts. Please wait a few minutes and try again.' });

    const r = await db.execute({ sql: 'SELECT * FROM users WHERE lower(email) = ?', args: [normalized] });
    const user = r.rows[0];
    const fail = async (reason) => {
      await logLoginEvent({ user: null, email: normalized, success: false, reason, req });
      res.status(401).json({ code: 'invalid-credential', message: 'Invalid e-mail or password.' });
    };

    if (!user) return fail('unknown-email');
    if (user.status !== 'active') {
      await logLoginEvent({ user, email: normalized, success: false, reason: 'disabled', req });
      return res.status(403).json({ code: 'user-disabled', message: 'This account has been disabled. Contact the academy office.' });
    }
    if (!verifyPassword(String(password), user.password_hash)) return fail('wrong-password');

    const token = crypto.randomBytes(32).toString('hex');
    await db.execute({
      sql: 'INSERT INTO sessions (id, user_id, ip, user_agent, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: [token, user.id, (req.headers['x-forwarded-for'] || '').split(',')[0].trim(), String(req.headers['user-agent'] || '').slice(0, 250), nowIso(), new Date(Date.now() + SESSION_TTL_MS).toISOString()],
    });
    await db.execute({ sql: 'UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', args: [nowIso(), nowIso(), user.id] });
    await logLoginEvent({ user, email: normalized, success: true, reason: 'login', req });

    setSessionCookie(res, token);
    res.json({ user: publicUser({ ...user, last_login_at: nowIso() }) });
  });

  app.post('/api/auth/signup', async (req, res) => {
    const { email, password, displayName, role } = req.body || {};
    const normalized = String(email || '').trim().toLowerCase();
    if (!isEmail(normalized)) return res.status(400).json({ code: 'invalid-email', message: 'Please enter a valid e-mail address.' });
    if (String(password || '').length < 6) return res.status(400).json({ code: 'weak-password', message: 'Password should be at least 6 characters.' });
    if (!['student', 'parent'].includes(role)) return res.status(400).json({ code: 'invalid-role', message: 'Choose student or parent.' });

    const existing = await db.execute({ sql: 'SELECT id FROM users WHERE lower(email) = ?', args: [normalized] });
    if (existing.rows.length) return res.status(409).json({ code: 'email-already-in-use', message: 'This e-mail address is already registered. Try logging in instead.' });

    const id = uid();
    const name = String(displayName || '').trim().slice(0, 100) || normalized.split('@')[0];
    await db.execute({
      sql: 'INSERT INTO users (id, email, password_hash, display_name, role, phone, status, created_at, updated_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      args: [id, normalized, hashPassword(String(password)), name, role, '', 'active', nowIso(), nowIso(), nowIso()],
    });
    const token = crypto.randomBytes(32).toString('hex');
    await db.execute({
      sql: 'INSERT INTO sessions (id, user_id, ip, user_agent, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: [token, id, (req.headers['x-forwarded-for'] || '').split(',')[0].trim(), String(req.headers['user-agent'] || '').slice(0, 250), nowIso(), new Date(Date.now() + SESSION_TTL_MS).toISOString()],
    });
    await logLoginEvent({ user: { id, email: normalized, role }, email: normalized, success: true, reason: 'signup', req });
    setSessionCookie(res, token);
    const r = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] });
    res.json({ user: publicUser(r.rows[0]) });
  });

  app.post('/api/auth/logout', async (req, res) => {
    if (req.sessionId) {
      await db.execute({ sql: 'DELETE FROM sessions WHERE id = ?', args: [req.sessionId] }).catch(() => {});
      await logLoginEvent({ user: req.user, email: req.user?.email, success: true, reason: 'logout', req }).catch(() => {});
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    if (!req.user) return res.status(401).json({ code: 'unauthenticated', message: 'Not signed in.' });
    res.json({ user: publicUser(req.user) });
  });

  app.post('/api/auth/change-password', async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (!req.user) return res.status(401).json({ code: 'unauthenticated', message: 'Not signed in.' });
    if (String(newPassword || '').length < 6) return res.status(400).json({ code: 'weak-password', message: 'New password should be at least 6 characters.' });
    const r = await db.execute({ sql: 'SELECT password_hash FROM users WHERE id = ?', args: [req.user.id] });
    if (!r.rows.length || !verifyPassword(String(currentPassword || ''), r.rows[0].password_hash)) {
      return res.status(401).json({ code: 'invalid-credential', message: 'Current password is incorrect.' });
    }
    await db.execute({ sql: 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', args: [hashPassword(String(newPassword)), nowIso(), req.user.id] });
    // revoke all other sessions (stay signed in on this one)
    await db.execute({ sql: 'DELETE FROM sessions WHERE user_id = ? AND id != ?', args: [req.user.id, req.sessionId] }).catch(() => {});
    await logLoginEvent({ user: req.user, email: req.user.email, success: true, reason: 'password_changed', req });
    res.json({ ok: true });
  });

  // ================ users management (panel logins) ================
  app.get('/api/auth/users', async (req, res) => {
    if (!req.user) return res.status(401).json({ code: 'unauthenticated', message: 'Not signed in.' });
    if (!isStaff(req.user)) return res.status(403).json({ code: 'permission-denied', message: 'Staff access required.' });
    const r = await db.execute('SELECT id, email, display_name, role, phone, status, created_at, last_login_at FROM users ORDER BY role ASC, display_name ASC');
    res.json({
      users: r.rows.map((row) => ({
        id: row.id,
        uid: row.id,
        email: row.email,
        displayName: row.display_name,
        role: row.role,
        phone: row.phone,
        status: row.status,
        createdAt: dateSentinel(row.created_at),
        lastLogin: row.last_login_at ? dateSentinel(row.last_login_at) : null,
      })),
    });
  });

  app.post('/api/auth/users', async (req, res) => {
    if (!isSuperAdmin(req.user)) return res.status(403).json({ code: 'permission-denied', message: 'Super admin access required.' });
    const { email, password, displayName, role, phone } = req.body || {};
    const normalized = String(email || '').trim().toLowerCase();
    if (!isEmail(normalized)) return res.status(400).json({ code: 'invalid-email', message: 'Please enter a valid e-mail address.' });
    if (String(password || '').length < 6) return res.status(400).json({ code: 'weak-password', message: 'Password should be at least 6 characters.' });
    if (!RANK[role]) return res.status(400).json({ code: 'invalid-role', message: 'Unknown role.' });
    const existing = await db.execute({ sql: 'SELECT id FROM users WHERE lower(email) = ?', args: [normalized] });
    if (existing.rows.length) return res.status(409).json({ code: 'email-already-in-use', message: 'This e-mail address is already registered.' });
    const id = uid();
    await db.execute({
      sql: 'INSERT INTO users (id, email, password_hash, display_name, role, phone, status, created_at, updated_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      args: [id, normalized, hashPassword(String(password)), String(displayName || '').trim().slice(0, 100) || normalized.split('@')[0], role, String(phone || '').slice(0, 40), 'active', nowIso(), nowIso(), null],
    });
    res.json({ ok: true, id });
  });

  app.patch('/api/auth/users/:id', async (req, res) => {
    if (!isSuperAdmin(req.user)) return res.status(403).json({ code: 'permission-denied', message: 'Super admin access required.' });
    const { id } = req.params;
    const r = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [id] });
    const target = r.rows[0];
    if (!target) return res.status(404).json({ code: 'not-found', message: 'User not found.' });
    const { role, displayName, phone, status, password } = req.body || {};

    if (role !== undefined) {
      if (!RANK[role]) return res.status(400).json({ code: 'invalid-role', message: 'Unknown role.' });
      if (id === req.user.id && role !== target.role) return res.status(400).json({ code: 'self-role', message: 'You cannot change your own role.' });
      if (target.role === 'super_admin' && role !== 'super_admin') {
        const supers = await db.execute("SELECT COUNT(*) AS n FROM users WHERE role = 'super_admin'");
        if (supers.rows[0].n <= 1) return res.status(400).json({ code: 'last-super-admin', message: 'Cannot demote the last super admin.' });
      }
    }
    if (status !== undefined && !['active', 'disabled'].includes(status)) return res.status(400).json({ code: 'invalid-status', message: 'Unknown status.' });

    const nextRole = role ?? target.role;
    const nextStatus = status ?? target.status;
    await db.execute({
      sql: 'UPDATE users SET role = ?, status = ?, display_name = COALESCE(?, display_name), phone = COALESCE(?, phone), password_hash = COALESCE(?, password_hash), updated_at = ? WHERE id = ?',
      args: [nextRole, nextStatus, displayName ?? null, phone ?? null, password !== undefined ? hashPassword(String(password)) : null, nowIso(), id],
    });
    if (status === 'disabled' || password !== undefined) {
      // revoke sessions when disabling an account or resetting its password
      await db.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [id] }).catch(() => {});
    }
    res.json({ ok: true });
  });

  app.delete('/api/auth/users/:id', async (req, res) => {
    if (!isSuperAdmin(req.user)) return res.status(403).json({ code: 'permission-denied', message: 'Super admin access required.' });
    const { id } = req.params;
    if (id === req.user.id) return res.status(400).json({ code: 'self-delete', message: 'You cannot delete your own account.' });
    const r = await db.execute({ sql: 'SELECT role FROM users WHERE id = ?', args: [id] });
    const target = r.rows[0];
    if (!target) return res.status(404).json({ code: 'not-found', message: 'User not found.' });
    if (target.role === 'super_admin') {
      const supers = await db.execute("SELECT COUNT(*) AS n FROM users WHERE role = 'super_admin'");
      if (supers.rows[0].n <= 1) return res.status(400).json({ code: 'last-super-admin', message: 'Cannot delete the last super admin.' });
    }
    await db.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [id] });
    await db.execute({ sql: 'DELETE FROM sessions WHERE user_id = ?', args: [id] }).catch(() => {});
    res.json({ ok: true });
  });

  app.get('/api/auth/login-events', async (req, res) => {
    if (!isAdmin(req.user)) return res.status(403).json({ code: 'permission-denied', message: 'Admin access required.' });
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const r = await db.execute({ sql: 'SELECT * FROM login_events ORDER BY created_at DESC LIMIT ?', args: [limit] });
    res.json({
      events: r.rows.map((row) => ({
        id: row.id,
        email: row.email,
        role: row.role,
        success: !!row.success,
        reason: row.reason,
        ip: row.ip,
        userAgent: row.user_agent,
        createdAt: dateSentinel(row.created_at),
      })),
    });
  });

  // ======================= data API =======================
  const rootOf = (collectionPath) => collectionPath.split('/')[0];

  const usersAsDocs = async () => {
    const r = await db.execute('SELECT * FROM users');
    return r.rows.map((row) => ({
      id: row.id,
      uid: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      phone: row.phone,
      status: row.status,
      createdAt: dateSentinel(row.created_at),
      lastLogin: row.last_login_at ? dateSentinel(row.last_login_at) : null,
    }));
  };

  const loadDocs = async (collection) => {
    if (collection === 'users') return usersAsDocs();
    return listRecords(collection);
  };

  const parseQuery = (req) => {
    let where = [];
    let orderBy = null;
    let limit = null;
    if (req.query.where) { try { where = JSON.parse(req.query.where); } catch { /* ignore */ } }
    if (req.query.orderBy) { try { orderBy = JSON.parse(req.query.orderBy); } catch { /* ignore */ } }
    if (req.query.limit) limit = parseInt(req.query.limit, 10);
    return { where, orderBy, limit };
  };

  // list / query a collection
  app.get('/api/data/:collection', async (req, res) => {
    const { collection } = req.params;
    if (collection.includes('..')) return res.status(400).json({ error: 'Bad request' });
    const root = rootOf(collection);
    if (!canReadCollection(root, req.user)) return res.status(403).json({ code: 'permission-denied', message: 'You do not have access to this data.' });

    let docs = await loadDocs(collection);
    if (root === 'students' && req.user && !isStaff(req.user) && req.user.role !== 'teacher' && req.user.role === 'parent') {
      docs = docs.filter((d) => d.parentId === req.user.id || d.parentEmail === req.user.email);
    } else {
      const filter = docFilter(root, req.user);
      if (filter) docs = docs.filter(filter);
    }
    const result = runQuery(docs, parseQuery(req));
    res.json({ docs: result.map((d) => ({ id: d.id, data: d })), size: result.length });
  });

  // get one doc
  app.get('/api/data/:collection/:id', async (req, res) => {
    const { collection, id } = req.params;
    const root = rootOf(collection);
    if (!canReadCollection(root, req.user)) return res.status(403).json({ code: 'permission-denied', message: 'You do not have access to this data.' });
    let data;
    if (collection === 'users') {
      const docs = await usersAsDocs();
      data = docs.find((d) => d.id === id);
    } else {
      data = await getRecord(collection, id);
    }
    if (!data) return res.status(404).json({ code: 'not-found', message: 'Document not found.' });
    let filter = docFilter(root, req.user);
    if (root === 'students' && req.user?.role === 'parent' && !isStaff(req.user)) {
      filter = (d) => d.parentId === req.user.id || d.parentEmail === req.user.email;
    }
    if (filter && !filter(data)) return res.status(403).json({ code: 'permission-denied', message: 'You do not have access to this document.' });
    res.json({ id, data });
  });

  // writeBatch / runTransaction — atomic batch apply
  // NOTE: registered BEFORE the generic /api/data/:collection routes so
  // POST /api/data/batch is not swallowed by the ":collection" parameter.
  app.post('/api/data/batch', async (req, res) => {
    const ops = (req.body || {}).ops;
    if (!Array.isArray(ops) || ops.length === 0 || ops.length > 500) return res.status(400).json({ code: 'invalid-argument', message: 'ops must be an array of 1-500 operations' });
    const existings = [];
    for (const op of ops) {
      const { type, collection, id, data } = op || {};
      if (!type || !collection || !id || (type !== 'delete' && (data == null || typeof data !== 'object'))) {
        return res.status(400).json({ code: 'invalid-argument', message: 'Each op needs { type, collection, id, data? }' });
      }
      const root = rootOf(collection);
      const existing = type !== 'set' ? await getRecord(collection, id) : null;
      existings.push(existing);
      if (!canWrite(type === 'set' ? (existing ? 'update' : 'create') : type, root, req.user, existing, data)) {
        return res.status(403).json({ code: 'permission-denied', message: `Permission denied writing ${collection}/${id}.` });
      }
      if (op.merge === undefined) op.merge = type === 'set';
    }
    const now = nowIso();
    const stmts = [];
    for (let i = 0; i < ops.length; i++) {
      const { type, collection, id, data, merge: m } = ops[i];
      if (type === 'delete') {
        stmts.push({ sql: 'DELETE FROM records WHERE collection = ? AND id = ?', args: [collection, id] });
      } else {
        const existing = existings[i];
        let finalData = type === 'update' ? applyTransforms(existing || {}, data) : m && existing ? { ...existing, ...data } : data;
        if (rootOf(collection) === 'audit_log') {
          finalData = { ...finalData, actorId: req.user.id, actorEmail: req.user.email, actorName: req.user.displayName || req.user.email.split('@')[0], at: dateSentinel() };
        }
        stmts.push({
          sql: `INSERT INTO records (collection, id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
          args: [collection, id, JSON.stringify(finalData), now, now],
        });
      }
    }
    await db.batch(stmts, 'write');
    res.json({ ok: true, applied: ops.length });
  });


  // create (addDoc / setDoc new)
  app.post('/api/data/:collection', async (req, res) => {
    const { collection } = req.params;
    const root = rootOf(collection);
    let data = (req.body || {}).data;
    if (data == null || typeof data !== 'object' || Array.isArray(data)) return res.status(400).json({ code: 'invalid-argument', message: 'Body must be { data: {...} }' });

    let id = (req.body || {}).id || uid();
    if (typeof id !== 'string' || id.length > 200 || id.includes('/')) id = uid();

    let allowed;
    if (!req.user) {
      const v = validatePublicCreate(root, data);
      if (!v.ok) return res.status(400).json({ code: 'invalid-argument', message: v.error });
      data = { ...data, ...v.force };
      allowed = true;
    } else {
      allowed = canWrite('create', root, req.user, null, data);
    }
    if (!allowed) return res.status(403).json({ code: 'permission-denied', message: 'You do not have permission to create this document.' });

    if (root === 'audit_log') {
      // audit entries always attribute the signed-in session user
      data = { ...data, actorId: req.user.id, actorEmail: req.user.email, actorName: req.user.displayName || req.user.email.split('@')[0], at: dateSentinel() };
    }
    await putRecord(collection, id, data);
    res.status(201).json({ id });
  });

  // setDoc (replace or merge)
  app.put('/api/data/:collection/:id', async (req, res) => {
    const { collection, id } = req.params;
    const root = rootOf(collection);
    const data = (req.body || {}).data;
    const merge = !!(req.body || {}).merge;
    if (data == null || typeof data !== 'object' || Array.isArray(data)) return res.status(400).json({ code: 'invalid-argument', message: 'Body must be { data: {...}, merge?: bool }' });
    const existing = await getRecord(collection, id);
    const op = existing ? 'update' : 'create';
    if (!canWrite(op, root, req.user, existing, data)) {
      return res.status(403).json({ code: 'permission-denied', message: 'You do not have permission to write this document.' });
    }
    await putRecord(collection, id, data, { merge });
    res.json({ ok: true, id });
  });

  // updateDoc (with increment/arrayUnion transforms)
  app.patch('/api/data/:collection/:id', async (req, res) => {
    const { collection, id } = req.params;
    const root = rootOf(collection);
    const patch = (req.body || {}).data;
    if (patch == null || typeof patch !== 'object' || Array.isArray(patch)) return res.status(400).json({ code: 'invalid-argument', message: 'Body must be { data: {...} }' });
    const existing = await getRecord(collection, id);
    if (!canWrite('update', root, req.user, existing, patch)) {
      return res.status(403).json({ code: 'permission-denied', message: 'You do not have permission to update this document.' });
    }
    const next = applyTransforms(existing || {}, patch);
    await putRecord(collection, id, next, { merge: true });
    res.json({ ok: true, id });
  });

  app.delete('/api/data/:collection/:id', async (req, res) => {
    const { collection, id } = req.params;
    const root = rootOf(collection);
    const existing = await getRecord(collection, id);
    if (!canWrite('delete', root, req.user, existing, null)) {
      return res.status(403).json({ code: 'permission-denied', message: 'You do not have permission to delete this document.' });
    }
    await deleteRecord(collection, id);
    res.json({ ok: true });
  });


  app.use('/api', (_req, res) => res.status(404).json({ code: 'not-found', message: 'Unknown API route.' }));

  return app;
}

// ---------------- standalone init ----------------
let initPromise = null;
export async function initDb({ seed = true } = {}) {
  if (!initPromise) {
    initPromise = (async () => {
      await ensureSchema(db);
      if (seed) await seedIfEmpty(db);
    })();
  }
  return initPromise;
}

/** Let the standalone server retry a failed init (see server.mjs). */
export function resetDbInit() {
  initPromise = null;
}

export { db };

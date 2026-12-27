#!/usr/bin/env node
// ============================================================
// SLASA Academy — standalone API server (Render + any Node host)
//
//   node server.mjs            → http://0.0.0.0:4001
//   node server.mjs (Render)   → uses $PORT automatically
//
// Env (.env — see .env.example; on Render set them in the
// dashboard or render.yaml):
//   TURSO_DATABASE_URL  libsql://slasa-slasa.aws-eu-west-1.turso.io
//   TURSO_AUTH_TOKEN    <token>
//   SESSION_SECRET      <random string>
//   ALLOWED_ORIGIN      https://slasa-uk.web.app (CORS, comma-sep)
//   PORT                set by Render — do not hardcode
//   API_PORT            local override (default 4001)
// ============================================================
import { readFileSync, existsSync } from 'node:fs';

// tiny .env loader (no dependency)
if (existsSync(new URL('./.env', import.meta.url))) {
  for (const line of readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
}

const { createApp, initDb, resetDbInit } = await import('./functions/api.mjs');

// Render injects PORT (required); local dev can use API_PORT.
// A Render service also only binds successfully on 0.0.0.0.
const PORT = parseInt(process.env.PORT || process.env.API_PORT || '4001', 10);
const HOST = process.env.API_HOST || '0.0.0.0';

// ============================================================
// Boot order (deploy-hardened):
//   1. Bind the port FIRST — the host (Render) detects the open
//      port and marks the deploy live.
//   2. Initialize the database in the BACKGROUND. If the DB is
//      unreachable (e.g. TURSO_DATABASE_URL / TURSO_AUTH_TOKEN
//      not set yet on Render), the process stays up: /api/health
//      answers 200 with db:false, data routes answer 503, and we
//      retry the connection every 30 s.
// ============================================================
if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) {
  console.warn('[server] TURSO_DATABASE_URL / TURSO_AUTH_TOKEN not set — starting WITHOUT the database.');
  console.warn('[server] On Render: dashboard → slasa-api → Environment → add both Turso values, then redeploy.');
}

const server = createApp().listen(PORT, HOST, () => {
  console.log(`[server] SLASA API listening on http://${HOST}:${PORT} (Turso: ${process.env.TURSO_DATABASE_URL || 'NOT SET'}, CORS: ${process.env.ALLOWED_ORIGIN || 'same-origin'})`);
});

// Graceful shutdown when the host recycles the process (Render redeploys).
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});

// Background database init with retry — never crash the process.
(async function dbInitLoop() {
  for (;;) {
    try {
      await initDb({ seed: true });
      console.log('[server] Database ready — schema ensured, seeded if empty.');
      return;
    } catch (err) {
      console.error(`[server] Database init failed: ${err?.message || err}`);
      console.error('[server] Retrying in 30 s — API stays up, data routes answer 503 meanwhile.');
      resetDbInit();
      await new Promise((resolve) => setTimeout(resolve, 30_000));
    }
  }
})();

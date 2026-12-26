#!/usr/bin/env node
// ============================================================
// SLASA Academy — standalone API server (development +
// any Node host). The same app also runs as a Firebase Cloud
// Function (functions/index.mjs) for production.
//
//   node server.mjs            → http://0.0.0.0:4001
//   API_PORT=8080 node server.mjs
//
// Env (.env — see .env.example):
//   TURSO_DATABASE_URL  libsql://slasa-slasa.aws-eu-west-1.turso.io
//   TURSO_AUTH_TOKEN    <token>
//   SESSION_SECRET      <random string>
//   API_PORT            4001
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

const { createApp, initDb } = await import('./functions/api.mjs');

const PORT = parseInt(process.env.API_PORT || '4001', 10);
const HOST = process.env.API_HOST || '0.0.0.0';

await initDb({ seed: true });

createApp().listen(PORT, HOST, () => {
  console.log(`[server] SLASA API ready on http://${HOST}:${PORT} (Turso: ${process.env.TURSO_DATABASE_URL || 'NOT SET'})`);
});

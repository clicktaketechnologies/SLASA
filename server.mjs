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

const { createApp, initDb } = await import('./functions/api.mjs');

// Render injects PORT (required); local dev can use API_PORT.
// A Render service also only binds successfully on 0.0.0.0.
const PORT = parseInt(process.env.PORT || process.env.API_PORT || '4001', 10);
const HOST = process.env.API_HOST || '0.0.0.0';

await initDb({ seed: true });

createApp().listen(PORT, HOST, () => {
  console.log(`[server] SLASA API ready on http://${HOST}:${PORT} (Turso: ${process.env.TURSO_DATABASE_URL || 'NOT SET'}, CORS: ${process.env.ALLOWED_ORIGIN || 'same-origin'})`);
});

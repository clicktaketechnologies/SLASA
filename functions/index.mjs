// ============================================================
// OPTIONAL — Firebase Cloud Function wrapper.
// Production backend runs on Render instead (root server.mjs +
// render.yaml). Keep this file only if you ever want to host the
// API as a Cloud Function again: it would require the Blaze plan,
// functions/.env with Turso creds, and an /api rewrite in
// firebase.json (currently removed — the frontend calls the
// Render API directly; see src/lib/api.ts).
// ============================================================
import { onRequest } from 'firebase-functions/v2/https';
import { createApp, initDb } from './api.mjs';

// warm-up: create tables + seed on first cold start
const boot = initDb({ seed: true }).catch((e) => {
  console.error('[function] init failed:', e.message);
});

export const api = onRequest(
  { region: 'europe-west2', memory: '512MiB', timeoutSeconds: 60, cors: true },
  async (req, res) => {
    await boot;
    createApp()(req, res);
  }
);

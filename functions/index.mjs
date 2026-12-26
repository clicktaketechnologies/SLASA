// ============================================================
// Firebase Cloud Function wrapper — exposes the Turso-backed
// Express app as an HTTPS function. firebase.json rewrites
// /api/** here, so the site calls it same-origin.
//
// Deploy:  firebase deploy --only functions
// Requires the Blaze plan.
// Env (functions/.env or `firebase functions:secrets:set`):
//   TURSO_DATABASE_URL, TURSO_AUTH_TOKEN, SESSION_SECRET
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

#!/usr/bin/env node
/**
 * SLASA Academy — build guard.
 *
 * Runs the frontend (Vite) build everywhere EXCEPT on Render.
 *
 * Why: on Render this repo is deployed as an API-only Node service
 * (`node server.mjs`) — the frontend is hosted on Firebase Hosting.
 * Building the frontend on Render is unnecessary, and `vite build`
 * needs well over 512 MB of Node heap, which crashed free Render
 * instances with "Ineffective mark-compacts near heap limit".
 *
 * Render always sets RENDER=true during builds and deploys:
 * https://render.com/docs/environment-variables
 *
 * Behaviour:
 *   - RENDER / RENDER_SERVICE_ID / RENDER_EXTERNAL_URL set → skip
 *     the frontend build (API-only deployment).
 *   - otherwise (local, GitHub Actions, Firebase) → run `vite build`.
 */
import { spawnSync } from 'node:child_process';

const onRender = ['RENDER', 'RENDER_SERVICE_ID', 'RENDER_EXTERNAL_URL', 'RENDER_SERVICE_NAME']
  .some((key) => !!process.env[key]);

if (onRender) {
  console.log('build: Render detected — skipping frontend build (API-only deployment).');
  console.log('build: frontend lives on Firebase Hosting; this service only runs server.mjs.');
  process.exit(0);
}

const result = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
  stdio: 'inherit',
});

process.exit(result.status ?? 1);

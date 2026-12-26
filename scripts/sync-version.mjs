/**
 * SLASA Academy — keeps public/version.json in sync with the
 * compiled app version (src/versioning/version.ts).
 *
 * Runs automatically before every build (`npm run build` →
 * `prebuild`) so the static manifest the clients check on boot
 * can never drift from the deployed bundle.
 *
 * Manual:  node scripts/sync-version.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync('./src/versioning/version.ts', 'utf-8');

const version = src.match(/export const APP_VERSION = '([^']+)'/)?.[1];
const schema = Number(src.match(/export const SCHEMA_VERSION = (\d+)/)?.[1]);
const buildTag = src.match(/export const GIT_BUILD_TAG = '([^']+)'/)?.[1];

if (!version || !schema || !buildTag) {
  console.error('sync-version: could not parse APP_VERSION / SCHEMA_VERSION / GIT_BUILD_TAG from src/versioning/version.ts');
  process.exit(1);
}

const manifest = {
  appVersion: version,
  schemaVersion: schema,
  buildTag,
  deployedAt: new Date().toISOString(),
};

writeFileSync('./public/version.json', JSON.stringify(manifest, null, 2) + '\n');
console.log(`sync-version: public/version.json -> ${version} (schema ${schema}, ${buildTag})`);

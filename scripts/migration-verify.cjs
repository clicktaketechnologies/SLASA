// ============================================================
// MigrationManager verification: simulates an outdated database
// (schema_version 2 behind a v2.1 build), then signs in as a
// super admin — the boot AutoMigrationRunner must:
//   1. capture a pre-migration snapshot,
//   2. run migrateV2ToV3 atomically,
//   3. bump app_state.schema_version to 3,
//   4. append a 'boot'-source entry to system_migrations.
// Uses the emulator REST owner API to stage/inspect state.
//   node scripts/migration-verify.cjs
// ============================================================
const { chromium } = require('playwright');

const CFG = JSON.parse(require('fs').readFileSync('./firebase-applet-config.json', 'utf-8'));
const DB = CFG.firestoreDatabaseId || '(default)';
const PROJECT = CFG.projectId;
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/${DB}/documents`;

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  [' + detail + ']' : ''}`);
};

async function getAppState() {
  const res = await fetch(`${FS}/system_config/app_state`, {
    headers: { Authorization: 'Bearer owner' },
  });
  if (!res.ok) return null;
  const d = await res.json();
  const f = d.fields ?? {};
  return {
    app_version: f.app_version?.stringValue,
    schema_version: Number(f.schema_version?.integerValue ?? 0),
    migration_status: f.migration_status?.stringValue,
  };
}

async function listMigrations() {
  const res = await fetch(`${FS}/system_migrations`, {
    headers: { Authorization: 'Bearer owner' },
  });
  if (!res.ok) return [];
  const d = await res.json();
  return (d.documents ?? []).map((doc) => ({
    id: doc.name.split('/').pop(),
    migration_id: doc.fields.migration_id?.stringValue,
    status: doc.fields.status?.stringValue,
    notes: doc.fields.notes?.stringValue ?? '',
    docs_touched: Number(doc.fields.docs_touched?.integerValue ?? 0),
  }));
}

(async () => {
  const before = await getAppState();
  check('migration: starting registry state readable', before != null && before.schema_version === 3, JSON.stringify(before));

  // ---- stage: roll the stored schema back to 2 (simulates a v2.0 database) ----
  const patchRes = await fetch(`${FS}/system_config/app_state?updateMask=schema_version&updateMask=migration_status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({
      fields: {
        schema_version: { integerValue: '2' },
        migration_status: { stringValue: 'idle' },
      },
    }),
  });
  check('migration: schema_version staged back to 2', patchRes.ok);
  const staged = await getAppState();
  check('migration: registry now reports schema 2 (1 pending migration)', staged.schema_version === 2);

  // ---- boot as super admin: AutoMigrationRunner fires ----
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://localhost:3000/login', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  await page.fill('#login-email', 'admin@example.com');
  await page.fill('#login-password', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin', { timeout: 20000 });
  // give the boot runner + transaction time to settle
  await page.waitForTimeout(9000);

  const after = await getAppState();
  check('migration: boot auto-migration bumped schema to 3', after.schema_version === 3, JSON.stringify(after));
  check('migration: migration_status back to idle', after.migration_status === 'idle');

  const logs = await listMigrations();
  const bootEntries = logs.filter((l) => l.migration_id === 'migrateV2ToV3' && l.notes.includes('source: boot'));
  check('migration: system_migrations logged the boot run', bootEntries.length >= 1, `${logs.length} entries`);
  check('migration: logged as completed', bootEntries.every((l) => l.status === 'completed'));

  // pre-migration snapshot was captured automatically
  const snapsRes = await fetch(`${FS}/system_snapshots?pageSize=50`, {
    headers: { Authorization: 'Bearer owner' },
  });
  const snaps = (await snapsRes.json()).documents ?? [];
  const preMigration = snaps.filter(
    (s) => s.fields.trigger?.stringValue === 'pre_migration' && s.fields.version?.stringValue
  );
  check('migration: pre-migration snapshot captured automatically', preMigration.length >= 1);

  // Versions page reflects the fixed state
  await page.goto('http://localhost:3000/admin/versions', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const body = await page.textContent('body');
  check('migration: versions page shows schema up to date again', body?.includes('3 / 3'));

  await browser.close();

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed\n`);
  process.exit(passed === results.length ? 0 : 1);
})();

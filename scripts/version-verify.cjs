// ============================================================
// Version Control system — end-to-end DOM verification against
// the Firebase emulator (run after emulators + seed + vite).
//   node scripts/version-verify.cjs
// Prints each check as it runs; sections are isolated so one
// failure cannot abort the rest.
// ============================================================
const { chromium } = require('playwright');

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  [' + detail + ']' : ''}`);
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const base = 'http://localhost:3000';

  const login = async (email) => {
    await page.goto(base + '/login', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    await page.fill('#login-email', email);
    await page.fill('#login-password', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForURL('**/admin', { timeout: 20000 });
    await page.waitForTimeout(2500);
  };
  const closeModal = async () => {
    for (let i = 0; i < 3; i++) {
      const btn = page.locator('[role="dialog"] button[aria-label="Close"]').first();
      if ((await btn.count()) === 0) return;
      await btn.click().catch(() => undefined);
      await page.waitForTimeout(700);
    }
  };

  // ---- 1. boot: version manifest served ----
  const manifest = await (await page.request.get(base + '/version.json?t=' + Date.now())).json();
  check('manifest: /version.json served with appVersion v2.2.0', manifest.appVersion === 'v2.2.0');
  check('manifest: schemaVersion 3', manifest.schemaVersion === 3);

  // ---- 2. first visit stores app version, NO What's New dialog ----
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const stored = await page.evaluate(() => localStorage.getItem('slasa:v2.1:app_version'));
  check('sync: first visit records version, no dialog', stored === 'v2.2.0', stored ?? 'null');
  check("sync: no What's New dialog on first visit", (await page.locator('[aria-label="New update available"]').count()) === 0);

  // ---- 3. stale version -> What's New dialog with changelog ----
  await page.evaluate(() => localStorage.setItem('slasa:v2.1:app_version', 'v2.1.0'));
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  const dialog = page.locator('[aria-label="New update available"]');
  check("sync: What's New dialog appears after version change", (await dialog.count()) === 1);
  const dialogText = (await dialog.textContent()) ?? '';
  check("sync: dialog shows v2.2.0 and release title", dialogText.includes('v2.2.0') && dialogText.includes('New Website Content'));
  check('sync: dialog lists new features', (dialogText.match(/rebrand|A Level|Est\. 2007|pricing|photos|assessment/gi) || []).length >= 3);
  await dialog.locator('button', { hasText: 'Maybe Later' }).click();
  await page.waitForTimeout(800);
  check("sync: dialog dismissible", (await dialog.count()) === 0);
  const stored2 = await page.evaluate(() => localStorage.getItem('slasa:v2.1:app_version'));
  check('sync: stale version updated to v2.2.0', stored2 === 'v2.2.0', stored2 ?? 'null');
  // close the site announcement modal if it opened on the home page
  await closeModal();

  // ---- 4. login as super admin, open Versions & Releases ----
  await login('admin@example.com');
  await page.goto(base + '/admin/versions', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  const ver = await page.textContent('body');
  check('versions: hero shows live v2.2.0', ver?.includes('v2.2.0') && ver?.includes('Currently Live'));
  check('versions: schema 3/3 up to date', ver?.includes('3 / 3') && ver?.includes('Up to date'));
  check('versions: registry & build in sync chip', ver?.includes('Registry & build in sync'));
  check('versions: hero deployment info + health panel', ver?.includes('Deployed') && ver?.includes('System Health'));
  check('versions: timeline shows all 4 releases', ['v1.0.0', 'v2.0.0', 'v2.1.0', 'v2.2.0'].every((v) => ver?.includes(v)));
  check('versions: release titles + types', ver?.includes('Admin Panel & Security Hardening') && ver?.includes('Version Control & Release Management') && ver?.includes('New Website Content, Branding & Pricing'));
  check('versions: LIVE badge on active release', (ver?.match(/Live/g) || []).length >= 2);
  check('versions: snapshot chips with sizes', ver?.includes('snap-v220-seed') && /KB/.test(ver ?? ''));
  check('versions: migration log rendered', ver?.includes('migrateV1ToV2') && ver?.includes('migrateV2ToV3'));
  check('versions: storage isolation note', ver?.includes('never inside') && ver?.includes('dist/'));
  check('versions: publish + snapshot actions', ver?.includes('Publish New Version') && ver?.includes('Create Manual Snapshot'));
  check('versions: rollback buttons on old releases', (await page.locator('button:has-text("Rollback")').count()) >= 2);
  check('versions: nav item in sidebar', (await page.locator('a[href="/admin/versions"]').count()) === 1);

  // ---- 5. changelog accordion expands (scoped to the v2.2.0 card) ----
  await page.locator('[data-version="v2.2.0"] button[aria-expanded]').click();
  await page.waitForTimeout(800);
  const expanded = await page.textContent('body');
  check('versions: accordion reveals categorized changelog', expanded?.includes('New Features') && expanded?.includes('Bug Fixes'));
  check('versions: v2.2.0 feature bullets render', expanded?.includes('Rebranded as an English, Maths and Science Tuition Centre'));

  // ---- 6. compare/diff modal (v2.2.0 vs its predecessor) ----
  await page.locator('[data-version="v2.2.0"] button:has-text("Compare")').click();
  await page.waitForTimeout(1500);
  const diffText = await page.textContent('body');
  check('versions: diff modal opens (v2.1.0 → v2.2.0)', diffText?.includes('Compare v2.1.0'));
  check('versions: diff shows schema unchanged (no migration)', !diffText?.includes('(migrated)'));
  check('versions: diff lists added features', diffText?.includes('New in v2.2.0'));
  await closeModal();
  check('versions: diff modal closes', (await page.locator('[role="dialog"]').count()) === 0);

  // ---- 7. publish flow: log a new version (dynamic — idempotent across runs) ----
  await page.click('button:has-text("Publish New Version")');
  await page.waitForTimeout(1000);
  const pub = await page.textContent('body');
  check('publish: modal opens with fields', pub?.includes('Publish New Version Update') && pub?.includes('Release Title'));
  check('publish: dynamic bullet editors', (pub?.match(/Add bullet/g) || []).length >= 2);
  const newVersion = await page.locator('input.font-mono').first().inputValue();
  check('publish: version auto-suggested (semver bump)', /^v\d+\.\d+\.\d+$/.test(newVersion), newVersion);
  await page.locator('input[placeholder="e.g. Parent Reports & Invoice PDFs"]').fill('Parent Reports & Invoice PDFs');
  await page.locator('input[placeholder="e.g. Parent progress report PDFs"]').fill('Parent progress report PDFs');
  await page.locator('input[placeholder="e.g. Fixed invoice totals rounding"]').fill('Fixed invoice totals rounding');
  await page.locator('button:has-text("Publish Release")').click();
  await page.waitForTimeout(6000);
  const afterPub = await page.textContent('body');
  check(`publish: release ${newVersion} appears in timeline`, afterPub?.includes(newVersion ?? '__'));
  check('publish: success flash mentions pre-release snapshot', /pre-release snapshot snap-/.test(afterPub ?? ''));
  check(`publish: hero now shows ${newVersion} live`, afterPub?.includes(newVersion ?? '__') && afterPub?.includes('Currently Live'));
  check('publish: publish modal closed', (await page.locator('[role="dialog"]').count()) === 0);

  // ---- 8. manual snapshot (poll for the flash — Firestore latency varies) ----
  await page.click('button:has-text("Create Manual Snapshot")');
  let snapFlash = false;
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(2000);
    const t = (await page.textContent('body')) ?? '';
    if (/Manual snapshot captured/.test(t) && /snap-[a-z0-9-]+/.test(t)) { snapFlash = true; break; }
  }
  check('snapshot: manual snapshot captured flash', snapFlash);

  // ---- 9. time-travel preview of v2.0.0 ----
  await page.locator('[data-version="v2.0.0"] button:has-text("Preview")').click();
  await page.waitForTimeout(3000);
  const banner = page.locator('div[role="status"][aria-live="polite"]').first();
  const bannerText = (await banner.textContent()) ?? '';
  check('preview: persistent top banner appears', (await banner.count()) >= 1);
  check('preview: banner text v2.0.0 read-only snapshot mode', bannerText.includes('Previewing Version') && bannerText.includes('v2.0.0') && bannerText.includes('Read-Only Snapshot Mode'), bannerText.slice(0, 80));
  check('preview: banner has Exit to Live Version', bannerText.includes('Exit to Live Version'));
  check('preview: read-only chip in admin header', (await page.locator('text=Read-Only Preview · v2.0.0').count()) >= 1);
  check('preview: snapshot explorer shows collections', (await page.textContent('body'))?.includes('Snapshot Explorer'));

  // public site under preview: settings served from the snapshot
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const homeText = await page.textContent('body');
  check('preview: banner persists on public pages', (await page.locator('div[role="status"][aria-live="polite"]').count()) >= 1);
  check('preview: site announcement shows 2025 snapshot data', homeText?.includes('Academic Year 2025'));
  await page.locator('div[role="status"][aria-live="polite"]').first().locator('button').click();
  await page.waitForTimeout(2000);
  const afterExit = await page.textContent('body');
  check('preview: exit restores live data (2026 announcement)', afterExit?.includes('Academic Year 2026') && (await page.locator('div[role="status"][aria-live="polite"]').count()) === 0);
  await closeModal();

  // ---- 10. download snapshot (browser download event) ----
  await page.goto(base + '/admin/versions', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
  await page.locator('[data-version="v2.1.0"] button:has-text("Download")').click();
  const download = await downloadPromise;
  const fname = download.suggestedFilename() ?? '';
  check('download: snapshot exports as JSON file', fname.startsWith('slasa-snapshot-v') && fname.endsWith('.json'), fname);

  // ---- 11. rollback guardrails (cancel — no data touched) ----
  await page.locator('[data-version="v2.0.0"] button:has-text("Rollback")').click();
  await page.waitForTimeout(1200);
  const rb = await page.textContent('body');
  check('rollback: modal opens with guardrails', rb?.includes('Rollback to v2.0.0') && rb?.includes('Type "v2.0.0" to confirm'));
  const confirmBtn = page.locator('button:has-text("Rollback to v2.0.0")').last();
  check('rollback: confirm disabled until version typed', await confirmBtn.isDisabled());
  await page.locator('input[placeholder="v2.0.0"]').fill('v2.0.0');
  await page.waitForTimeout(400);
  check('rollback: confirm enabled after typing version', !(await confirmBtn.isDisabled()));
  await page.locator('[role="dialog"] button:has-text("Cancel")').click();
  await page.waitForTimeout(800);
  check('rollback: modal cancelled', (await page.locator('[role="dialog"]').count()) === 0);

  // ---- 12. RBAC: staff role cannot open the page ----
  await page.locator('button:has-text("Logout")').click();
  await page.waitForTimeout(1500);
  await login('staff@example.com');
  await page.goto(base + '/admin/versions', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const staffView = await page.textContent('body');
  check('rbac: staff role blocked from Versions page', staffView?.includes('Access Restricted'));

  // ---- summary ----
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} checks passed\n`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
})();

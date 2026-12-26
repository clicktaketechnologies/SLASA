// Screenshots for the Versions & Releases module (emulator demo state)
const { chromium } = require('playwright');
const OUT = '/home/z/my-project/download/demo-screenshots';

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const base = 'http://localhost:3000';

  await page.goto(base + '/login', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  await page.fill('#login-email', 'admin@example.com');
  await page.fill('#login-password', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin', { timeout: 20000 });
  await page.waitForTimeout(2500);

  // 1. Versions page — hero + stats + migration panel
  await page.goto(base + '/admin/versions', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/07-admin-versions-hero.png` });

  // 2. Timeline (scroll down)
  await page.locator('h2', { hasText: 'Release Timeline' }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.locator('[data-version="v2.2.0"] button[aria-expanded]').click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/08-admin-versions-timeline.png`, fullPage: false });

  // 3. Publish modal
  await page.click('button:has-text("Publish New Version")');
  await page.waitForTimeout(1200);
  await page.locator('input[placeholder="e.g. Parent Reports & Invoice PDFs"]').fill('Parent Reports & Invoice PDFs');
  await page.locator('input[placeholder="e.g. Parent progress report PDFs"]').fill('Parent progress report PDFs');
  await page.locator('input[placeholder="e.g. Fixed invoice totals rounding"]').fill('Fixed invoice totals rounding');
  await page.screenshot({ path: `${OUT}/09-versions-publish-modal.png` });
  await page.locator('[role="dialog"] button:has-text("Cancel")').click();
  await page.waitForTimeout(800);

  // 4. Diff modal
  await page.locator('[data-version="v2.2.0"] button:has-text("Compare")').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/10-versions-diff.png` });
  await page.locator('[role="dialog"] button[aria-label="Close"]').first().click();
  await page.waitForTimeout(800);

  // 5. Time-travel preview (banner + snapshot explorer)
  await page.locator('[data-version="v2.0.0"] button:has-text("Preview")').click();
  await page.waitForTimeout(3000);
  await page.locator('h2', { hasText: 'Snapshot Explorer' }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/11-versions-preview-mode.png` });

  // 6. Rollback modal guardrails
  await page.locator('button:has-text("Exit to Live Version"), button:has-text("Exit")').first().click();
  await page.waitForTimeout(1500);
  await page.locator('[data-version="v2.0.0"] button:has-text("Rollback")').click();
  await page.waitForTimeout(1200);
  await page.locator('input[placeholder="v2.0.0"]').fill('v2.0.0');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/12-versions-rollback-modal.png` });

  await browser.close();
  console.log('Screenshots saved to', OUT);
})();

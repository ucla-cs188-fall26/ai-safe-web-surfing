// Browser check: loads the unpacked extension and verifies that cookie auto-decline switches
// off every optional consent toggle (checkboxes, ARIA switches, "all" master toggles, shadow DOM)
// and saves, without touching unrelated checkboxes or clicking "Accept all".
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const demo = fs.readFileSync(path.join(root, 'cookie-preferences-demo.html'), 'utf8');

const EXPECTED = {
  dialog: { necessary: true, analytics: false, marketing: false, 'partner-a': false, 'partner-b': false, 'partner-c': false },
  'inline-shadow': { necessary: true, statistics: false, advertising: false, personalisation: false }
};

(async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`]
  });
  try {
    await context.route('https://cookie-demo.test/**', (route) => route.fulfill({ contentType: 'text/html', body: demo }));
    for (const [mode, expected] of Object.entries(EXPECTED)) {
      const page = await context.newPage();
      await page.goto(`https://cookie-demo.test/?mode=${mode}`);
      await page.waitForFunction(() => window.savedConsent !== null, null, { timeout: 15000 });
      const saved = await page.evaluate(() => window.savedConsent);
      const newsletter = await page.locator('#newsletter').isChecked();
      if (JSON.stringify(saved) !== JSON.stringify(expected)) {
        throw new Error(`${mode}: saved ${JSON.stringify(saved)}, expected ${JSON.stringify(expected)}`);
      }
      if (!newsletter) throw new Error(`${mode}: unrelated newsletter checkbox was unchecked`);
      console.log(`✓ ${mode}: optional consents switched off and saved`);
      await page.close();
    }
  } finally {
    await context.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

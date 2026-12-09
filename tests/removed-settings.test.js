const { test, describe } = require('node:test');
const assert = require('node:assert');
const { loadBackground } = require('./background-harness');

// The site allowlist and the cosmetic/tracker toggles were removed. Values saved by earlier
// versions must not keep a site unblocked or cosmetic filtering off with no way to undo it.
describe('Removed settings', () => {
  test('install/update deletes old allowlist and toggle settings and their allow rules', async () => {
    const bg = loadBackground({
      initialStorage: { whitelistedDomains: ['example.org'], cosmeticFiltering: false, trackerBlocking: false, isEnabled: true },
      initialDynamicRules: [{ id: 1000, action: { type: 'allowAllRequests' }, condition: { initiatorDomains: ['example.org'] } }]
    });
    await bg.listeners.installed();
    for (const key of ['whitelistedDomains', 'cosmeticFiltering', 'trackerBlocking']) {
      assert.ok(!(key in bg.storage), `${key} must be removed from storage`);
    }
    assert.strictEqual(bg.dynamicRules().length, 0, 'leftover allowlist rules must be removed');
  });

  test('settings updates (e.g. importing an old backup) cannot restore them', async () => {
    const bg = loadBackground();
    await bg.send('UPDATE_SETTINGS', { whitelistedDomains: ['example.org'], cosmeticFiltering: false, autoDismissCookies: false }, {});
    assert.ok(!('whitelistedDomains' in bg.storage));
    assert.ok(!('cosmeticFiltering' in bg.storage));
    assert.strictEqual(bg.storage.autoDismissCookies, false);
  });

  test('the per-site allowlist message is no longer handled', async () => {
    const bg = loadBackground();
    const res = await bg.send('TOGGLE_SITE_WHITELIST', { hostname: 'example.org' }, {});
    assert.strictEqual(res.error, 'Unknown action');
    assert.ok(!('whitelistedDomains' in bg.storage));
  });
});

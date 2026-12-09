const { test, describe } = require('node:test');
const assert = require('node:assert');
const { loadBackground } = require('./background-harness');

const block = (bg, tabId) => bg.listeners.ruleMatched({ request: { tabId, url: 'https://ads.example/x.js' }, rule: { ruleId: 1 } });

describe('Blocked-item counter', () => {
  test('a reload starts a new per-page count instead of adding to the old one', () => {
    const bg = loadBackground();
    bg.listeners.updated(7, { status: 'loading', url: 'https://site.test/' });
    for (let i = 0; i < 5; i++) block(bg, 7);
    // Reload later (reloads report no url in changeInfo).
    bg.clock.now += 10000;
    bg.listeners.updated(7, { status: 'loading' });
    block(bg, 7);
    block(bg, 7);
    assert.strictEqual(bg.badges[7], '2');
  });

  test('requests blocked before the tab reports loading still count for the new page', async () => {
    const bg = loadBackground();
    const pageStart = bg.clock.now;
    bg.clock.now += 20;
    block(bg, 3);
    block(bg, 3);
    const sender = { id: 'ext', tab: { id: 3, url: 'https://site.test/' }, frameId: 0 };
    await bg.send('GET_PAGE_STATUS', { url: 'https://site.test/', pageStart }, sender);
    bg.listeners.updated(3, { status: 'loading' });
    block(bg, 3);
    const status = await bg.send('GET_PAGE_STATUS', { tabId: 3, url: 'https://site.test/' }, {});
    // Compare as JSON: objects created inside the vm sandbox have a different Object prototype.
    assert.deepStrictEqual(JSON.parse(JSON.stringify(status.tabStats)), { network: 3, cosmetic: 0, total: 3 });
  });

  test('concurrent increments are not lost from the lifetime totals', async () => {
    const bg = loadBackground();
    const sender = { id: 'ext', tab: { id: 9 }, frameId: 0 };
    await Promise.all(Array.from({ length: 50 }, () => bg.send('INCREMENT_COSMETIC_BLOCKED', { count: 1 }, sender)));
    await bg.send('INCREMENT_COOKIES_DISMISSED', { count: 1 }, sender);
    assert.strictEqual(bg.storage.stats.cosmeticBlocked, 50);
    assert.strictEqual(bg.storage.stats.totalBlocked, 50);
    assert.strictEqual(bg.storage.stats.cookiesDismissed, 1);
  });
});

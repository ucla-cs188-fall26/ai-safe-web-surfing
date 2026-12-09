const fs = require('fs');
const path = require('path');
const vm = require('vm');

// Runs background.js against a minimal chrome.* mock and drives its event listeners.
function loadBackground({ initialStorage = {}, initialDynamicRules = [] } = {}) {
  const listeners = {};
  const storage = { ...initialStorage };
  let dynamicRules = initialDynamicRules.slice();
  const badges = {};
  const on = (name) => ({ addListener: (fn) => { listeners[name] = fn; } });
  const chrome = {
    runtime: { id: 'ext', onInstalled: on('installed'), onMessage: on('message') },
    tabs: { onRemoved: on('removed'), onUpdated: on('updated'), sendMessage: async () => ({}), get: async () => ({}) },
    action: { setBadgeText: ({ tabId, text }) => { badges[tabId] = text; }, setBadgeBackgroundColor: () => {} },
    declarativeNetRequest: {
      onRuleMatchedDebug: on('ruleMatched'),
      updateEnabledRulesets: async () => {},
      getDynamicRules: async () => dynamicRules.slice(),
      updateDynamicRules: async ({ removeRuleIds = [], addRules = [] }) => {
        dynamicRules = dynamicRules.filter((rule) => !removeRuleIds.includes(rule.id)).concat(addRules);
      }
    },
    storage: {
      local: {
        get: async (key) => (key === null ? { ...storage } : { [key]: storage[key] }),
        set: async (data) => { Object.assign(storage, JSON.parse(JSON.stringify(data))); },
        remove: async (keys) => { [].concat(keys).forEach((key) => delete storage[key]); }
      }
    }
  };
  const clock = { now: 1_700_000_000_000 };
  class FakeDate extends Date {
    static now() { return clock.now; }
  }
  const context = vm.createContext({
    chrome, console, URL, Date: FakeDate, Promise, setTimeout, importScripts: () => {},
    scoreWebsite: () => ({ score: null })
  });
  vm.runInContext(fs.readFileSync(path.resolve(__dirname, '..', 'background.js'), 'utf-8'), context);
  const send = (action, payload, sender) => new Promise((resolve) => listeners.message({ action, payload }, sender, resolve));
  return { listeners, storage, badges, send, clock, dynamicRules: () => dynamicRules };
}

module.exports = { loadBackground };

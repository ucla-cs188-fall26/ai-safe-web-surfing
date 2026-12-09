/**
 * ShieldBlock - Background Service Worker (Manifest V3)
 * Manages declarative net request rules, block statistics, and badge updates.
 */

importScripts('ai-selection-capture.js', 'website-score.js', 'dark-pattern-model.js', 'scripts/dark-pattern-evidence.js', 'ai-dark-pattern-worker.js');

const DEFAULT_SETTINGS = {
  isEnabled: true,
  doomscrollingReminders: true,
  doomscrollingThresholdMinutes: 20,
  doomscrollingCooldownMinutes: 60,
  autoDismissCookies: true,
  darkPatternDetection: true,
  automaticAIAnalysis: true,
  customRules: [],
  stats: {
    totalBlocked: 0,
    networkBlocked: 0,
    cosmeticBlocked: 0,
    cookiesDismissed: 0
  }
};

// In-memory tab statistics for the page currently loaded in each tab:
// { [tabId]: { network, cosmetic, total, pageStart, matchTimes } }
const tabStats = new Map();

// Blocked-request times kept per tab, so that the page's exact start time (sent by the content
// script) can recover requests blocked before Chrome reported that the page started loading.
const MATCH_LOG_LIMIT = 2000;
// A page start reported this recently belongs to the navigation that tabs.onUpdated reports.
const PAGE_START_GRACE_MS = 3000;

function getTabStats(tabId) {
  let current = tabStats.get(tabId);
  if (!current) {
    current = { network: 0, cosmetic: 0, total: 0, pageStart: 0, matchTimes: [] };
    tabStats.set(tabId, current);
  }
  return current;
}

// Start a new page's count: requests blocked from `pageStart` onwards belong to the new page.
function startPageStats(tabId, pageStart) {
  const current = getTabStats(tabId);
  current.pageStart = pageStart;
  current.matchTimes = current.matchTimes.filter((time) => time >= pageStart);
  current.network = current.matchTimes.length;
  current.cosmetic = 0;
  current.total = current.network;
  updateTabBadge(tabId, current.total);
}

function publicTabStats(current) {
  return { network: current?.network || 0, cosmetic: current?.cosmetic || 0, total: current?.total || 0 };
}

// Settings of removed features (site allowlist, cosmetic and tracker toggles). Stored values from
// earlier versions are deleted so they cannot keep a site or a feature switched off invisibly.
const REMOVED_SETTINGS = ['whitelistedDomains', 'cosmeticFiltering', 'trackerBlocking'];

// Initialize extension state on install or update
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.remove(REMOVED_SETTINGS);
  const data = await chrome.storage.local.get(null);
  const initialData = { ...DEFAULT_SETTINGS, ...data };
  await chrome.storage.local.set(initialData);
  await syncRulesWithSettings(initialData);
  console.log('[ShieldBlock] Initialized successfully.');
});

// Clean up tab stats when tab is closed or navigated
chrome.tabs.onRemoved.addListener((tabId) => {
  tabStats.delete(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  // Every page load starts a fresh count. Reloads report no `url` change, so they must not
  // be required here, or the per-page count keeps growing across reloads.
  if (changeInfo.status === 'loading') {
    const now = Date.now();
    // Skip if the content script already reported this page's exact start (it can arrive first).
    if (now - getTabStats(tabId).pageStart > PAGE_START_GRACE_MS) startPageStats(tabId, now);
  }
});

// Update badge count and appearance for a specific tab
function updateTabBadge(tabId, count) {
  if (count <= 0) {
    chrome.action.setBadgeText({ tabId, text: '' });
  } else {
    const text = count > 999 ? '999+' : String(count);
    chrome.action.setBadgeText({ tabId, text });
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#10b981' }); // Emerald Green
  }
}

// Track blocked network requests in development/unpacked mode
if (chrome.declarativeNetRequest && chrome.declarativeNetRequest.onRuleMatchedDebug) {
  chrome.declarativeNetRequest.onRuleMatchedDebug.addListener((info) => {
    const tabId = info.request.tabId;
    if (tabId && tabId !== -1) {
      const current = getTabStats(tabId);
      current.matchTimes.push(Date.now());
      if (current.matchTimes.length > MATCH_LOG_LIMIT) current.matchTimes.shift();
      current.network += 1;
      current.total += 1;
      updateTabBadge(tabId, current.total);

      // Increment persistent global stats
      incrementGlobalStats('networkBlocked', 1);
    }
  });
}

// Persistent global statistics. Increments are summed in memory and written one at a time:
// concurrent read-modify-write calls would overwrite each other and lose counts.
const pendingGlobalStats = {};
let globalStatsWrite = Promise.resolve();

function incrementGlobalStats(key, amount = 1) {
  pendingGlobalStats[key] = (pendingGlobalStats[key] || 0) + amount;
  globalStatsWrite = globalStatsWrite.then(flushGlobalStats, flushGlobalStats);
  return globalStatsWrite;
}

async function flushGlobalStats() {
  const keys = Object.keys(pendingGlobalStats);
  if (!keys.length) return;
  const { stats = { totalBlocked: 0, networkBlocked: 0, cosmeticBlocked: 0, cookiesDismissed: 0 } } =
    await chrome.storage.local.get('stats');
  for (const key of keys) {
    const amount = pendingGlobalStats[key];
    delete pendingGlobalStats[key];
    stats[key] = (stats[key] || 0) + amount;
    // Dismissed cookie banners are not blocked items.
    if (key !== 'cookiesDismissed') stats.totalBlocked = (stats.totalBlocked || 0) + amount;
  }
  await chrome.storage.local.set({ stats });
}

// Helper to increment cookie dismiss counter (separate from totalBlocked)
function incrementCookieStats(amount = 1) {
  return incrementGlobalStats('cookiesDismissed', amount);
}

// Synchronize declarativeNetRequest rules with current user settings
async function syncRulesWithSettings(settings) {
  const isEnabled = settings.isEnabled !== false;

  // Enable/disable the static ruleset
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: isEnabled ? ['ruleset_1'] : [],
    disableRulesetIds: isEnabled ? [] : ['ruleset_1']
  });

  // The only dynamic rules were per-site allowlist rules, a feature that has been removed:
  // clear any left over from earlier versions so no site stays unblocked.
  const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
  if (existingRules.length) {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existingRules.map((r) => r.id) });
  }
}

// Extract hostname cleanly
function getHostname(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

// Handle messages from content scripts and popup UI
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { action, payload } = message;
  if (action === 'ANALYZE_AI_PATTERNS' || action === 'ANALYZE_AI_SELECTION' || action === 'CAPTURE_AI_SELECTION' || action === 'CANCEL_AI_PATTERNS') {
    if (sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0 || !/^https?:/.test(sender.url || '')) {
      sendResponse({error:'Unsupported analysis sender.'}); return false;
    }
    if (action === 'CAPTURE_AI_SELECTION') { ShieldSelectionCapture.captureSelection(payload,sender).then(sendResponse).catch(error=>sendResponse({error:error.message})); return true; }
    if (action === 'CANCEL_AI_PATTERNS') { ShieldAI.cancel(sender.tab.id); sendResponse({success:true}); return false; }
    ShieldAI.analyze(payload, sender, action === 'ANALYZE_AI_SELECTION').then(sendResponse).catch(error=>sendResponse({error:error.message}));
    return true;
  }

  (async () => {
    switch (action) {
      case 'GET_PAGE_STATUS': {
        const settings = await chrome.storage.local.get(null);
        let tabId = payload?.tabId;
        let url = payload?.url;

        if (!tabId && sender.tab) {
          tabId = sender.tab.id;
          url = sender.tab.url;
          // The top frame's content script reports when its page started: count from there.
          const pageStart = Number(payload?.pageStart);
          if (sender.frameId === 0 && Number.isFinite(pageStart) && pageStart > 0 && pageStart <= Date.now()) {
            startPageStats(tabId, pageStart);
          }
        }

        const hostname = url ? getHostname(url) : '';
        const currentStats = publicTabStats(tabStats.get(tabId));

        // Scan on demand; never reuse an assessment from a previous navigation.
        let safety = scoreWebsite(url, null);
        let scanStatus = 'unsupported';
        if (Number.isInteger(tabId) && /^https?:/.test(url || '')) {
          scanStatus = 'loading';
          try {
            const signals = await chrome.tabs.sendMessage(tabId, { action: 'GET_SAFETY_SIGNALS' }, { frameId: 0 });
            const currentTab = await chrome.tabs.get(tabId);
            if (currentTab.url === url) {
              safety = scoreWebsite(url, signals);
              scanStatus = safety.score == null ? 'loading' : 'complete';
            }
          } catch {
            // Restricted pages and pages without a content script have no assessment.
            scanStatus = 'missing-content-script';
          }
        }

        sendResponse({
          safety,
          scanStatus,
          isEnabled: settings.isEnabled !== false,
          doomscrollingReminders: settings.doomscrollingReminders !== false,
          doomscrollingThresholdMinutes: settings.doomscrollingThresholdMinutes || 20,
          doomscrollingCooldownMinutes: settings.doomscrollingCooldownMinutes || 60,
          autoDismissCookies: settings.autoDismissCookies !== false,
          hostname,
          tabStats: currentStats,
          globalStats: settings.stats || DEFAULT_SETTINGS.stats
        });
        break;
      }

      case 'TOGGLE_GLOBAL': {
        const settings = await chrome.storage.local.get(null);
        const newState = !settings.isEnabled;
        settings.isEnabled = newState;
        await chrome.storage.local.set({ isEnabled: newState });
        await syncRulesWithSettings(settings);
        sendResponse({ success: true, isEnabled: newState });
        break;
      }

      case 'INCREMENT_COSMETIC_BLOCKED': {
        const tabId = sender.tab?.id;
        const count = payload?.count || 1;

        if (tabId && tabId !== -1) {
          const current = getTabStats(tabId);
          current.cosmetic += count;
          current.total += count;
          updateTabBadge(tabId, current.total);
          await incrementGlobalStats('cosmeticBlocked', count);
        }
        sendResponse({ success: true });
        break;
      }

      case 'INCREMENT_COOKIES_DISMISSED': {
        const count = payload?.count || 1;
        await incrementCookieStats(count);
        sendResponse({ success: true });
        break;
      }

      case 'RESET_STATS': {
        const stats = { totalBlocked: 0, networkBlocked: 0, cosmeticBlocked: 0, cookiesDismissed: 0 };
        // Queue behind in-flight increments so a pending write cannot restore the old totals.
        Object.keys(pendingGlobalStats).forEach((key) => delete pendingGlobalStats[key]);
        globalStatsWrite = globalStatsWrite.then(() => chrome.storage.local.set({ stats }));
        await globalStatsWrite;
        tabStats.clear();
        sendResponse({ success: true, stats });
        break;
      }

      case 'UPDATE_SETTINGS': {
        const settings = await chrome.storage.local.get(null);
        const updated = { ...settings, ...payload };
        // Removed features cannot be switched back on (e.g. by importing an old backup).
        REMOVED_SETTINGS.forEach((key) => delete updated[key]);
        await chrome.storage.local.set(updated);
        await syncRulesWithSettings(updated);
        sendResponse({ success: true, settings: updated });
        break;
      }

      default:
        sendResponse({ error: 'Unknown action' });
    }
  })();

  return true; // Keep message channel open for async response
});

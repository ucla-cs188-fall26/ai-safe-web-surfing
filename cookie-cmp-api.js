/**
 * ShieldBlock - Consent platform API bridge (runs in the page's MAIN world)
 *
 * Some consent platforms hide their per-purpose toggles behind tabs or inside a
 * shadow DOM, so clicking through the UI cannot switch everything off. These
 * platforms expose a JavaScript "reject all" API that only page scripts can call.
 *
 * The isolated content script (content.js) decides whether cookie auto-decline is
 * enabled and dispatches `shieldblock:reject-cmp` when a consent banner is visible.
 * This script answers by setting `data-shieldblock-cmp-rejected` on <html> to the
 * platform it rejected, so content.js can read the result synchronously.
 */
(() => {
  if (window.__shieldBlockCmpBridge) return;
  window.__shieldBlockCmpBridge = true;

  const REJECTORS = [
    {
      // consentmanager.net: setConsent(0) rejects every purpose and vendor.
      name: 'consentmanager',
      reject() {
        if (typeof window.__cmp !== 'function') return false;
        const data = window.__cmp('getCMPData');
        // lastButtonEvent stays 0 until the user clicks a banner button: never override a real choice.
        if (!data || !data.cmpDataObject || data.lastButtonEvent) return false;
        window.__cmp('setConsent', 0);
        return true;
      }
    }
  ];

  window.addEventListener('shieldblock:reject-cmp', () => {
    for (const rejector of REJECTORS) {
      try {
        if (rejector.reject()) {
          document.documentElement.setAttribute('data-shieldblock-cmp-rejected', rejector.name);
          return;
        }
      } catch {
        // A broken or partial CMP must not stop other rejectors or the page.
      }
    }
  });
})();

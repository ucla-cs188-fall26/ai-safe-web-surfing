# ShieldBlock — AI-Safe Web Surfing

ShieldBlock is a desktop Chromium browser extension that blocks known ad/tracker requests, hides common ad containers, and provides local website safety checks. Optional AI features use Ollama on your computer to review page content and selected elements.

![ShieldBlock Logo](icons/logo.svg)

## Start here

You can run ad blocking and basic safety checks **without Ollama, Node.js, or an API key**. To use AI page labels and selection analysis, also complete step 3.

| You want to… | What you need |
| --- | --- |
| Run the browser extension | Desktop Google Chrome (recommended for these instructions) and the extension folder |
| Use local AI analysis | Ollama running on the same computer, with `gemma3:4b` downloaded |
| Open the bundled test page over HTTP | Python 3, or another local static web server |
| Develop or run automated tests | Node.js 18+ and npm |

**Setup at a glance:**

1. [Download the extension](#1-download-the-extension) and keep the folder in a permanent place.
2. [Load it in Chrome](#2-load-it-in-chrome) with **Load unpacked**.
3. *Optional:* [set up local AI](#3-set-up-local-ai-optional): install Ollama, download the model, and allow your extension to connect.
4. [Check that ad blocking works](#4-verify-ad-blocking).

### 1. Download the extension

Download this repository using GitHub's **Code → Download ZIP**, then extract the ZIP. Alternatively, clone it:

```bash
git clone https://github.com/ucla-cs188-fall26/ai-safe-web-surfing.git
cd ai-safe-web-surfing
```

If a teammate sent you a packaged extension ZIP, extract that instead. Locate the extracted folder that directly contains `manifest.json` (a GitHub ZIP extracts to a folder such as `ai-safe-web-surfing-main`). You do not need to run `npm install` or build anything to install the extension.

**Put this folder somewhere permanent first**, such as your Documents folder rather than Downloads. Chrome runs the extension from this folder, so it must stay on your computer. Chrome also bases the extension's ID on the folder's location: if you later move or rename the folder, Chrome treats it as a new extension with a new ID, and you must redo the Ollama setup in step 3.

### 2. Load it in Chrome

1. Open desktop Chrome and enter `chrome://extensions` in the address bar.
2. Turn on **Developer mode** in the upper-right corner.
3. Click **Load unpacked** and select the folder containing `manifest.json`, not the ZIP or its parent folder.
4. Confirm **ShieldBlock - Ad & Tracker Blocker** appears and is enabled. If Chrome shows an error, resolve it before continuing.
5. Open the puzzle-piece menu in the toolbar and pin ShieldBlock.
6. Open or refresh a normal website. Click the ShieldBlock icon and make sure protection is on.

**Expected result:** the popup opens and shows protection controls and page information. The gear icon at the top right of the popup opens ShieldBlock's settings page, which these instructions call **settings**. This confirms installation; it does not by itself prove that an ad request was blocked. Continue to step 4 to check blocking.

The extension also targets other Chromium browsers, but the instructions here use Chrome. Firefox and mobile browsers are not covered.

### 3. Set up local AI (optional)

Skip this step if you only need ad blocking and basic safety checks. AI analysis will be unavailable until Ollama is ready.

#### Install Ollama and download the model

1. Install [Ollama](https://ollama.com/download) for your operating system and start it.
2. Open Terminal (macOS/Linux) or PowerShell (Windows) and run:

```bash
ollama pull gemma3:4b
ollama list
```

The download can take time and needs several GB of disk space. Confirm `gemma3:4b` appears in the list. Model speed depends on your hardware.

#### Allow your extension to connect

Ollama refuses requests from browser extensions unless you tell it to trust yours, using the `OLLAMA_ORIGINS` setting. Follow the instructions for your operating system, then [check the connection](#check-the-connection).

In `chrome://extensions`, copy the **ID** shown on the ShieldBlock card: a string of 32 letters. Replace `YOUR_EXTENSION_ID` below with that ID. Each teammate must use the ID from their own installation.

**macOS — Ollama app:**

Ollama only reads `OLLAMA_ORIGINS` when it starts, so setting it does nothing until Ollama fully restarts.

1. Set the variable:

   ```bash
   launchctl setenv OLLAMA_ORIGINS "chrome-extension://YOUR_EXTENSION_ID"
   ```

2. Quit Ollama completely: click the llama icon in the menu bar and choose **Quit Ollama**. Closing a window is not enough. The menu-bar app keeps running and restarts the server with its old settings, even if you stop the server process.
3. Check that nothing is left running:

   ```bash
   pgrep -fl ollama
   ```

   This should print nothing. If it lists processes, the app did not quit. Stop the `Ollama.app/Contents/MacOS/Ollama` process (the app) first, using the number at the start of its line, for example `kill 12345`. Its `ollama serve` process then stops too. Run `pgrep -fl ollama` again until it prints nothing.
4. Reopen Ollama from Applications, or run `open -a Ollama`.
5. [Check the connection](#check-the-connection). If it reports `403`, Ollama is still running with its old settings: repeat steps 2–4.

`launchctl setenv` is cleared when your Mac restarts. After each restart, run step 1 again, then restart Ollama (steps 2–5).

**Windows — Ollama app:**

1. Quit Ollama from the system tray.
2. Search Windows for **Edit environment variables for your account**.
3. Add or edit the user variable `OLLAMA_ORIGINS` with value `chrome-extension://YOUR_EXTENSION_ID`.
4. Start Ollama again. Open a new PowerShell window if you need to run CLI commands.
5. [Check the connection](#check-the-connection).

**Linux — manually started server:**

If no Ollama server is already running, start one in a terminal and leave that terminal open:

```bash
OLLAMA_ORIGINS="chrome-extension://YOUR_EXTENSION_ID" ollama serve
```

If Ollama runs as a system service, configure `OLLAMA_ORIGINS` in the service environment and restart that service instead. See the [official Ollama environment and origins guide](https://docs.ollama.com/faq). Do not start a second server on the same port. Then [check the connection](#check-the-connection) from another terminal.

#### Check the connection

This sends Ollama the same kind of request the extension sends. Use your extension ID.

macOS / Linux:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -H "Origin: chrome-extension://YOUR_EXTENSION_ID" http://localhost:11434/api/tags
```

Windows (PowerShell; type `curl.exe`, not `curl`):

```powershell
curl.exe -s -o NUL -w "%{http_code}" -H "Origin: chrome-extension://YOUR_EXTENSION_ID" http://localhost:11434/api/tags
```

| Result | Meaning |
| --- | --- |
| `200` | Ollama accepts your extension. Continue to *Verify AI analysis*. |
| `403` | Ollama is running without your extension ID. Check the ID, then fully restart Ollama as described for your operating system. |
| `000` | Ollama is not running. Start it and try again. |

#### Verify AI analysis

1. Visit `http://127.0.0.1:11434` in your browser. It should respond that Ollama is running. This checks the server, not the extension's origin permission.
2. In ShieldBlock settings, enable **Automatic Local AI Analysis**. Enable **Show AI Labels** in the popup or settings to display results.
3. Open or refresh a normal HTTP(S) page with visible text. Keep protection enabled.
4. Wait for analysis; a cold model may take longer. Findings appear progressively, and not every page produces a finding.
5. For a direct check, click **Select for AI analysis** at the lower left, then click a text element. The click selects it rather than activating it. Wait for the analysis bubble to finish. Press Escape to dismiss it.

**Expected result:** the selected element receives a completed analysis, rather than a connection, origin, or missing-model error. Manual selection works even when automatic analysis is disabled.

The extension currently connects to `http://127.0.0.1:11434` and uses `gemma3:4b`. It has no remote-server setting. Another person's running Ollama instance is not automatically available on your computer. No cloud API key is needed.

### 4. Verify ad blocking

Ollama is not needed for this check. From the extracted project folder, run:

```bash
python3 -m http.server 8000
```

On Windows, use `py -m http.server 8000` if `python3` is unavailable. Leave the terminal open, then visit:

```text
http://localhost:8000/test-ad-page.html
```

1. Ensure ShieldBlock protection is on. Temporarily disable other ad blockers for this comparison.
2. Check that the cosmetic ad examples are hidden. Click **Inject Dynamic Ad Banner** and check that the injected banner is hidden too.
3. Open Chrome DevTools → **Network**, then click **Simulate Ad Network Fetch**. Matching ad-domain requests should fail with `ERR_BLOCKED_BY_CLIENT` / `(blocked:other)` or an equivalent blocked indication.
4. Turn ShieldBlock off and refresh. Compare the visible ad examples and request results, then turn protection back on and refresh again.

The test page treats failed fetches as blocking, but network/DNS failures can also fail a fetch. Its success message alone is not proof: use the Network panel and on/off comparison. Configuration tests also do not prove live browser blocking. Coverage is limited to the bundled rules and selectors; some ads can remain visible.

**Test on real websites.** Visit these sites for clear examples of ShieldBlock at work:

- [BuzzFeed](https://www.buzzfeed.com/)
- [H&M](https://www2.hm.com/)
- [RacingNews365](https://racingnews365.com/)

The number on the ShieldBlock toolbar icon, and **Blocked on Page** in the popup, count the ads and ad requests blocked on the current page. They start again from zero on each page load.

Use Ctrl+C in the terminal to stop the test server when finished. Opening the test page as a `file://` URL is another option for non-AI checks, but requires **Allow access to file URLs** in the extension's Chrome Details page. AI features require ordinary HTTP(S) pages.

### 5. After updating the extension

1. Put the new files in the **same folder** you loaded in step 2. If you cloned with git, run `git pull` in that folder. If you use ZIPs, replace the folder's contents with the new version. Do not click **Load unpacked** on a new copy elsewhere: that adds a second ShieldBlock with a different ID.
2. In `chrome://extensions`, click the circular **Reload** arrow on the ShieldBlock card.
3. Refresh any open webpages. Pages that were already open keep running the old version until you refresh them.

If the extension ID changed, because you moved the folder or loaded a new copy, update `OLLAMA_ORIGINS` with the new ID and restart Ollama.

## Troubleshooting setup

| Problem | What to check |
| --- | --- |
| Chrome cannot find the manifest | Extract the ZIP and select the folder directly containing `manifest.json`. |
| Popup works but nothing happens on a page | Refresh the page; enable protection; check Chrome's extension site-access permission. |
| AI says it cannot reach Ollama | Start Ollama on this computer and check `http://127.0.0.1:11434`. |
| AI reports an origin error / HTTP 403 | Use the installed extension ID in `OLLAMA_ORIGINS`, then fully restart Ollama and [check the connection](#check-the-connection). On macOS, quit the menu-bar app itself (stopping only `ollama serve` is not enough, because the app restarts it). After a Mac restart, run `launchctl setenv` again. If you moved the extension folder, its ID changed: use the new one. |
| Two ShieldBlock cards in `chrome://extensions` | You loaded a second copy from another folder. Remove the one you no longer use, and keep `OLLAMA_ORIGINS` set to the remaining card's ID. |
| AI reports a missing model / HTTP 404 | Run `ollama pull gemma3:4b`; confirm with `ollama list`. |
| `ollama` command not found | Finish installing Ollama and open a new terminal. |
| `address already in use` when starting Ollama | A server may already be running. Restart/configure that instance instead of launching another. |
| AI times out | Wait for the model to become ready, reduce other heavy workloads, then use **Retry analysis**. |
| No AI labels appear | Enable automatic analysis and label visibility; try manual selection to distinguish no findings from a setup problem. |
| AI does not work on a PDF, browser settings, or a local file | Use a top-level HTTP(S) webpage. Browser internal pages, PDFs, and iframe contents are excluded. |
| An ad is still visible | Check that protection is on, refresh, and compare with other blockers disabled. The rules do not cover every ad. |

## Walkthrough pages

These controlled examples are available to anyone with the links:

- [Northstar Guard: unfamiliar service](https://shieldblock-walkthrough-lab.anaghpandya.chatgpt.site/service.html)
- [The Daily Signal: information evaluation](https://shieldblock-walkthrough-lab.anaghpandya.chatgpt.site/article.html)
- [Facilitator guide](https://shieldblock-walkthrough-lab.anaghpandya.chatgpt.site/facilitator.html)

The scenarios are fictional research material. The article's sources and numerical claims are invented; explain this in the post-task debrief. These pages contain no ads, so use `test-ad-page.html` to demonstrate ad blocking. Their HTTPS connection does not establish that their offers or claims are trustworthy.

For a Zoom walkthrough, the facilitator can run the configured browser and Ollama on their computer, share the browser, and give the participant remote control when available. The participant then needs no extension or Ollama installation. Teammates using their own browsers need to complete the setup above for AI features.

## Development

Node.js 18+ and npm are required for the commands below. Installing dependencies is for development tooling, not extension installation.

```bash
npm ci
npm test
npm run package
```

Packaging additionally requires Python 3 and creates `dist/ai-safe-web-surfing-v1.0.0.zip` for the current manifest version. Send that ZIP to another user; they must extract it and load the folder using step 2. Ollama and the model are not bundled. Packaging includes a fixed list of runtime files and does not include the walkthrough-site folder.

Additional checks: `npm run test:manifest`, `npm run test:rules`, `npm run test:cosmetic`, `npm run test:contracts`, and `npm run lint`. `npm run test:cookies-browser` loads the extension in a headless browser and checks cookie auto-decline against `cookie-preferences-demo.html`; run `npx playwright install chromium` once before using it. Browser AI checks are available through `npm run test:ai-browser` and require their own browser/Ollama setup; inspect the script before running them.

## Features and limits

- Network blocking uses Chrome's declarative rules engine; cosmetic filtering hides recognized ad elements. Ollama is not involved.
- Cookie handling attempts to reject nonessential consent where recognized; behavior varies by site.
- The local safety score checks connection and form risks. It does not verify business legitimacy or factual claims.
- Mindful browsing reminders track active scrolling; settings include a temporary one-minute test threshold.
- Video handling attempts to skip or accelerate recognized ad segments; success varies by site.
- The popup and settings provide protection controls, counters, custom filters, and settings import/export.

## AI behavior and privacy details

### Local language pattern detection

Enabled by default; toggle **Language Pattern Detection** under **Protection Engines** in settings. Reload the extension and open or refresh a page. A collapsed, dismissible panel lists up to five suspicious headlines or article/main links with explanations. It respects the master switch and updates as page text changes.

The bundled English classifier (`dark-pattern-model.js`) is a hand-weighted rules baseline, not a trained ML model. It detects clickbait phrases, combinations of sensational wording and emphasis, extraordinary promises, and urgency pressure. Scores are internal rule weights, not calibrated confidence or truth judgments. It cannot verify claims, infer intent, or reliably understand satire, quotation, or context; false positives and missed patterns are expected. No page text is stored or transmitted. It scans at most 400 candidate elements per debounced update and does not read form fields or editable areas.

Try a headline such as “You won't believe what happens next”, “SHOCKING NEWS: Terrifying discovery!!”, or “Guaranteed profits — act now”. Neutral headlines should not trigger a panel. The classification function is separate from the DOM integration so a trained local classifier can replace this baseline later.


### Automatic local AI labels

Reload the unpacked extension at `chrome://extensions`, then refresh a normal HTTP(S) page. Local AI analysis starts after page content appears and checks nearby visible content as you scroll (30 automatic batches, extendable from the page panel). **Show AI Labels** in the popup or Protection Engines settings only controls visibility; hiding and showing labels reuses the page's cached results. **Automatic Local AI Analysis** in settings controls background inference. Paused protection is excluded. Findings are suggestions, not verified deception.

Complete step 3 above before using AI analysis. Keep Ollama running while using these features.

Automatic analysis sends bounded visible text, checkbox state, and computed styles to `http://127.0.0.1:11434` from its service worker. It excludes input values and editable fields, uses no screenshots, checks quoted evidence against the captured elements, and keeps results in page memory. Navigation resets results; text/checkbox changes invalidate stale labels. AI findings appear progressively, not instantaneously. If a cold model or busy server times out, use **Retry analysis** in the page panel. Only top-level HTTP(S) pages are supported; browser internal pages, PDFs, and iframe contents are excluded. Visual patterns rely on captured styles rather than image analysis in automatic scanning; the separate capture/report scripts still support screenshots.


The live page panel now shows checked versus eligible loaded passages. Long text is split into overlapping passages of at most 500 characters; later DOM elements are no longer excluded by an initial 1,500-element cutoff. Unchanged passages are cached individually across scrolling and rebatching. **Analyze more of this page** adds 30 requests and includes offscreen content already loaded in the DOM; it does not scroll the page or force lazy-loaded content to appear. **Broader review** reruns analysis for more subtle evidence-backed cues and labels its suggestions as possible cues. Exact quotes and element validation still apply. Broader review can produce more false positives and requires human review; it does not guarantee more findings.


Live inference uses streaming Ollama responses and smaller batches. A 25-second response-start limit protects the Chrome service worker, a 45-second inactivity limit detects stalled streams, and a three-minute limit bounds each batch. The worker stays active only during inference. Timeout messages distinguish startup delays, stalled generation, total runtime, and intentional cancellation. Reload the extension and refresh the webpage after updating this code.


### AI detection categories

The local AI reviews privacy manipulation (including checked optional consent), subscription traps (including obscured recurring terms), preselected paid extras, visual interference between choices, urgency/scarcity pressure, and potential misinformation. Existing language and design categories remain available. Every finding must quote captured elements; interface comparisons stay within the same captured section.

Potential misinformation appears as **Claim needs verification**. It identifies specific factual assertions that warrant review, not established falsehoods. The local model has no external fact-checking or source retrieval: explanations explicitly disclose that claims are unverified. Ordinary reporting, opinions, satire, and disagreement alone should not trigger this category. Detection is model-based and may miss claims or produce false positives. A page snapshot also cannot establish whether a checked box was selected by the user or whether cancellation is difficult across multiple steps.

### Manual selection analysis

Click **Select for AI analysis** at the lower left of a normal HTTP(S) page, then click a text element, image, card, or control. The click selects the element rather than activating it. A nearby bubble shows the selected excerpt and a detailed local analysis covering concerns, context, uncertainties, and practical checks. Press Escape to cancel selection or dismiss the bubble. Manual reviews take priority over automatic scans; simultaneous manual requests run in order. Automatic scans resume afterward. Retry is available if Ollama is unavailable or a request times out.

Manual review uses the same local `gemma3:4b` model and works with automatic analysis disabled. Paused protection still excludes review. Manual reviews include a cropped image of the visible selected area by default, alongside bounded text, checkbox state, and computed styles. Disable **Include selected area image** in the bubble for text-only review. Form controls, editable areas, embedded frames, and detectable shadow/custom components are masked before the crop is sent to local Ollama. The bubble previews the captured image. Screenshots are cropped and redacted in the extension worker, resized to a maximum side of 1,280 pixels, and kept in page memory. Automatic scanning remains text-and-style only. Nearby text provides limited context. The selected text excerpt is limited to 500 characters. Image capture covers only the visible portion of the element; offscreen content requires scrolling and selecting again. The model can review imagery, text within images, and visual layout, but cannot verify image authenticity, facts, or interaction history.

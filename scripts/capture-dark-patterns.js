// Capture only: no model request, credentials, or evaluation labels are loaded.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs/promises');

async function main() {
  const { chromium } = await import('playwright');
  const source = process.argv[2] || path.join(__dirname, '..', 'dark-pattern-visual-demo.html');
  const url = /^https?:\/\//i.test(source) ? source : pathToFileURL(path.resolve(source)).href;
  const outputDirectory = path.resolve(__dirname, '..', 'output/dark-pattern-capture');
  await fs.mkdir(outputDirectory, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    const capture = await page.evaluate(() => {
      const isVisible = element => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
          && style.display !== 'none' && rect.width > 0 && rect.height > 0;
      };
      const groupIds = new Map();
      function groupFor(element) {
        const container = element.closest('[role=dialog],dialog,form,section,article,fieldset') || document.body;
        if (!groupIds.has(container)) groupIds.set(container, `group-${groupIds.size + 1}`);
        return groupIds.get(container);
      }
      const elements = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,button,a,input,select,textarea,label,[role="button"]'))
        .filter(isVisible)
        .map((element, index) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          const labels = element.labels ? Array.from(element.labels).map(label => label.innerText.trim()).join(' ') : '';
          return {
            element_id: element.id || `capture-element-${index + 1}`,
            group_id: groupFor(element),
            initial_capture: true,
            tag: element.tagName.toLowerCase(),
            text: element.innerText?.trim() || '',
            label: labels || element.getAttribute('aria-label') || '',
            type: element.getAttribute('type'),
            checked: element.matches('input[type="checkbox"],input[type="radio"]') ? element.checked : null,
            disabled: 'disabled' in element ? element.disabled : null,
            bounds: { x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height },
            style: {
              color: style.color, background_color: style.backgroundColor,
              font_size: style.fontSize, font_weight: style.fontWeight,
              border: style.border, opacity: style.opacity, text_decoration: style.textDecorationLine
            }
          };
        });
      return {
        title: document.title,
        visible_text: document.body.innerText,
        viewport: { width: innerWidth, height: innerHeight },
        document_size: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight },
        coordinate_system: 'Document CSS pixels; screenshot uses device scale factor 1.',
        elements
      };
    });
    const screenshotPath = path.join(outputDirectory, 'page.png');
    await page.screenshot({ path: screenshotPath, fullPage: true, animations: 'disabled' });
    const jsonPath = path.join(outputDirectory, 'page.json');
    await fs.writeFile(jsonPath, JSON.stringify({ source: url, captured_at: new Date().toISOString(), screenshot: 'page.png', ...capture }, null, 2));
    console.log(`Screenshot: ${screenshotPath}\nPage data: ${jsonPath}\nCaptured ${capture.elements.length} visible elements.`);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(`Capture failed: ${error.message}`);
  process.exitCode = 1;
});


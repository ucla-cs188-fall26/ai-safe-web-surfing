/* Deliberate, local review of a user-selected element. Never reads form values. */
(() => {
  if (window !== window.top || !/^https?:$/.test(location.protocol)) return;
  let settings = {}, picking = false, hovered = null, selected = null, generation = 0;
  const host = document.createElement('div');
  host.id = 'shield-ai-selection';
  host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const root = host.attachShadow({mode:'closed'});
  const make = (tag, text, parent = root) => {
    const node = document.createElement(tag); node.textContent = text; parent.append(node); return node;
  };
  make('style', `:host{color-scheme:light}[hidden]{display:none!important}button,aside{font:14px/1.5 system-ui;color:#172337;pointer-events:auto}button{cursor:pointer;border:1px solid #64748b;border-radius:8px;padding:7px 10px;background:white}button:focus-visible{outline:3px solid #2563eb}#launch{position:fixed;bottom:16px;left:16px;background:#172337;color:white}#outline{position:fixed;border:3px solid #2563eb;box-sizing:border-box;pointer-events:none}aside{position:fixed;box-sizing:border-box;width:min(390px,calc(100vw - 24px));max-height:65vh;overflow:auto;background:white;border:2px solid #2563eb;border-radius:12px;padding:14px;box-shadow:0 8px 32px #0004}#close{float:right}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0}blockquote{margin:10px 0;border-left:3px solid #94a3b8;padding-left:10px;overflow-wrap:anywhere}small{display:block;color:#475569}`);
  const launch = make('button', 'Select for AI analysis'); launch.id = 'launch'; launch.type = 'button';
  const outline = make('div', ''); outline.id = 'outline'; outline.hidden = true;
  const bubble = make('aside', ''); bubble.hidden = true; bubble.setAttribute('role','dialog'); bubble.setAttribute('aria-label','Selected element AI analysis');
  const close = make('button','Close',bubble); close.id = 'close'; close.type = 'button';
  make('strong','Local AI · Selected element',bubble);
  const visualLabel = make('label','',bubble);
  const includeImage = make('input','',visualLabel); includeImage.type = 'checkbox'; includeImage.checked = true;
  make('span',' Include selected area image',visualLabel);
  const preview = make('img','',bubble); preview.alt = 'Captured selected area with private fields masked'; preview.hidden = true;
  preview.style.cssText = 'max-width:100%;max-height:160px;object-fit:contain';
  const captureStatus = make('small','',bubble);
  const quote = make('blockquote','',bubble);
  const snapshotNotice = make('small','',bubble); snapshotNotice.id = 'snapshot-notice'; snapshotNotice.hidden = true;
  const output = make('p','',bubble); output.setAttribute('role','status');
  make('small','Local analysis · Visible selected area only. Form fields, editable areas, embedded frames, and shadow components are masked in images. Suggestions, not verified facts.',bubble);
  const retry = make('button','Retry analysis',bubble); retry.type = 'button'; retry.hidden = true;
  const allowed = () => settings.isEnabled !== false && !(settings.whitelistedDomains || []).includes(location.hostname);
  const excluded = n => n.closest('input:not([type="checkbox"]):not([type="radio"]),textarea,select,[contenteditable],[hidden],[aria-hidden="true"],script,style,noscript,#shield-ai-labels,#shield-ai-selection');
  function textOf(node) {
    if (excluded(node)) return '';
    const source = node.matches('input') ? [...(node.labels || [])] : [node];
    let text = '';
    for (const part of source) {
      const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
      while (walker.nextNode() && text.length < 2500) {
        const parent = walker.currentNode.parentElement;
        if (!parent || excluded(parent) || !parent.getClientRects().length) continue;
        const style = getComputedStyle(parent);
        if (style.visibility === 'hidden' || style.opacity === '0') continue;
        text += ' ' + walker.currentNode.textContent;
      }
    }
    return (text || node.getAttribute('aria-label') || node.getAttribute('alt') || '').replace(/\s+/g,' ').trim().slice(0,500);
  }
  function capture(node, id) {
    const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
    return {element_id:id,group_id:'selection',tag:node.matches('input') ? 'input' : ['A','BUTTON','LABEL','P','H1','H2','H3','H4','H5','H6'].includes(node.tagName) ? node.tagName.toLowerCase() : 'p',
      text:node.matches('input') ? '' : textOf(node), label:node.matches('input') ? textOf(node) : '',
      type:node.matches('input') ? node.type : null, checked:node.matches('input') ? node.checked : null,
      bounds:{width:Math.round(rect.width),height:Math.round(rect.height)},
      style:{font_size:style.fontSize,font_weight:style.fontWeight,color:style.color,background_color:style.backgroundColor,text_decoration:style.textDecorationLine}};
  }
  function position() {
    const node = picking ? hovered : selected;
    if (!node?.isConnected) { outline.hidden = true; return; }
    const rect = node.getBoundingClientRect();
    outline.hidden = false;
    Object.assign(outline.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'});
    if (!bubble.hidden) {
      const width = Math.min(390,innerWidth-24), height = bubble.getBoundingClientRect().height;
      bubble.style.left = Math.max(12,Math.min(rect.left,innerWidth-width-12))+'px';
      bubble.style.top = Math.max(12,Math.min(rect.bottom+10,innerHeight-height-12))+'px';
    }
  }
  function stop() { picking = false; hovered = null; launch.textContent = 'Select for AI analysis'; outline.hidden = true; }
  function dismiss() { generation++; stop(); selected = null; bubble.hidden = true; launch.focus(); }
  close.onclick = dismiss;
  launch.onclick = () => {
    if (picking) { stop(); return; }
    generation++; selected = null; bubble.hidden = true; picking = true;
    launch.textContent = 'Click an element · Esc to cancel';
  };
  async function captureImage(node, request) {
    const overlays = [host,document.getElementById('shield-ai-labels')].filter(Boolean);
    const visibility = overlays.map(n => n.style.visibility);
    try {
      overlays.forEach(n => { n.style.visibility = 'hidden'; });
      // Allow the browser to paint without extension labels before capturing.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (request !== generation || !node.isConnected) throw Error('Selection canceled.');
      const rectOf = n => { const r=n.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height}; };
      const masks = [...document.querySelectorAll('input,textarea,select,[contenteditable],iframe,object,embed')];
      // Shadow component internals cannot be inspected reliably, so mask the host.
      for (const n of document.querySelectorAll('*')) if ((n.shadowRoot || n.tagName.includes('-')) && !overlays.includes(n)) masks.push(n);
      const rects = masks.map(rectOf).filter(r => r.width && r.height && r.x+r.width>0 && r.y+r.height>0 && r.x<innerWidth && r.y<innerHeight);
      if (rects.length > 500) throw Error('Too many private areas to mask safely.');
      return await chrome.runtime.sendMessage({action:'CAPTURE_AI_SELECTION',payload:{rect:rectOf(node),viewport:{width:innerWidth,height:innerHeight},masks:rects}});
    } finally { overlays.forEach((n,i) => { n.style.visibility = visibility[i]; }); }
  }
  async function analyze() {
    if (!selected?.isConnected || !allowed()) return;
    const node = selected, request = ++generation, url = location.href;
    const evidence = capture(node,'selected');
    quote.textContent = evidence.text || evidence.label || 'Visual element (no captured text)';
    preview.hidden = true; preview.removeAttribute('src'); captureStatus.textContent = '';
    bubble.hidden = false; snapshotNotice.hidden = true; retry.hidden = true; output.textContent = 'Analyzing with local Ollama…'; position(); close.focus();
    const container = node.closest('dialog,[role="dialog"],fieldset,form,section,article') || node.parentElement;
    const context = container ? [...container.querySelectorAll('h1,h2,h3,p,a,button,label,input[type="checkbox"],input[type="radio"]')]
      .filter(n => n !== node && !n.contains(node) && !node.contains(n) && !excluded(n) && n.getBoundingClientRect().width && n.getBoundingClientRect().height)
      .slice(0,7).map((n,i) => capture(n,'context-'+i)).filter(e => e.text || e.label) : [];
    try {
      let image;
      if (includeImage.checked) {
        output.textContent = 'Capturing selected area…';
        try {
          const captured = await captureImage(node,request);
          if (captured?.error) throw Error(captured.error);
          image = captured?.image;
          if (!image) throw Error('No image was captured.');
          if (request !== generation) return;
          preview.src = 'data:image/jpeg;base64,'+image; preview.hidden = false;
          captureStatus.textContent = 'Image included · Only the visible portion of the selected element was captured.';
        } catch (error) {
          captureStatus.textContent = 'Image unavailable: '+error.message+' Text-only review follows.';
          if (!evidence.text && !evidence.label) { output.textContent = 'Could not capture this visual element. Keep it visible and retry.'; retry.hidden = false; return; }
        }
      } else captureStatus.textContent = 'Text-only review · Image capture is off.';
      if (request !== generation || !allowed()) return;
      output.textContent = 'Analyzing with local Ollama…'; position();
      const result = await chrome.runtime.sendMessage({action:'ANALYZE_AI_SELECTION',payload:{elements:[evidence,...context],...(image ? {image} : {})}});
      if (request !== generation || !allowed()) return;
      if (location.href !== url) { dismiss(); return; }
      // Hover/focus, font loading, and responsive layout can change geometry or styles
      // without changing what the user selected. Keep the captured analysis usable.
      const current = node.isConnected ? capture(node,'selected') : null;
      const contentChanged = !current || ['text','label','type','checked'].some(key => current[key] !== evidence[key]);
      snapshotNotice.hidden = !contentChanged;
      snapshotNotice.textContent = contentChanged ? 'The page updated during analysis. This review describes the captured excerpt above; select again to review the current content.' : '';

      output.textContent = result?.error || result?.analysis || 'No analysis returned. Please retry.';
      retry.hidden = !!result?.analysis;
    } catch { if (request === generation) { output.textContent = 'Extension connection lost. Reload this page and try again.'; retry.hidden = false; } }
    finally { if (request === generation) position(); }
  }
  retry.onclick = analyze;
  includeImage.addEventListener('change',() => { if (selected) analyze(); });
  document.addEventListener('pointermove', event => {
    if (!picking || event.composedPath().includes(host)) return;
    hovered = event.target instanceof Element && !excluded(event.target) ? event.target : null; position();
  },true);
  document.addEventListener('click', event => {
    if (!picking || event.composedPath().includes(host)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const node = event.target;
    if (!(node instanceof Element) || excluded(node)) return;
    if (!node.getBoundingClientRect().width || !node.getBoundingClientRect().height) return;
    stop(); selected = node; analyze();
  },true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (picking || !bubble.hidden)) { event.preventDefault(); dismiss(); }
  },true);
  addEventListener('scroll',position,{passive:true}); addEventListener('resize',position);
  addEventListener('pagehide',() => { generation++; stop(); bubble.hidden = true; });
  async function start() {
    settings = await chrome.storage.local.get(['isEnabled','whitelistedDomains']);
    document.body.append(host); host.style.display = allowed() ? 'block' : 'none';
    chrome.storage.onChanged.addListener((changes,area) => {
      if (area !== 'local') return;
      for (const key of ['isEnabled','whitelistedDomains']) if (changes[key]) settings[key] = changes[key].newValue;
      host.style.display = allowed() ? 'block' : 'none';
      if (!allowed()) dismiss();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',() => start().catch(()=>{}),{once:true});
  else start().catch(()=>{});
})();

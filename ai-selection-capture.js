/* Capture in the extension worker; only a cropped, redacted image leaves this helper. */
(() => {
  async function captureSelection(payload, sender, api = chrome, imaging = {}) {
    const settings = await api.storage.local.get(['isEnabled','whitelistedDomains']);
    if (settings.isEnabled === false || (settings.whitelistedDomains || []).includes(new URL(sender.url).hostname)) throw Error('Protection is paused for this page.');
    const tab = await api.tabs.get(sender.tab.id);
    const active = await api.tabs.query({active:true,windowId:tab.windowId});
    if (!tab.active || active[0]?.id !== tab.id || tab.url !== sender.url) throw Error('Keep the selected tab active while capturing.');
    const {rect,viewport,masks} = payload || {};
    const valid = r => r && ['x','y','width','height'].every(k => Number.isFinite(r[k])) && r.width >= 0 && r.height >= 0;
    if (!valid(rect) || !viewport || !Number.isFinite(viewport.width) || !Number.isFinite(viewport.height)
      || viewport.width <= 0 || viewport.height <= 0 || viewport.width > 20000 || viewport.height > 20000
      || !Array.isArray(masks) || masks.length > 500 || !masks.every(valid)) throw Error('Invalid selection capture.');
    const left = Math.max(0,rect.x), top = Math.max(0,rect.y);
    const width = Math.min(viewport.width,rect.x+rect.width)-left;
    const height = Math.min(viewport.height,rect.y+rect.height)-top;
    if (width < 1 || height < 1) throw Error('Scroll the selected element into view before capturing.');
    const data = await api.tabs.captureVisibleTab(tab.windowId,{format:'png'});
    const latest = await api.tabs.get(tab.id);
    const current = await api.tabs.query({active:true,windowId:tab.windowId});
    if (!latest.active || current[0]?.id !== tab.id || latest.url !== sender.url) throw Error('Tab changed during capture. Select again.');
    const bitmap = await (imaging.decode || (async value => createImageBitmap(await (await fetch(value)).blob())))(data);
    try {
      const sx = bitmap.width/viewport.width, sy = bitmap.height/viewport.height;
      const scale = Math.min(1,1280/width,1280/height);
      const canvas = imaging.canvas ? imaging.canvas(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)))
        : new OffscreenCanvas(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap,left*sx,top*sy,width*sx,height*sy,0,0,canvas.width,canvas.height);
      // Round outward and pad to cover antialiased borders of private controls.
      ctx.fillStyle = '#64748b';
      for (const mask of masks) ctx.fillRect(Math.floor((mask.x-left)*scale)-3,Math.floor((mask.y-top)*scale)-3,Math.ceil(mask.width*scale)+6,Math.ceil(mask.height*scale)+6);
      const blob = await canvas.convertToBlob({type:'image/jpeg',quality:0.85});
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes.length > 2000000) throw Error('Selected image is too large. Select a smaller area.');
      let binary = '';
      for (let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
      return {image:btoa(binary),width:canvas.width,height:canvas.height};
    } finally { bitmap.close(); }
  }
  if (typeof module !== 'undefined') module.exports = {captureSelection};
  else globalThis.ShieldSelectionCapture = {captureSelection};
})();

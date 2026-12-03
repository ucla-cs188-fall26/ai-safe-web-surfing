/* Shared by the live content script and regression tests. */
(() => {
  function splitText(value, size = 500, overlap = 60) {
    if (!Number.isInteger(size) || size < 2 || overlap < 0 || overlap >= size) throw Error('Invalid passage size.');
    const text = String(value || '').replace(/\s+/g,' ').trim();
    if (!text) return [];
    const parts = [];
    let start = 0;
    while (start < text.length) {
      let end = Math.min(start + size, text.length);
      if (end < text.length) {
        const space = text.lastIndexOf(' ',end);
        if (space > start + size / 2) end = space;
      }
      parts.push(text.slice(start,end).trim());
      if (end === text.length) break;
      start = Math.max(start + 1,end - overlap);
    }
    return parts;
  }
  function fingerprint(element) {
    // Position on the page and membership of a batch do not change the evidence.
    return JSON.stringify([element.text,element.label,element.type,element.checked,element.group_id,element.bounds,element.style]);
  }
  class CoverageCache {
    constructor() { this.entries = new Map(); }
    state(element,mode) {
      const entry=this.entries.get(element.element_id);
      return entry?.signature===fingerprint(element) && entry.mode===mode ? entry.state : null;
    }
    mark(elements,mode,state) {
      for (const e of elements) this.entries.set(e.element_id,{signature:fingerprint(e),mode,state});
    }
    retry() { for (const [id,e] of this.entries) if(e.state==='failed') this.entries.delete(id); }
    release() { for (const [id,e] of this.entries) if(e.state==='pending') this.entries.delete(id); }
    forget(id) { this.entries.delete(id); }
    clear() { this.entries.clear(); }
  }
  const api={splitText,fingerprint,CoverageCache};
  if(typeof module!=='undefined')module.exports=api;else globalThis.ShieldAICoverage=api;
})();

const fs = require('node:fs/promises');
const path = require('node:path');

async function main() {
  const dir = path.resolve(__dirname, '../output/dark-pattern-capture');
  const page = JSON.parse(await fs.readFile(path.join(dir, 'page.json'), 'utf8'));
  const result = JSON.parse(await fs.readFile(path.join(dir, 'findings.json'), 'utf8'));
  if (!Array.isArray(page.elements) || !Array.isArray(result.findings)) throw new Error('Invalid capture or findings.');
  if (result.capture_timestamp !== page.captured_at) throw new Error('Findings belong to a different capture. Run npm run analyze again.');
  const png = (await fs.readFile(path.join(dir, 'page.png'))).toString('base64');
  const data = JSON.stringify({ page, result }).replace(/</g, '\\u003c');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dark pattern review</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0c1320;color:#edf2fa;font:16px/1.6 system-ui,sans-serif}header{padding:28px 32px;border-bottom:1px solid #334155}h1{margin:0;font-size:28px}p{margin:8px 0}header p,.muted{color:#b5c3d6}.layout{display:grid;grid-template-columns:minmax(300px,390px) minmax(0,1fr);gap:24px;padding:24px;align-items:start}.panel{background:#152237;border:1px solid #334155;border-radius:12px;padding:20px}.findings{display:grid;gap:12px;margin-top:16px}.finding{width:100%;text-align:left;background:#1c2b42;color:inherit;border:1px solid #425571;border-radius:10px;padding:16px;cursor:pointer;font:inherit}.finding[aria-pressed=true]{border-color:#79b8ff;box-shadow:0 0 0 2px #79b8ff}.finding:focus-visible{outline:3px solid #ffce70;outline-offset:3px}.finding strong{display:block}.badge{font-size:14px;color:#ffd288}.detail{margin-top:20px;border-top:1px solid #425571;padding-top:16px}h2{font-size:19px;margin:0 0 12px}h3{font-size:16px;margin:16px 0 4px}code{overflow-wrap:anywhere;color:#add4ff}#stage{position:relative;width:100%;background:white;line-height:0}#capture{display:block;width:100%;height:auto}.box{position:absolute;border:3px solid #d32b19;background:#ffcc0033;pointer-events:none;box-shadow:0 0 0 2px white}#screenshot-panel{overflow:hidden}#summary{font-weight:600}#detail{overflow-wrap:anywhere}ul{padding-left:22px}.warning{color:#ffd288}@media(max-width:900px){.layout{grid-template-columns:1fr;padding:16px}header{padding:24px}.panel{padding:16px}}
</style></head><body>
<header><h1>Dark pattern review</h1><p>Inspect model findings against the original page.</p><p id="metadata"></p></header>
<main class="layout"><aside class="panel"><h2 id="summary"></h2><p class="muted">Model suggestions require review. Highlights show the referenced elements, which may be incorrect.</p><div id="findings" class="findings"></div><div id="detail" class="detail" aria-live="polite"></div><details id="rejected" class="detail"><summary>Unsupported model outputs</summary><div id="rejected-list"></div></details></aside><section class="panel" id="screenshot-panel"><h2>Captured page</h2><p class="muted" id="caption">Select a finding to highlight its referenced elements.</p><div id="stage"><img id="capture" alt="Original captured webpage" src="data:image/png;base64,${png}"><div id="overlays"></div></div></section></main>
<script type="application/json" id="report-data">${data}</script>
<script>
const {page,result}=JSON.parse(document.getElementById('report-data').textContent);
const elements=new Map(page.elements.map(e=>[e.element_id,e]));
const list=document.getElementById('findings'), detail=document.getElementById('detail'), overlays=document.getElementById('overlays');
const image=document.getElementById('capture');
let selected=null;
const title=s=>String(s).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
function node(tag,text,parent){const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;}
document.getElementById('metadata').textContent=(result.model||'Unknown model')+' · Analyzed '+new Date(result.analyzed_at).toLocaleString();
document.getElementById('summary').textContent=result.findings.length+' potential finding'+(result.findings.length===1?'':'s');
function draw(){
 overlays.replaceChildren();if(selected===null||!image.naturalWidth)return;
 for(const id of result.findings[selected].element_ids){const e=elements.get(id);if(!e)continue;const b=e.bounds;
 const box=document.createElement('div');box.className='box';box.style.left=(b.x/image.naturalWidth*100)+'%';box.style.top=(b.y/image.naturalHeight*100)+'%';box.style.width=(b.width/image.naturalWidth*100)+'%';box.style.height=(b.height/image.naturalHeight*100)+'%';overlays.append(box);}
}
function select(index){
 selected=index;const f=result.findings[index];
 [...list.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
 detail.replaceChildren();node('h2',title(f.category),detail);
 node('p','Source: '+(f.source||'model')+' · References checked; interpretation still needs review.',detail).className='muted';
 node('h3','Captured evidence',detail);node('p',f.evidence,detail);
 node('h3','Explanation',detail);node('p',f.explanation,detail);
 if(f.needs_more_context)node('p','Additional context needed',detail).className='warning';
 node('h3','Referenced elements',detail);const ul=node('ul','',detail);
 for(const id of f.element_ids){const e=elements.get(id),li=node('li','',ul);node('code',id,li);
 if(!e){node('p','Element missing from this capture.',li).className='warning';continue;}
 node('p',e.tag+': '+(e.text||e.label||'(No visible text)'),li);
 if(e.checked!==null)node('p','Checked: '+e.checked,li);
 }
 document.getElementById('caption').textContent='Highlighted references for: '+title(f.category);draw();
}
result.findings.forEach((f,i)=>{const button=node('button','',list);button.type='button';button.className='finding';button.setAttribute('aria-pressed','false');node('strong',title(f.category),button);node('span',f.element_ids.length+' referenced element'+(f.element_ids.length===1?'':'s'),button);if(f.needs_more_context)node('div','Needs context',button).className='badge';button.addEventListener('click',()=>select(i));});
const rejected=result.rejected_findings||[];
document.querySelector('#rejected summary').textContent='Unsupported model outputs ('+rejected.length+')';
for(const f of rejected){const block=node('div','',document.getElementById('rejected-list'));node('h3',title(f.category||'Invalid finding'),block);node('p',(f.validation_errors||[]).join('; '),block).className='warning';node('p',f.explanation||'',block);}
image.addEventListener('load',draw);
if(result.findings.length)select(0);else node('p','No patterns were reported. This does not establish that the page is free of manipulative design.',detail);
</script></body></html>`;
  const destination = path.join(dir, 'report.html');
  await fs.writeFile(destination, html);
  console.log(`Report saved: ${destination}`);
}
main().catch(error => { console.error(`Report failed: ${error.message}`); process.exitCode = 1; });

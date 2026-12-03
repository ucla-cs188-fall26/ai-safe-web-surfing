const {chromium}=require('playwright');
const fs=require('node:fs');
const root=require('node:path').resolve(__dirname,'..')+'/';
(async()=>{
 const browser=await chromium.launch();
 try {
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(6000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://shield-ai.test/**',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync(root+'dark-pattern-visual-demo.html','utf8')}));
  await page.goto('https://shield-ai.test/');
  await page.evaluate(()=>{
   window.aiCalls=0;window.storageListener=null;window.aiSettings={darkPatternDetection:false,automaticAIAnalysis:true};
   window.chrome={storage:{local:{get:async()=>window.aiSettings,set:async(data)=>{
    Object.assign(window.aiSettings,data);window.storageListener(Object.fromEntries(Object.entries(data).map(([k,v])=>[k,{newValue:v}])),'local');
   }},onChanged:{addListener:f=>window.storageListener=f}},runtime:{sendMessage:async({action,payload})=>{
    if(action!=='ANALYZE_AI_PATTERNS')return {success:true};window.aiCalls++;
    const e=payload.elements.find(e=>e.text.includes('No thanks, I like wasting money'));
    return {findings:e?[{category:'confirmshaming',element_ids:[e.element_id],quotes:[{element_id:e.element_id,text:e.text}],explanation:'Judgmental wording',needs_more_context:false}]:[],rejected:0};
   }}};
  });
  await page.addScriptTag({path:root+'dark-pattern-model.js'});await page.addScriptTag({path:root+'scripts/dark-pattern-evidence.js'});
  await page.addScriptTag({path:root+'ai-page-coverage.js'});await page.addScriptTag({path:root+'dark-patterns.js'});await page.waitForFunction(()=>window.aiCalls>0);await page.waitForTimeout(1200);
  const calls=await page.evaluate(()=>window.aiCalls);
  await page.evaluate(()=>chrome.storage.local.set({darkPatternDetection:true}));
  await page.locator('#shield-ai-labels .badge').waitFor();
  if(await page.locator('#shield-ai-labels .badge').count()!==1)throw Error('Missing AI badge');
  const highlight=await page.locator('#shield-ai-labels .highlight').boundingBox();
  const target=await page.locator('#offer-decline').boundingBox();
  const badge=await page.locator('#shield-ai-labels .badge').boundingBox();
  if(!highlight||['x','y','width','height'].some(key=>Math.abs(highlight[key]-target[key])>1))throw Error('Border does not match target');
  if(!(badge.y<highlight.y&&badge.y+badge.height>highlight.y))throw Error('Label does not sit on border edge');
  if(await page.locator('#shield-ai-labels .highlight').evaluate(n=>getComputedStyle(n).borderTopColor)!=='rgb(220, 38, 38)')throw Error('Border is not red');
  await page.locator('#shield-ai-labels .badge').click();
  if(!(await page.locator('#shield-ai-labels aside').innerText()).includes('Judgmental wording'))throw Error('Missing explanation');
  await page.evaluate(()=>chrome.storage.local.set({darkPatternDetection:false}));
  if(await page.locator('#shield-ai-labels').isVisible())throw Error('Labels not hidden');
  await page.evaluate(()=>chrome.storage.local.set({darkPatternDetection:true}));await page.waitForTimeout(1000);
  if(await page.evaluate(()=>window.aiCalls)!==calls)throw Error('Toggle reran inference');
  await page.evaluate(()=>{document.getElementById('offer-decline').textContent='No thanks';});await page.waitForTimeout(1200);
  if(await page.locator('#shield-ai-labels .badge').count())throw Error('Stale badge persisted');
  // Regression: later DOM elements and long passages must be analyzed.
  await page.evaluate(()=>{
   window.coverageRequests=[];const original=chrome.runtime.sendMessage;
   chrome.runtime.sendMessage=async message=>{if(message.action==='ANALYZE_AI_PATTERNS')window.coverageRequests.push(message.payload.elements);return original(message);};
   const fragment=document.createDocumentFragment();
   for(let i=0;i<1600;i++){const p=document.createElement('p');p.hidden=true;p.textContent='Hidden filler '+i;fragment.append(p);}
   const long=document.createElement('p');long.id='long-coverage';long.textContent='Context sentence. '.repeat(85)+'FINAL_COVERAGE_MARKER';fragment.append(long);document.body.prepend(fragment);
   const far=document.createElement('h2');far.id='offscreen-coverage';far.textContent='OFFSCREEN_COVERAGE_MARKER';far.style.marginTop='5000px';document.body.append(far);
  });
  await page.waitForFunction(()=>window.coverageRequests.flat().some(e=>e.text.includes('FINAL_COVERAGE_MARKER')));
  if(await page.evaluate(()=>window.coverageRequests.flat().some(e=>e.text.length>500)))throw Error('Oversized passage');
  if(await page.evaluate(()=>window.coverageRequests.flat().some(e=>e.text.includes('OFFSCREEN_COVERAGE_MARKER'))))throw Error('Offscreen work ran before requested');
  await page.locator('#shield-ai-labels #analyze-more').click();
  await page.waitForFunction(()=>window.coverageRequests.flat().some(e=>e.text.includes('OFFSCREEN_COVERAGE_MARKER')));
  await page.waitForTimeout(1000);
  const count=await page.evaluate(()=>window.aiCalls);
  await page.evaluate(()=>{window.scrollTo(0,100);window.scrollTo(0,0);});await page.waitForTimeout(1000);
  if(await page.evaluate(()=>window.aiCalls)!==count)throw Error('Scrolling resent unchanged passages');
  await page.locator('#shield-ai-labels #broad-review').check();
  await page.waitForFunction(previous=>window.aiCalls>previous,count);
  if(errors.length)throw Error(errors.join(';'));
  console.log('Verified cached labels, stale-text removal, later DOM elements, long passages, offscreen coverage, no scroll rescans, and broad-mode reanalysis.');
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

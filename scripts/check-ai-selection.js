const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  await page.route('https://selection.test/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
  await page.goto('https://selection.test/');
  await page.setContent('<button id="offer">No thanks, I like wasting money</button><p>Optional offer</p><p id="private">Context <input value="SECRET"><span contenteditable>PRIVATE</span></p>');
  // Exercise real browser bitmap decoding/cropping/redaction, with a mocked tabs API.
  await page.addScriptTag({path:path.resolve(__dirname,'../ai-selection-capture.js')});
  const screenshot=(await page.screenshot()).toString('base64');
  const pixel=await page.evaluate(async screenshot=>{
   const api={storage:{local:{get:async()=>({})}},tabs:{get:async()=>({id:1,windowId:1,active:true,url:location.href}),query:async()=>[{id:1}],captureVisibleTab:async()=>'data:image/png;base64,'+screenshot}};
   const result=await ShieldSelectionCapture.captureSelection({rect:{x:0,y:0,width:400,height:200},viewport:{width:innerWidth,height:innerHeight},masks:[{x:10,y:10,width:30,height:30}]},{tab:{id:1},url:location.href},api);
   const bitmap=await createImageBitmap(await (await fetch('data:image/jpeg;base64,'+result.image)).blob());
   const canvas=new OffscreenCanvas(bitmap.width,bitmap.height),ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
   return [...ctx.getImageData(20,20,1,1).data];
  },screenshot);
  assert.ok(Math.abs(pixel[0]-100)<5 && Math.abs(pixel[1]-116)<5 && Math.abs(pixel[2]-139)<5,'Private region was not masked');
  await page.evaluate(()=>{
   const attach=Element.prototype.attachShadow;
   Element.prototype.attachShadow=function(options){const root=attach.call(this,options);if(this.id==='shield-ai-selection')window.testRoot=root;return root;};
   window.requests=[];
   window.chrome={storage:{local:{get:async()=>({automaticAIAnalysis:false})},onChanged:{addListener:()=>{}}},runtime:{sendMessage:async message=>{
    window.requests.push(message);if(message.action==='CAPTURE_AI_SELECTION')return {image:'aW1hZ2U='};if(window.reviewGate)await window.reviewGate;return {analysis:'The decline wording applies pressure. Check whether the offer is optional.'};
   }}};
  });
  await page.addScriptTag({path:path.resolve(__dirname,'../ai-selection.js')});
  await page.waitForFunction(()=>window.testRoot);
  await page.evaluate(()=>window.testRoot.querySelector('#launch').click());
  await page.locator('#offer').click();
  await page.waitForFunction(()=>window.testRoot.querySelector('aside p').textContent.includes('decline wording'));
  assert.equal(await page.evaluate(()=>window.requests.find(r=>r.action==='ANALYZE_AI_SELECTION').action),'ANALYZE_AI_SELECTION');
  assert.equal(await page.evaluate(()=>JSON.stringify(window.requests).includes('SECRET')),false);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.requests).includes('PRIVATE')),false);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.testRoot.querySelector('aside').hidden),true);
  await page.evaluate(()=>window.testRoot.querySelector('#launch').click());
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.testRoot.querySelector('#launch').textContent),'Select for AI analysis');
  assert.equal(await page.evaluate(()=>window.requests.find(r=>r.action==='ANALYZE_AI_SELECTION').payload.image),'aW1hZ2U=');
  assert.ok(await page.evaluate(()=>window.requests.find(r=>r.action==='CAPTURE_AI_SELECTION').payload.masks.length>=2));
  // In-flight layout/focus changes must not discard a valid analysis.
  async function beginDeferred() {
   await page.evaluate(()=>{
    window.reviewGate=new Promise(resolve=>{window.finishReview=resolve;});
    window.testRoot.querySelector('#launch').click();
   });
   await page.locator('#offer').click();
   await page.waitForFunction(()=>window.testRoot.querySelector('aside p').textContent.includes('Analyzing'));
  }
  await beginDeferred();
  await page.evaluate(()=>{
   document.querySelector('#offer').style.cssText='width:400px;font-size:22px;background:yellow';
   window.finishReview();
  });
  await page.waitForFunction(()=>window.testRoot.querySelector('aside p').textContent.includes('decline wording'));
  assert.equal(await page.evaluate(()=>window.testRoot.querySelector('#snapshot-notice').hidden),true);
  await page.keyboard.press('Escape');
  // Actual content changes retain the captured result with a clear snapshot notice.
  await beginDeferred();
  await page.evaluate(()=>{document.querySelector('#offer').textContent='No thanks';window.finishReview();});
  await page.waitForFunction(()=>window.testRoot.querySelector('aside p').textContent.includes('decline wording'));
  assert.match(await page.evaluate(()=>window.testRoot.querySelector('#snapshot-notice').textContent),/page updated/);
  assert.match(await page.evaluate(()=>window.testRoot.querySelector('blockquote').textContent),/wasting money/);
  await page.keyboard.press('Escape');
  // DOM replacement should also preserve the snapshot instead of losing the review.
  await beginDeferred();
  await page.evaluate(()=>{document.querySelector('#offer').remove();window.finishReview();});
  await page.waitForFunction(()=>window.testRoot.querySelector('aside p').textContent.includes('decline wording'));
  assert.equal(await page.evaluate(()=>window.testRoot.querySelector('#snapshot-notice').hidden),false);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
   window.reviewGate=null;
   const visual=document.createElement('div');visual.id='visual';visual.style.cssText='width:200px;height:100px;background:linear-gradient(red,blue)';document.body.append(visual);
   window.testRoot.querySelector('#launch').click();
  });
  await page.locator('#visual').click();
  await page.waitForFunction(()=>window.testRoot.querySelector('aside p').textContent.includes('decline wording'));
  assert.ok(await page.evaluate(()=>window.requests.filter(r=>r.action==='ANALYZE_AI_SELECTION').at(-1).payload.image));
  await page.keyboard.press('Escape');
  await page.evaluate(()=>window.testRoot.querySelector('#launch').click());
  await page.locator('#private').click({position:{x:10,y:5}});
  await page.waitForFunction(()=>window.testRoot.querySelector('aside p').textContent.includes('decline wording'));
  const capturesBefore=await page.evaluate(()=>window.requests.filter(r=>r.action==='CAPTURE_AI_SELECTION').length);
  await page.evaluate(()=>{
   const toggle=window.testRoot.querySelector('label input');toggle.checked=false;toggle.dispatchEvent(new Event('change'));
  });
  await page.waitForFunction(()=>window.testRoot.querySelector('aside p').textContent.includes('decline wording'));
  assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.action==='CAPTURE_AI_SELECTION').length),capturesBefore);
  assert.equal(await page.evaluate(()=>window.requests.filter(r=>r.action==='ANALYZE_AI_SELECTION').at(-1).payload.image),undefined);
  console.log('Verified text-only toggle, image-only elements, screenshot masks, image payload, selection, privacy exclusions, Escape, layout changes, updated text, and removed elements.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

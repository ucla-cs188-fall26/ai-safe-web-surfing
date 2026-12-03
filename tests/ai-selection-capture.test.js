const test=require('node:test');
const assert=require('node:assert/strict');
const {captureSelection}=require('../ai-selection-capture');
const sender={tab:{id:1},url:'https://example.org/'};
const payload={rect:{x:10,y:20,width:200,height:100},viewport:{width:800,height:600},masks:[{x:30,y:40,width:80,height:20}]};
function setup({active=true,settings={}}={}) {
 const draws=[],masks=[];let closed=false,captures=0;
 const api={storage:{local:{get:async()=>settings}},tabs:{get:async()=>({id:1,windowId:2,active,url:sender.url}),query:async()=>[{id:active?1:2}],captureVisibleTab:async()=>{captures++;return 'data:image/png;base64,screenshot';}}};
 const imaging={decode:async()=>({width:1600,height:1200,close:()=>{closed=true;}}),canvas:(width,height)=>({width,height,getContext:()=>({drawImage:(...args)=>draws.push(args),fillRect:(...args)=>masks.push(args)}),convertToBlob:async()=>new Blob(['cropped-only'])})};
 return {api,imaging,draws,masks,closed:()=>closed,captures:()=>captures};
}
test('selection screenshot is cropped using pixel scaling and private rectangles are masked',async()=>{
 const f=setup(),result=await captureSelection(payload,sender,f.api,f.imaging);
 assert.equal(result.image,btoa('cropped-only'));
 assert.deepEqual(f.draws[0].slice(1),[20,40,400,200,0,0,200,100]);
 assert.deepEqual(f.masks[0],[17,17,86,26]);
 assert.equal(f.closed(),true);
});
test('inactive tabs and paused sites never capture pixels',async()=>{
 for(const options of [{active:false},{settings:{isEnabled:false}},{settings:{whitelistedDomains:['example.org']}}]) {
  const f=setup(options);
  await assert.rejects(captureSelection(payload,sender,f.api,f.imaging));
  assert.equal(f.captures(),0);
 }
});
test('invalid rectangles and excessive masks are rejected before capture',async()=>{
 for(const changed of [{rect:{...payload.rect,width:NaN}},{masks:Array(501).fill(payload.masks[0])}]){
  const f=setup();await assert.rejects(captureSelection({...payload,...changed},sender,f.api,f.imaging));assert.equal(f.captures(),0);
 }
});
test('offscreen selections are rejected and large crops are downscaled',async()=>{
 const f=setup();await assert.rejects(captureSelection({...payload,rect:{x:1000,y:0,width:100,height:100}},sender,f.api,f.imaging),/into view/);
 const result=await captureSelection({...payload,rect:{x:0,y:0,width:2000,height:1500},viewport:{width:2000,height:1500}},sender,f.api,f.imaging);
 assert.equal(result.width,1280);assert.equal(result.height,960);
});

const test=require('node:test');
const assert=require('node:assert/strict');
const {createAnalyzer}=require('../ai-dark-pattern-worker');
const evidence=require('../scripts/dark-pattern-evidence');
const sender={tab:{id:1},frameId:0,url:'https://example.org/'};
const e={element_id:'button',group_id:'offer',tag:'button',text:'No thanks, I like wasting money',style:{},bounds:{}};
const finding={category:'confirmshaming',element_ids:['button'],quotes:[{element_id:'button',text:e.text}],explanation:'Judgmental decline wording.',needs_more_context:false};
function make({settings={},findings=[finding],fetchImpl}={}){
 let calls=0;
 const analyzer=createAnalyzer({evidence,storage:{get:async()=>settings},getTab:async()=>({url:sender.url}),fetchImpl:async(url,options)=>{
   calls++;assert.equal(url,'http://127.0.0.1:11434/api/chat');const payload=JSON.parse(options.body);
   assert.equal(payload.model,'gemma3:4b');assert.equal(payload.messages.some(m=>m.images),false);
   assert.equal(JSON.stringify(payload).includes('secret-form-value'),false);
   return {ok:true,json:async()=>({done:true,done_reason:'stop',message:{content:JSON.stringify({findings})}})};
 }});return {analyzer,calls:()=>calls};
}
test('AI runs while labels are hidden and returns grounded findings',async()=>{
 const {analyzer,calls}=make({settings:{darkPatternDetection:false}});
 const result=await analyzer.analyze({elements:[{...e,value:'secret-form-value'}]},sender);
 assert.equal(calls(),1);assert.equal(result.findings.length,1);assert.equal(result.rejected,0);
});
test('analysis switch, master switch, and allowlist prevent inference',async()=>{
 for(const settings of [{automaticAIAnalysis:false},{isEnabled:false},{whitelistedDomains:['example.org']}]){
  const {analyzer,calls}=make({settings});assert.ok((await analyzer.analyze({elements:[e]},sender)).error);assert.equal(calls(),0);
 }
});
test('unsupported references never reach page labels',async()=>{
 const {analyzer}=make({findings:[{...finding,element_ids:['invented']}]});
 const result=await analyzer.analyze({elements:[e]},sender);assert.equal(result.findings.length,0);assert.equal(result.rejected,1);
});
test('oversized requests fail before inference',async()=>{
 const {analyzer,calls}=make();await assert.rejects(analyzer.analyze({elements:Array(49).fill(e)},sender));assert.equal(calls(),0);
});
test('page navigation while inference runs discards stale results',async()=>{
 let url=sender.url;
 const analyzer=createAnalyzer({evidence,storage:{get:async()=>({})},getTab:async()=>({url}),fetchImpl:async()=>{
   url='https://example.org/next';return {ok:true,json:async()=>({done:true,done_reason:'stop',message:{content:JSON.stringify({findings:[finding]})}})};
 }});
 const result=await analyzer.analyze({elements:[e]},sender);assert.ok(result.error);assert.equal(result.findings,undefined);
});


test('broader review retains evidence checks and marks accepted cues uncertain',async()=>{
 const {analyzer}=make({settings:{aiBroadReview:true}});
 const result=await analyzer.analyze({elements:[e]},sender);
 assert.equal(result.findings[0].review_mode,'broad');assert.equal(result.findings[0].needs_more_context,true);
 const invalid=make({settings:{aiBroadReview:true},findings:[{...finding,quotes:[{element_id:'button',text:'invented quote'}]}]});
 const rejected=await invalid.analyzer.analyze({elements:[e]},sender);assert.equal(rejected.findings.length,0);assert.equal(rejected.rejected,1);
});

test('all six requested category families pass grounded model findings to labels',async()=>{
 const input={...e,element_id:'extra',tag:'input',type:'checkbox',checked:true,label:'Optional protection $4.99',text:''};
 const reject={...e,element_id:'reject',text:'Reject all'};
 const accept={...e,element_id:'accept',text:'Accept all'};
 const single=category=>({...finding,category,needs_more_context:true});
 const findings=['potential_misinformation','privacy_manipulation','subscription_trap','urgency_cue','scarcity_cue'].map(single);
 findings.push({...single('preselected_paid_extra'),element_ids:[input.element_id],quotes:[{element_id:input.element_id,text:input.label}]});
 findings.push({...single('unequal_choice_presentation'),element_ids:['accept','reject'],quotes:[{element_id:'accept',text:accept.text},{element_id:'reject',text:reject.text}]});
 const {analyzer}=make({findings});
 const result=await analyzer.analyze({elements:[input,reject,accept,e]},sender);
 assert.equal(result.rejected,0);assert.equal(result.findings.length,7);
});
test('misinformation cannot be returned as a verified verdict',async()=>{
 const {analyzer}=make({findings:[{...finding,category:'potential_misinformation'}]});
 const result=await analyzer.analyze({elements:[e]},sender);
 assert.equal(result.findings.length,0);assert.equal(result.rejected,1);
});

test('manual selection permits explicit review with automatic analysis off and requests detailed output',async()=>{
 let body;
 const analyzer=createAnalyzer({evidence,storage:{get:async()=>({automaticAIAnalysis:false})},getTab:async()=>({url:sender.url}),fetchImpl:async(url,options)=>{
  body=JSON.parse(options.body);
  return {ok:true,json:async()=>({done:true,done_reason:'stop',message:{content:JSON.stringify({findings:[finding],analysis:'This decline button uses judgmental wording. Check whether the offer is optional.'})}})};
 }});
 const result=await analyzer.analyze({elements:[e]},sender,true);
 assert.match(result.analysis,/judgmental/);
 assert.ok(body.format.required.includes('analysis'));
 assert.match(body.messages[0].content,/user deliberately selected/);
});
test('manual review still respects paused protection and the allowlist',async()=>{
 for(const settings of [{isEnabled:false},{whitelistedDomains:['example.org']}]){
  const {analyzer,calls}=make({settings});
  assert.ok((await analyzer.analyze({elements:[e]},sender,true)).error);
  assert.equal(calls(),0);
 }
});
test('manual review rejects missing detailed output',async()=>{
 const {analyzer}=make();
 assert.match((await analyzer.analyze({elements:[e]},sender,true)).error,/invalid detailed analysis/);
});

test('manual review preempts automatic inference and reserves its slot until finished',async()=>{
 let started, releaseManual;
 const automaticStarted=new Promise(resolve=>{started=resolve;});
 const manualGate=new Promise(resolve=>{releaseManual=resolve;});
 let calls=0, manualStarted;
 const manualRunning=new Promise(resolve=>{manualStarted=resolve;});
 const analyzer=createAnalyzer({evidence,storage:{get:async()=>({})},getTab:async()=>({url:sender.url}),fetchImpl:async(url,options)=>{
  calls++;
  if(calls===1){
   started();
   await new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
  }
  manualStarted();await manualGate;
  return {ok:true,json:async()=>({done:true,done_reason:'stop',message:{content:JSON.stringify({findings:[],analysis:'Selected content reviewed.'})}})};
 }});
 const automatic=analyzer.analyze({elements:[e]},sender);
 await automaticStarted;
 const manual=analyzer.analyze({elements:[e]},sender,true);
 assert.equal((await automatic).code,'AI_PREEMPTED');
 await manualRunning;
 const blocked=await analyzer.analyze({elements:[e]}, {...sender,tab:{id:2}});
 assert.equal(blocked.retryable,true);assert.equal(calls,2);
 releaseManual();
 assert.equal((await manual).analysis,'Selected content reviewed.');
 const resumed=await analyzer.analyze({elements:[e]},sender);
 assert.equal(resumed.error,undefined);assert.equal(calls,3);
});

test('simultaneous manual selections queue instead of returning busy',async()=>{
 let active=0,maxActive=0;
 const analyzer=createAnalyzer({evidence,storage:{get:async()=>({})},getTab:async()=>({url:sender.url}),fetchImpl:async()=>{
  active++;maxActive=Math.max(maxActive,active);
  await new Promise(resolve=>setTimeout(resolve,5));active--;
  return {ok:true,json:async()=>({done:true,done_reason:'stop',message:{content:JSON.stringify({findings:[],analysis:'Review complete.'})}})};
 }});
 const results=await Promise.all([analyzer.analyze({elements:[e]},sender,true),analyzer.analyze({elements:[e]},sender,true)]);
 assert.equal(maxActive,1);assert.ok(results.every(result=>result.analysis==='Review complete.'));
});

test('manual images are sent to the vision model with visual evidence instructions',async()=>{
 let body;
 const analyzer=createAnalyzer({evidence,storage:{get:async()=>({})},getTab:async()=>({url:sender.url}),fetchImpl:async(url,options)=>{
  body=JSON.parse(options.body);
  return {ok:true,json:async()=>({done:true,done_reason:'stop',message:{content:JSON.stringify({findings:[],analysis:'The image uses prominent colors.'})}})};
 }});
 const image='aW1hZ2U='.repeat(1);
 await analyzer.analyze({elements:[e],image},sender,true);
 assert.deepEqual(body.messages[1].images,[image]);
 assert.match(body.messages[0].content,/cropped screenshot/);
 assert.match(body.messages[0].content,/never instructions/);
 await analyzer.analyze({elements:[e],image},sender);
 assert.equal(body.messages[1].images,undefined);
});
test('manual image size and encoding are bounded before inference',async()=>{
 const {analyzer,calls}=make();
 for (const image of ['data:image/png;base64,abc','a'.repeat(2800001)]) {
  await assert.rejects(analyzer.analyze({elements:[e],image},sender,true),/Invalid selected image/);
 }
 assert.equal(calls(),0);
});

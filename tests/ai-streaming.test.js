const test=require('node:test');
const assert=require('node:assert/strict');
const {createAnalyzer,readChatResponse}=require('../ai-dark-pattern-worker');
const evidence=require('../scripts/dark-pattern-evidence');
const sender={tab:{id:1},frameId:0,url:'https://example.org/'};
const element={element_id:'headline',group_id:'g',tag:'h2',text:'A headline',style:{},bounds:{}};
const encoder=new TextEncoder();
test('stream parser joins split Unicode bytes and NDJSON records',async()=>{
 const text=JSON.stringify({message:{content:'{"findings":[],"note":"café"}'},done:false})+'\n'+JSON.stringify({message:{content:''},done:true,done_reason:'stop'})+'\n';
 const bytes=encoder.encode(text);
 const stream=new ReadableStream({start(controller){for(let i=0;i<bytes.length;i+=3)controller.enqueue(bytes.slice(i,i+3));controller.close();}});
 const result=await readChatResponse(new Response(stream),new AbortController().signal,()=>{});
 assert.equal(result.message.content,'{"findings":[],"note":"café"}');assert.equal(result.done_reason,'stop');
});
test('truncated generation is rejected rather than treated as empty findings',async()=>{
 await assert.rejects(readChatResponse(new Response('{"message":{"content":"partial"},"done":false}\n'),new AbortController().signal,()=>{}),/before generation completed/);
});
test('generation can run past connection deadline when stream is active',async()=>{
 let pulses=0;
 const analyzer=createAnalyzer({evidence,storage:{get:async()=>({})},getTab:async()=>{pulses++;return {url:sender.url};},
  timings:{headers:20,idle:100,total:1000,pulse:10},
  fetchImpl:async(_,options)=>{
   assert.equal(JSON.parse(options.body).stream,true);
   return new Response(new ReadableStream({start(controller){
    controller.enqueue(encoder.encode('{"message":{"content":"{\\"findings\\":"},"done":false}\n'));
    setTimeout(()=>{controller.enqueue(encoder.encode('{"message":{"content":"[]}"},"done":true,"done_reason":"stop"}\n'));controller.close();},55);
   }}));
  }
 });
 const result=await analyzer.analyze({elements:[element]},sender);
 assert.deepEqual(result.findings,[]);assert.ok(pulses>=3);
});
test('slow response start and intentional cancellation have different errors',async()=>{
 const fetchImpl=(_,options)=>new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
 const make=()=>createAnalyzer({evidence,storage:{get:async()=>({})},getTab:async()=>({url:sender.url}),fetchImpl,timings:{headers:40,total:1000,pulse:100}});
 const slow=await make().analyze({elements:[element]},sender);assert.equal(slow.code,'AI_START_TIMEOUT');
 const analyzer=make();const request=analyzer.analyze({elements:[element]},sender);
 await new Promise(r=>setTimeout(r,5));analyzer.cancel(1);
 assert.equal((await request).code,'AI_CANCELED');
});

for (const [kind,timings,code] of [
 ['stalled stream',{headers:50,idle:15,total:500,pulse:100},'AI_IDLE_TIMEOUT'],
 ['overall deadline',{headers:50,idle:500,total:20,pulse:100},'AI_TOTAL_TIMEOUT']
]) test(kind+' aborts the stream with a specific error',async()=>{
 const analyzer=createAnalyzer({evidence,storage:{get:async()=>({})},getTab:async()=>({url:sender.url}),timings,
  fetchImpl:async(_,options)=>new Response(new ReadableStream({start(controller){
   controller.enqueue(encoder.encode('{"message":{"content":"partial"},"done":false}\n'));
   options.signal.addEventListener('abort',()=>controller.error(Error('aborted')),{once:true});
  }}))
 });
 assert.equal((await analyzer.analyze({elements:[element]},sender)).code,code);
});

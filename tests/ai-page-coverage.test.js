const test=require('node:test');
const assert=require('node:assert/strict');
const {splitText,CoverageCache}=require('../ai-page-coverage');
const e={element_id:'a',text:'An unchanged headline',group_id:'g',style:{font_size:'16px'},bounds:{width:300,height:50}};
test('long text is covered through the final sentence without losing characters',()=>{
 const text='x'.repeat(1700)+' Final claim: guaranteed profits.';
 const chunks=splitText(text);
 assert.ok(chunks.length>3);assert.ok(chunks.every(c=>c.length<=500));
 assert.ok(chunks.at(-1).endsWith('guaranteed profits.'));
 const plain='x'.repeat(1700);assert.equal(splitText(plain).join('').replace(/x/g,'').length,0);
 const intervals=splitText(plain);assert.equal(intervals.slice(0,-1).reduce((n,c)=>n+c.length-60,0)+intervals.at(-1).length,plain.length);
});
test('element cache survives rebatching and ignores page position',()=>{
 const cache=new CoverageCache();cache.mark([e],'standard','done');
 assert.equal(cache.state({...e,x:9000},'standard'),'done');
 const newBatch=[{element_id:'new',text:'Another heading'},e];
 assert.deepEqual(newBatch.filter(n=>!cache.state(n,'standard')).map(n=>n.element_id),['new']);
});
test('text, checkbox, styles, and mode changes require fresh analysis',()=>{
 const cache=new CoverageCache();cache.mark([e],'standard','done');
 for(const changed of [{...e,text:'New wording'},{...e,checked:true},{...e,style:{font_size:'12px'}}])assert.equal(cache.state(changed,'standard'),null);
 assert.equal(cache.state(e,'broad'),null);
});
test('retry clears failed work without clearing completed coverage',()=>{
 const cache=new CoverageCache(),failed={...e,element_id:'failed'};
 cache.mark([e],'standard','done');cache.mark([failed],'standard','failed');cache.retry();
 assert.equal(cache.state(e,'standard'),'done');assert.equal(cache.state(failed,'standard'),null);
});

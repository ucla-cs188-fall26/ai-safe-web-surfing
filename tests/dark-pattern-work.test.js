const test = require('node:test');
const assert = require('node:assert/strict');
const { planBatches, mapConcurrent } = require('../scripts/dark-pattern-work');
test('batching retains all eligible elements and group boundaries', () => {
  const elements = Array.from({length: 81}, (_, i) => ({group_id: `g${i}`, element_id: `e${i}`, tag:'button'}));
  const batches = planBatches(elements);
  assert.equal(batches.length,11);
  assert.deepEqual(batches.flat().flatMap(g=>g.elements),elements);
});
test('batching honors size limits without splitting a decision group', () => {
  const groups = ['a','a','b','b'].map((group_id,i)=>({group_id,tag:'button',element_id:String(i)}));
  assert.equal(planBatches(groups,{maxElements:3}).length,2);
  assert.equal(planBatches(groups,{maxCharacters:1}).length,2);
});
test('workers respect concurrency and return results in input order', async () => {
  let active=0,peak=0;
  const output = await mapConcurrent([20,1,5,1],2,async (delay,i)=>{
    peak=Math.max(peak,++active);await new Promise(r=>setTimeout(r,delay));active--;return i;
  });
  assert.equal(peak,2);assert.equal(active,0);assert.deepEqual(output,[0,1,2,3]);
});
test('worker errors stop new work and wait for active requests', async () => {
  let active=0,started=0;
  await assert.rejects(mapConcurrent([0,1,2,3],2,async (_,i)=>{
    started++;if(i===0)throw Error('failure');active++;await new Promise(r=>setTimeout(r,10));active--;
  }),/failure/);
  assert.ok(started<=2);assert.equal(active,0);
});

test('standalone headlines are eligible without interactive controls',()=>{
  assert.equal(planBatches([{element_id:'headline',group_id:'article',tag:'h4',text:'An article headline'}]).length,1);
});

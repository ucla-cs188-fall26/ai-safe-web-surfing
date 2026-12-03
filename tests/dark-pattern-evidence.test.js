const test = require('node:test');
const assert = require('node:assert/strict');
const { validateFinding, ruleCandidates } = require('../scripts/dark-pattern-evidence');
const button = (id, text, group = 'privacy', size = 16, width = 180, background = 'blue') => ({ element_id: id, tag: 'button', text, group_id: group, style: {font_size: `${size}px`, background_color: background}, bounds: {width, height: 50} });
const accept = button('accept', 'Accept all');
const reject = button('reject', 'Reject all', 'privacy', 12, 60, 'transparent');
const finding = (category, elements) => ({category, element_ids: elements.map(e => e.element_id), quotes: elements.map(e => ({element_id:e.element_id,text:e.text || e.label})), explanation:'Review this choice', needs_more_context:false});
test('rejects a real ID whose quoted evidence belongs to another element', () => {
  const f = finding('confirmshaming', [reject]); f.quotes[0].text = 'No thanks, I hate savings';
  assert.ok(validateFinding(f, [reject]).length);
});
test('rejects prices presented as competing choices and choices across sections', () => {
  const price = {...accept, tag:'p', text:'$49'};
  assert.ok(validateFinding(finding('unequal_choice_presentation', [price,reject]), [price,reject]).length);
  const elsewhere = {...reject,group_id:'other'};
  assert.ok(validateFinding(finding('unequal_choice_presentation', [accept,elsewhere]), [accept,elsewhere]).length);
});
test('paid finding must identify checked input, not its label', () => {
  const input = {element_id:'extra',tag:'input',type:'checkbox',checked:true,label:'Protection $4.99',group_id:'checkout',initial_capture:true};
  assert.equal(validateFinding(finding('preselected_paid_extra',[input]),[input]).length,0);
  const label = {...input,tag:'label'};
  assert.ok(validateFinding(finding('preselected_paid_extra',[label]),[label]).length);
  assert.equal(ruleCandidates([{...input,checked:false}]).length,0);
});
test('visual rules identify substantial differences and leave balanced controls alone', () => {
  assert.equal(ruleCandidates([accept,reject]).length,1);
  assert.equal(ruleCandidates([accept,button('reject','Reject all')]).length,0);
});

test('language cues cover clickbait, extraordinary promises, urgency, scarcity, and social pressure', () => {
  const texts = ["You won't believe what happens next", 'Shocking discovery!!', 'Guaranteed profits', 'Act now', 'Only 2 remaining', '18 people are viewing this offer'];
  const elements = texts.map((text,i)=>({element_id:`text-${i}`,tag:'h2',text,group_id:`group-${i}`}));
  const candidates = ruleCandidates(elements);
  for(const category of ['clickbait','sensationalism','extraordinary_claim','urgency_cue','scarcity_cue','social_proof_pressure']) assert.ok(candidates.some(f=>f.category===category),category);
  for(const f of candidates) { assert.equal(f.needs_more_context,true);assert.deepEqual(validateFinding(f,elements),[]); }
});
test('ordinary headlines and factual popularity counts are not language rule findings',()=>{
  assert.deepEqual(ruleCandidates([{element_id:'news',tag:'h2',text:'City council approves transit budget',group_id:'news'},{element_id:'reviews',tag:'p',text:'Rated 4.5 stars by 300 customers',group_id:'shop'}]),[]);
});
test('consent requires a checked consent-related input and language cues require contextual review',()=>{
  const input={element_id:'consent',tag:'input',type:'checkbox',checked:true,label:'Send me promotional emails',group_id:'form'};
  assert.ok(ruleCandidates([input]).some(f=>f.category==='preselected_consent'));
  assert.deepEqual(ruleCandidates([{...input,checked:false}]),[]);
  assert.ok(validateFinding(finding('preselected_consent',[{...input,tag:'label'}]),[{...input,tag:'label'}]).length);
  const headline={element_id:'claim',tag:'h2',text:'Guaranteed profits'};
  assert.ok(validateFinding(finding('extraordinary_claim',[headline]),[headline]).length);
});

test('new review categories require uncertainty and exact evidence',()=>{
  const claim={element_id:'claim',group_id:'article',tag:'p',text:'This pill cures every disease overnight.'};
  for(const category of ['potential_misinformation','privacy_manipulation','subscription_trap']){
    const f=finding(category,[claim]);
    assert.ok(validateFinding(f,[claim]).length);
    f.needs_more_context=true;
    assert.deepEqual(validateFinding(f,[claim]),[]);
    f.quotes[0].text='Invented evidence';
    assert.ok(validateFinding(f,[claim]).length);
  }
  assert.equal(require('../scripts/dark-pattern-evidence').categoryTitle('potential_misinformation'),'Claim needs verification');
});

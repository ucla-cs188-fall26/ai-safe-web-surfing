/* AI starts independently of label visibility. Findings stay in this page's memory. */
(() => {
  if (window !== window.top || !/^https?:$/.test(location.protocol)) return;
  let settings={},host,root,panel,status,list,observer,timer=null,busy=false,epoch=0,currentURL=location.href,error='',retryCount=0;
  const {splitText,fingerprint,CoverageCache}=globalThis.ShieldAICoverage;
  let sequence=0,groupSequence=0,rejected=0,batchesUsed=0,batchBudget=30,includeOffscreen=false,inventory=[],mode='standard';
  const nodeVersions=new WeakMap();
  const ids=new WeakMap(),groups=new WeakMap(),nodes=new Map(),snapshots=new Map(),cache=new CoverageCache(),findings=new Map();
  const allowed=()=>settings.isEnabled!==false && !(settings.whitelistedDomains||[]).includes(location.hostname);
  const automatic=()=>allowed() && settings.automaticAIAnalysis!==false;
  const show=()=>allowed() && settings.darkPatternDetection!==false;
  const title=s=>globalThis.ShieldPatternEvidence?.categoryTitle(s)||s.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim();
  const labelText=n=>norm(n.innerText || (n.labels ? [...n.labels].map(l=>l.innerText).join(' ') : '') || n.getAttribute('aria-label'));
  function element(tag,text,parent) {const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;}
  function makeUI(){
    if(host?.isConnected)return;
    host=document.createElement('div');host.id='shield-ai-labels';host.style.cssText='all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
    root=host.attachShadow({mode:'open'});
    element('style',`:host{color-scheme:light}button,aside{font:14px/1.5 system-ui;color:#172337;pointer-events:auto}button{cursor:pointer}button:focus-visible{outline:3px solid #2563eb;outline-offset:3px}.highlight{position:fixed;box-sizing:border-box;border:2px solid #dc2626;pointer-events:none}.labels{position:absolute;left:-2px;display:flex;gap:4px;transform:translateY(-50%);pointer-events:none}.badge{flex-shrink:0;max-width:210px;background:#fff1f2;color:#991b1b;border:1px solid #dc2626;border-radius:7px;padding:3px 8px;box-shadow:0 2px 6px #0003;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}aside{position:fixed;bottom:16px;right:16px;width:min(360px,calc(100vw - 32px));max-height:42vh;overflow:auto;background:white;border:2px solid #9d5a00;border-radius:12px;padding:14px;box-shadow:0 4px 24px #0003}p{margin:8px 0}strong{display:block}details{margin-top:10px}summary{cursor:pointer}blockquote{margin:8px 0;padding-left:10px;border-left:3px solid #9d5a00}#status{font-size:13px}#dismiss{float:right}`,root);
    list=element('div','',root);panel=element('aside','',root);panel.setAttribute('aria-label','ShieldBlock AI page labels');
    const close=element('button','Hide labels',panel);close.id='dismiss';close.onclick=()=>chrome.storage.local.set({darkPatternDetection:false});
    element('strong','ShieldBlock · Local AI',panel);status=element('p','Waiting for analysis…',panel);status.id='status';status.setAttribute('role','status');
    const retry=element('button','Retry analysis',panel);retry.id='retry';retry.onclick=()=>{error='';retryCount=0;cache.retry();schedule();render();};
    const more=element('button','Analyze more of this page',panel);more.id='analyze-more';more.onclick=()=>{batchBudget+=30;includeOffscreen=true;error='';retryCount=0;cache.retry();schedule();render();};
    const broadLabel=element('label','',panel);broadLabel.style.display='block';
    const broad=element('input','',broadLabel);broad.type='checkbox';broad.id='broad-review';broad.checked=settings.aiBroadReview===true;
    broad.addEventListener('change',()=>chrome.storage.local.set({aiBroadReview:broad.checked}));
    element('span',' Broader review (includes uncertain cues)',broadLabel);
    const info=element('p','AI suggestions need review. The visibility switch does not stop background analysis.',panel);info.style.fontSize='12px';
    element('div','',panel).id='explanation';
    document.body.append(host);
  }
  function explain(f){
    const box=root.getElementById('explanation');box.replaceChildren();
    element('strong',title(f.category),box);for(const q of f.quotes)element('blockquote',q.text,box);
    if(f.category==='potential_misinformation')element('p','Unverified claim: no external fact-check or source verification has been performed. This label does not establish that the claim is false.',box);
    element('p',f.explanation,box);if(f.review_mode==='broad')element('p','Broader review: possible cue, not a confirmed deceptive design.',box);if(f.needs_more_context)element('p','Additional context needed.',box);
  }
  function render(){
    if(!document.body)return;makeUI();host.hidden=!show();host.style.display=show()?'block':'none';if(!show())return;
    const checked=inventory.filter(e=>cache.state(e,mode)==='done').length;
    const pending=inventory.length-checked;
    const phase=busy?'Analyzing… ':!automatic()?'Analysis paused. ':batchesUsed>=batchBudget?'Batch limit reached. ':pending?'Waiting for more content or analysis. ':'Current content checked. ';
    status.textContent=error || `${phase}${findings.size} AI suggestions · ${checked}/${inventory.length} loaded passages checked · ${pending} not checked · ${rejected} unsupported outputs rejected · ${batchesUsed}/${batchBudget} batches. Scroll for nearby content, or choose Analyze more for all currently loaded content.`;
    root.getElementById('retry').hidden=!error || !automatic();
    root.getElementById('analyze-more').disabled=busy||!automatic();
    root.getElementById('broad-review').checked=settings.aiBroadReview===true;
    list.replaceChildren();let drawn=0;const highlighted=new Map();
    for(const f of findings.values()){
      const targets=f.element_ids.map(id=>nodes.get(id));
      if(targets.some(n=>!n?.isConnected))continue;
      if(!f.quotes.every(q=>norm(labelText(nodes.get(q.element_id))).includes(norm(q.text))))continue;
      if(targets.some(n=>n.matches('input[type=checkbox],input[type=radio]')&&n.checked!==snapshots.get(f.element_ids[targets.indexOf(n)])?.checked))continue;
      for(const node of targets){
        const r=node.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)continue;
        if(drawn++>=60)break;
        let labels=highlighted.get(node);
        if(!labels){
          const outline=element('div','',list);outline.className='highlight';
          Object.assign(outline.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'});
          labels=element('div','',outline);labels.className='labels';
          // Keep the label on the top border, moving it into view near viewport edges.
          labels.style.top=Math.max(-2,14-r.top)+'px';
          labels.style.left=Math.max(-2,4-r.left)+'px';
          highlighted.set(node,labels);
        }
        const badge=element('button',title(f.category)+(f.review_mode==='broad'?' · Possible cue':' · AI'),labels);badge.className='badge';badge.type='button';badge.title=f.explanation;
        badge.style.maxWidth=Math.max(40,Math.min(210,innerWidth-Math.max(4,r.left)-4))+'px';
        badge.onclick=()=>explain(f);
      }
    }
  }
  function collect(){
    const candidates=document.querySelectorAll('h1,h2,h3,h4,h5,h6,p,a,button,label,input[type="checkbox"],input[type="radio"]');
    const groupMap=new Map();const nearby=new Set();inventory=[];
    for(const [id,n]of nodes)if(!n.isConnected){nodes.delete(id);snapshots.delete(id);cache.forget(id);for(const [key,f]of findings)if(f.element_ids.includes(id))findings.delete(key);}
    for(const n of candidates){
      if(n===host||n.closest('#shield-ai-labels,[contenteditable],textarea,[hidden],[aria-hidden="true"]'))continue;
      const r=n.getBoundingClientRect();if(!r.width||!r.height)continue;
      const s=getComputedStyle(n);if(s.visibility==='hidden'||s.display==='none'||s.opacity==='0')continue;
      const text=labelText(n);if(!text)continue;
      if(!ids.has(n))ids.set(n,'ai-'+(++sequence));const base=ids.get(n);
      const container=n.closest('[role="dialog"],dialog,form,section,article,fieldset')||document.body;
      if(!groups.has(container))groups.set(container,'group-'+(++groupSequence));const group_id=groups.get(container);
      const common={group_id,tag:n.tagName.toLowerCase(),type:n.type||null,checked:n.matches('input[type="checkbox"],input[type="radio"]')?n.checked:null,
        bounds:{width:Math.round(r.width),height:Math.round(r.height)},style:{font_size:s.fontSize,font_weight:s.fontWeight,color:s.color,background_color:s.backgroundColor,text_decoration:s.textDecorationLine}};
      const signature=JSON.stringify([text,common]);const previous=nodeVersions.get(n);
      if(previous&&previous.signature!==signature)for(const id of previous.partIds){
        nodes.delete(id);snapshots.delete(id);cache.forget(id);for(const [key,f]of findings)if(f.element_ids.includes(id))findings.delete(key);
      }
      const partIds=[];
      for(const [index,part]of splitText(text).entries()){
        const id=base+'-part-'+index;partIds.push(id);nodes.set(id,n);
        const e={element_id:id,...common,text:n.tagName==='INPUT'?'':part,label:n.tagName==='INPUT'?part:''};
        snapshots.set(id,e);inventory.push(e);
        if(r.bottom>=-innerHeight&&r.top<=innerHeight*2)nearby.add(id);
        if(!cache.state(e,mode)&&(includeOffscreen||nearby.has(id))){if(!groupMap.has(group_id))groupMap.set(group_id,[]);groupMap.get(group_id).push(e);}
      }
      nodeVersions.set(n,{signature,partIds});
    }
    // Prioritize current and adjacent viewports even when reviewing all loaded content.
    const ordered=[...groupMap.values()].sort((a,b)=>Number(b.some(e=>nearby.has(e.element_id)))-Number(a.some(e=>nearby.has(e.element_id))));
    const batches=[];let batch=[];
    for(const members of ordered)for(let i=0;i<members.length;i+=6){
      const chunk=members.slice(i,i+6);if(batch.length&&(batch.length+chunk.length>12||JSON.stringify([...batch,...chunk]).length>10000)){batches.push(batch);batch=[];}
      batch.push(...chunk);
    }
    if(batch.length)batches.push(batch);return batches;
  }
  function fresh(e){
    const n=nodes.get(e.element_id);if(!n?.isConnected)return false;
    const current=labelText(n);const r=n.getBoundingClientRect(),s=getComputedStyle(n);
    return norm(current).includes(norm(e.text||e.label))&&(!n.matches('input[type=checkbox],input[type=radio]')||n.checked===e.checked)
      && Math.round(r.width)===e.bounds.width&&s.fontSize===e.style.font_size&&s.backgroundColor===e.style.background_color;
  }
  function resetNavigation(){
    if(currentURL===location.href)return;currentURL=location.href;epoch++;cache.clear();findings.clear();nodes.clear();snapshots.clear();batchesUsed=0;batchBudget=30;inventory=[];includeOffscreen=false;rejected=0;error='';retryCount=0;
    chrome.runtime.sendMessage({action:'CANCEL_AI_PATTERNS'}).catch(()=>{});
  }
  async function scan(){
    timer=null;resetNavigation();if(!automatic()||busy||!document.body)return;
    const batches=collect();const work=batches[0]?{elements:batches[0]}:null;
    if(!work||batchesUsed>=batchBudget){render();return;}
    const generation=epoch,requestMode=mode;busy=true;batchesUsed++;cache.mark(work.elements,requestMode,'pending');render();
    try{
      const result=await chrome.runtime.sendMessage({action:'ANALYZE_AI_PATTERNS',payload:{elements:work.elements}});
      if(generation!==epoch||currentURL!==location.href)return;
      if(result?.error){
        if(result.retryable){for(const e of work.elements)cache.forget(e.element_id);batchesUsed--;if(timer!==null)clearTimeout(timer);timer=setTimeout(()=>{timer=null;scan();},3000);}
        else {cache.mark(work.elements,requestMode,'failed');error=result.error;}
      }else{
        retryCount=0;const current=work.elements.filter(fresh);cache.mark(current,requestMode,'done');for(const e of work.elements)if(!current.includes(e))cache.forget(e.element_id);rejected+=result?.rejected||0;
        for(const f of result?.findings||[]){
          if(!f.element_ids?.every(id=>work.elements.some(e=>e.element_id===id&&fresh(e))))continue;
          findings.set(f.category+':'+[...f.element_ids].sort().join(','),f);
        }
      }
    }catch{cache.mark(work.elements,requestMode,'failed');error='Extension connection lost. Reload this page after reloading the extension.';}
    finally{busy=false;render();if(!error)schedule();}
  }
  function schedule(){if(timer===null&&automatic()&&!error)timer=setTimeout(scan,700);}
  function applySettings(){
    const nextMode=settings.aiBroadReview===true?'broad':'standard';
    if(nextMode!==mode){mode=nextMode;epoch++;cache.clear();findings.clear();error='';batchesUsed=0;batchBudget=30;chrome.runtime.sendMessage({action:'CANCEL_AI_PATTERNS'}).catch(()=>{});}
    if(!automatic()){epoch++;clearTimeout(timer);timer=null;cache.release();chrome.runtime.sendMessage({action:'CANCEL_AI_PATTERNS'}).catch(()=>{});}
    render();schedule();
  }
  async function start(){
    settings=await chrome.storage.local.get(['isEnabled','darkPatternDetection','automaticAIAnalysis','aiBroadReview','whitelistedDomains']);
    chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;for(const key of ['isEnabled','darkPatternDetection','automaticAIAnalysis','aiBroadReview','whitelistedDomains'])if(changes[key])settings[key]=changes[key].newValue;applySettings();});
    observer=new MutationObserver(records=>{if(records.every(r=>r.target===host))return;schedule();});observer.observe(document.body,{childList:true,subtree:true,characterData:true});
    let frame=0;const reposition=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;render();schedule();});};
    document.addEventListener('change',()=>{collect();render();schedule();},true);
    addEventListener('scroll',reposition,{passive:true});addEventListener('resize',reposition);addEventListener('popstate',()=>{resetNavigation();render();schedule();});
    addEventListener('pagehide',()=>{epoch++;clearTimeout(timer);observer.disconnect();chrome.runtime.sendMessage({action:'CANCEL_AI_PATTERNS'}).catch(()=>{});});
    applySettings();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>start().catch(()=>{}),{once:true});else start().catch(()=>{});
})();

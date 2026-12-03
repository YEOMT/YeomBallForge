import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createGameServer} from '../apps/server/index.js';
import {stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {sourceFingerprint} from './source-fingerprint.mjs';

const out=process.env.FINISHER_SCENES_OUT||'docs/evidence-v2.4/combat-finishers',sha=x=>createHash('sha256').update(x).digest('hex');
await fs.mkdir(out,{recursive:true});
const report={startedAt:new Date().toISOString(),sourceBefore:await sourceFingerprint('.'),scope:'Six Lv20 finishers from actual shared-engine events. Paired finisher off/on retain the same domain and use the same disclosed legal prior states, positions and resources; only finisher permission differs. Warning/resolve snapshots are captured at the same authoritative tick, with no forced successful hits, damage or maxHP changes. This is not a natural activation-rate or human usability study.',cases:[],errors:[],missing:[]};
const legacy=await import('./domain-v24-fixtures-finishers.mjs'),heroes=await import('./domain-v24-finisher-fixtures-heroes.mjs');
const legacyIds=['portal','seed','rewind'],ids=[...legacyIds,'bubble_crafter','thread_puppet','ember_pact'],scenarios=[];
const isFinal=(id,e)=>{
 if(legacyIds.includes(id))return e.type==='domain-action'&&(id==='seed'?Boolean(e.reusedObjectId):e.finisherKind===(id==='portal'?'mythic-exit-cross':'mythic-rewind-echo'));
 return ['domain-finisher-warning','domain-finisher-resolve'].includes(e.type);
};
for(const id of ids){
 const factory=legacyIds.includes(id)?legacy.createLegacyFinisherFixture:heroes.createHeroFinisherFixture;
 const on=factory(id,{level:20,enabled:true}),off=factory(id,{level:20,enabled:false}),owner=on.balls[0].id;
 const initial=a=>a.balls.map(b=>({classId:b.classId,level:b.level,hp:b.hp,maxHp:b.maxHp,x:b.x,y:b.y,angle:b.angle,vx:b.vx,vy:b.vy,resource:b.hero?.resource,stage:b.hero?.stage,next:b.hero?.next}));
 assert.deepEqual(initial(on),initial(off),'Different initial state '+id);assert.equal(on.balls[0].level,19);
 const initialState=initial(on),objects=a=>a.objects.map(o=>({id:o.id,kind:o.kind,x:o.x,y:o.y,rootAttackId:o.rootAttackId,born:o.born,expires:o.expires,hp:o.hp})),initialObjects=objects(on);assert.deepEqual(initialObjects,objects(off));
 const frames={on:[arenaSnapshot(on)],off:[arenaSnapshot(off)]},events=[],selected={};let seq=0;
 for(let tick=1;tick<=600;tick++){
  if(!on.done)stepArena(on);if(!off.done)stepArena(off);const current=arenaSnapshot(on);frames.on.push(current);frames.off.push(arenaSnapshot(off));
  const fresh=on.events.filter(e=>e.seq>seq&&e.sourceId===owner);seq=on.seq;events.push(...fresh);
  for(const e of fresh){if(isFinal(id,e)){if((e.action==='warning'||e.type==='domain-finisher-warning')&&!selected.warning)selected.warning={index:tick,tick:current.tick};if((e.action==='resolve'||e.type==='domain-finisher-resolve')&&!selected.resolve)selected.resolve={index:tick,tick:current.tick};}}
 }
 const phases=Object.entries(selected).map(([phase,{index,tick}])=>({phase,tick,on:{previous:frames.on[index-1],current:frames.on[index]},off:{previous:frames.off[index-1],current:frames.off[index]}}));
 for(const p of phases){assert.equal(p.on.current.tick,p.tick);assert.equal(p.off.current.tick,p.tick,'Counterfactual ended before paired snapshot '+id);}
 for(const phase of ['warning','resolve'])if(!selected[phase])report.missing.push({id,phase});
 const finalEvents=events.filter(e=>isFinal(id,e)),finalRoots=new Set(finalEvents.map(e=>e.rootAttackId)),domainHits=events.filter(e=>e.type==='hit'&&e.domainId&&e.damage>0).map(e=>({tick:e.tick,kind:e.kind,damage:e.damage,domainId:e.domainId,rootAttackId:e.rootAttackId})),finisherPositiveHits=domainHits.filter(e=>finalRoots.has(e.rootAttackId));
 if(!finisherPositiveHits.length)report.missing.push({id,phase:'positive hit with the actual finisher root'});
 scenarios.push({id,owner,level:20,initial:initialState,initialObjects,setup:on.demo?.setup||[],selected,domainHits,finisherPositiveHits,finalEvents,phases});
}
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),app=createGameServer({password:'v24-final-scenes',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});await page.goto('http://127.0.0.1:'+app.server.address().port);
 report.servedSource=[];for(const file of ['arena.js','domain-render.js','hero-render.js']){const actual=await page.evaluate(async file=>await(await fetch('/'+file)).text(),file),expected=await fs.readFile('public/'+file,'utf8');assert.equal(actual,expected,'Browser render source mismatch '+file);report.servedSource.push({file,sha256:sha(actual)});}
 for(const scenario of scenarios){
  const rendered=await page.evaluate(async s=>{
   const {ArenaView}=await import('/arena.js');window.finisherViews?.forEach(v=>v.destroy());window.finisherViews=[];
   document.body.innerHTML='<main style="width:1400px;margin:auto;padding:18px;background:#12202a;color:#e2e9e8;font:14px Segoe UI,sans-serif"><h1></h1><p id="scope"></p><ul id="setup"></ul><section id="grid" style="display:grid;grid-template-columns:1fr 1fr;gap:18px"></section></main>';
   document.querySelector('h1').textContent=s.id+' · Lv.20 · 실제 종결 OFF / ON';document.querySelector('#scope').textContent='동일 초기 조건·같은 tick. 사건은 공통 엔진에서 직접 발생. 준비 조건은 아래 공개하며 자연 발동률을 뜻하지 않음.';for(const text of s.setup){const li=document.createElement('li');li.textContent=text;document.querySelector('#setup').append(li);}
   const rows=[];
   for(const phase of s.phases)for(const mode of ['off','on']){
    const frames=phase[mode],card=document.createElement('article');card.style='border:1px solid #385067;border-radius:10px;padding:12px;background:#172938';const h=document.createElement('h2');h.style='font-size:17px;margin:0 0 8px';h.textContent=(phase.phase==='warning'?'실제 고정 예고':'실제 종결 해결')+' · '+mode.toUpperCase()+' · tick '+frames.current.tick;const canvas=document.createElement('canvas');canvas.style='display:block;width:100%;height:460px';card.append(h,canvas);document.querySelector('#grid').append(card);
    const view=new ArenaView(canvas,{skin:'hybrid',sound:false,music:false,shake:false});view.observer.disconnect();view.bounds=canvas.getBoundingClientRect();cancelAnimationFrame(view.frameId);view.update(frames.previous);view.frame(0);cancelAnimationFrame(view.frameId);view.update(frames.current);view.frame(50);cancelAnimationFrame(view.frameId);view.frame(75);cancelAnimationFrame(view.frameId);window.finisherViews.push(view);
    rows.push({phase:phase.phase,mode,tick:frames.current.tick,hp:frames.current.balls.map(b=>b.hp),objects:frames.current.objects.filter(o=>o.ownerId===s.owner).map(o=>({id:o.id,kind:o.kind,phase:o.phase,shape:o.shape,x:o.x,y:o.y,x2:o.x2,y2:o.y2,r:o.r,warning:o.warning,segments:o.segments,domainId:o.domainId,finisherKind:o.finisherKind,domainSeedFinisher:o.domainSeedFinisher}))});
   }if(!s.phases.length){const p=document.createElement('p');p.textContent='이 진단에서 종결 예고·해결이 관측되지 않음';document.querySelector('#grid').append(p);}await new Promise(r=>setTimeout(r,120));for(const view of window.finisherViews){view.frame(75);cancelAnimationFrame(view.frameId);}return rows;
  },scenario);
  const file=scenario.id+'-lv20-paired.png';await page.screenshot({path:path.join(out,file),fullPage:true});const{phases,...metadata}=scenario;report.cases.push({...metadata,file,rendered,snapshotPairs:phases.map(p=>({phase:p.phase,tick:p.tick,onSha256:sha(JSON.stringify(p.on)),offSha256:sha(JSON.stringify(p.off))}))});console.log(scenario.id,scenario.selected,'actual domain hits',scenario.domainHits.length);
 }assert.deepEqual(report.errors,[]);
}finally{await browser.close();await app.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore.sha256===report.sourceAfter.sha256;report.finishedAt=new Date().toISOString();report.status=report.sourceStable&&!report.errors.length&&!report.missing.length?'PASS':'FAIL';await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));}
assert.equal(report.sourceStable,true);assert.deepEqual(report.missing,[],'Actual finisher frames missing');console.log(JSON.stringify({status:report.status,cases:report.cases.length,sourceStable:report.sourceStable,errors:report.errors,out}));

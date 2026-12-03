import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {createGameServer} from '../apps/server/index.js';
import {stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {createDomainProfileFixture} from './domain-v24-fixtures.mjs';
import {sourceFingerprint} from './source-fingerprint.mjs';

// Supplemental paired diagnostic, separate from default codex scenarios. Both
// arms get exactly the same disclosed legal pose/resources/HP, never hit flags.
const out=process.env.PARTS_SCENES_OUT||'docs/evidence-v2.4/combat-parts',sha=x=>createHash('sha256').update(x).digest('hex');
await fs.mkdir(out,{recursive:true});
const report={startedAt:new Date().toISOString(),sourceBefore:await sourceFingerprint('.'),scope:'Supplemental actual shared-engine physical palm and scrap fixtures, domain on/off at the same ticks. Prior armor loss, HP and stationary targets are disclosed. No fake hit, damage, successful recovery or maxHP changes. This does not replace missing effects in default codex scenes or establish natural activation rates.',cases:[],errors:[]};
const scenarios=[];
for(const id of ['sand_regent','scrap_mech'])for(const level of [18,19,20]){
 const enabled=createDomainProfileFixture(id,level),disabled=createDomainProfileFixture(id,level,{enabled:false}),b=enabled.balls[0],owner=b.id;
 const identity=a=>a.balls.map(b=>({classId:b.classId,level:b.level,hp:b.hp,maxHp:b.maxHp,x:b.x,y:b.y,angle:b.angle,vx:b.vx,vy:b.vy,resource:b.hero?.resource,stage:b.hero?.stage,next:b.hero?.next}));
 assert.deepEqual(identity(enabled),identity(disabled),'Paired initial state mismatch');
 const initial=identity(enabled),frames={on:[arenaSnapshot(enabled)],off:[arenaSnapshot(disabled)]},events=[],selected={};let seq=0;
 for(let tick=1;tick<=600;tick++){
  if(!enabled.done)stepArena(enabled);if(!disabled.done)stepArena(disabled);
  const on=arenaSnapshot(enabled),off=arenaSnapshot(disabled);frames.on.push(on);frames.off.push(off);
  const fresh=enabled.events.filter(e=>e.seq>seq&&e.sourceId===owner);seq=enabled.seq;events.push(...fresh);
  const active=on.domain?.regions?.some(r=>r.ownerId===owner),physical=on.objects.filter(o=>o.ownerId===owner&&(id==='sand_regent'?o.kind==='hero-sand-hand':o.kind==='hero-scrap-blade'));
  if(active&&!selected.physical&&physical.some(o=>id!=='sand_regent'||o.warning))selected.physical=tick;
  if(!selected.hit&&fresh.some(e=>e.type==='hit'&&e.domainId&&e.damage>0&&e.kind===id))selected.hit=tick;
  if(!selected.return&&fresh.some(e=>e.type===(id==='sand_regent'?'domain-resource-return':'domain-part-return')))selected.return=tick;
  if(!selected.finisher&&fresh.some(e=>e.type==='domain-finisher'))selected.finisher=tick;
 }
 const positive=events.filter(e=>e.type==='hit'&&e.domainId&&e.damage>0&&e.kind===id),returns=events.filter(e=>e.type==='domain-part-return'||e.type==='domain-resource-return'),finishers=events.filter(e=>e.type==='domain-finisher');
 const phases=Object.entries(selected).map(([phase,tick])=>({phase,tick,on:{previous:frames.on[tick-1],current:frames.on[tick]},off:{previous:frames.off[tick-1],current:frames.off[tick]}}));
 for(const p of phases){assert.equal(p.on.current.tick,p.tick);assert.equal(p.off.current.tick,p.tick,'Counterfactual ended before paired capture');}
 assert.ok(phases.length>0,id+' has no actual physical frame');assert.ok(positive.length>0,id+' has no actual domain physical hit');
 scenarios.push({id,level,owner,initial,setup:enabled.demo.setup,selected,positiveHits:positive.map(e=>({tick:e.tick,damage:e.damage,rootAttackId:e.rootAttackId,domainId:e.domainId})),returns:returns.map(e=>({tick:e.tick,type:e.type,partIndex:e.partIndex,rootAttackId:e.rootAttackId,returned:e.returned})),finishers:finishers.map(e=>({tick:e.tick,type:e.type})),phases});
}
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href),app=createGameServer({password:'v24-parts-scenes',production:false});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>report.errors.push(e.stack));page.on('response',r=>{if(r.status()>=400)report.errors.push(r.status()+' '+r.url());});await page.goto('http://127.0.0.1:'+app.server.address().port);
 report.servedSource=[];for(const file of ['arena.js','domain-render.js','hero-render.js']){const actual=await page.evaluate(async file=>await(await fetch('/'+file)).text(),file),expected=await fs.readFile('public/'+file,'utf8');assert.equal(actual,expected,'Browser render source mismatch '+file);report.servedSource.push({file,sha256:sha(actual)});}
 for(const scenario of scenarios){
  const rendered=await page.evaluate(async s=>{
   const {ArenaView}=await import('/arena.js');window.partViews?.forEach(v=>v.destroy());window.partViews=[];
   document.body.innerHTML='<main style="width:1400px;margin:auto;padding:18px;background:#12202a;color:#e2e9e8;font:14px Segoe UI,sans-serif"><h1></h1><p id="scope"></p><ul id="setup"></ul><section id="grid" style="display:grid;grid-template-columns:1fr 1fr;gap:18px"></section></main>';
   document.querySelector('h1').textContent=s.id+' · Lv.'+s.level+' · 같은 초기 상태의 영역 OFF / ON';document.querySelector('#scope').textContent='명시된 진단 배치. 피격·피해·회수 성공을 주입하지 않음. 자연 경기 발동률을 뜻하지 않음.';for(const text of s.setup){const li=document.createElement('li');li.textContent=text;document.querySelector('#setup').append(li);}
   const rows=[],names={physical:s.id==='sand_regent'?'고정 손의 실제 예고':'분리 부품의 실제 궤도',hit:'실제 유효 타격',return:s.id==='sand_regent'?'유효 타격 뒤 자원 반환':'유효 타격 뒤 부품 회수',finisher:'실제 종결 실행'};
   for(const phase of s.phases)for(const mode of ['off','on']){
    const frames=phase[mode],card=document.createElement('article');card.style='border:1px solid #385067;border-radius:10px;padding:12px;background:#172938';const h=document.createElement('h2');h.style='font-size:17px;margin:0 0 8px';h.textContent=names[phase.phase]+' · '+mode.toUpperCase()+' · tick '+frames.current.tick;const canvas=document.createElement('canvas');canvas.style='display:block;width:100%;height:440px';card.append(h,canvas);document.querySelector('#grid').append(card);
    const view=new ArenaView(canvas,{skin:'hybrid',sound:false,music:false,shake:false});view.observer.disconnect();view.bounds=canvas.getBoundingClientRect();cancelAnimationFrame(view.frameId);view.update(frames.previous);view.frame(0);cancelAnimationFrame(view.frameId);view.update(frames.current);view.frame(50);cancelAnimationFrame(view.frameId);view.frame(75);cancelAnimationFrame(view.frameId);window.partViews.push(view);
    rows.push({phase:phase.phase,mode,tick:frames.current.tick,hp:frames.current.balls.map(b=>b.hp),objects:frames.current.objects.filter(o=>o.ownerId===s.owner).map(o=>({kind:o.kind,x:o.x,y:o.y,x2:o.x2,y2:o.y2,r:o.r,warning:o.warning,domainId:o.domainId}))});
   }await new Promise(r=>setTimeout(r,120));for(const view of window.partViews){view.frame(75);cancelAnimationFrame(view.frameId);}return rows;
  },scenario);
  const file=scenario.id+'-lv'+scenario.level+'-paired.png';await page.screenshot({path:path.join(out,file),fullPage:true});const{phases,...metadata}=scenario;report.cases.push({...metadata,file,rendered,snapshotPairs:phases.map(p=>({phase:p.phase,tick:p.tick,onSha256:sha(JSON.stringify(p.on)),offSha256:sha(JSON.stringify(p.off))}))});console.log(scenario.id,scenario.level,scenario.selected,'hits',scenario.positiveHits.length,'returns',scenario.returns.length);
 }assert.deepEqual(report.errors,[]);
}finally{await browser.close();await app.close();report.sourceAfter=await sourceFingerprint('.');report.sourceStable=report.sourceBefore.sha256===report.sourceAfter.sha256;report.finishedAt=new Date().toISOString();await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));}
assert.equal(report.sourceStable,true);console.log(JSON.stringify({cases:report.cases.length,sourceStable:report.sourceStable,errors:report.errors,out}));

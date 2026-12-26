import test from 'node:test';
import {createHash} from 'node:crypto';
import {createReplayFrameReader} from '../packages/replay/frame-codec.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {signaturePreset,combatElement,signatureAction,signatureRef,initialSignature} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';
import {signatureElement} from '../packages/content/economy.js';
import {SIGNATURE_CATALOG_ORDER,SIGNATURE_CYCLES,SIGNATURE_ELEMENT_NAMES,signatureMatchup} from '../packages/content/signature-elements.js';
import {signatureProfile} from '../packages/content/signature-stats.js';
import {advantage,ELEMENTS} from '../packages/content/classes.js';
import {createPracticeLesson,tickPracticeLesson} from '../packages/content/practice-loop.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {Room} from '../apps/server/room.js';
import {RankingSession} from '../apps/server/ranking.js';
import {freezeEntry} from '../apps/server/tournament-entry.js';
import {combatant} from '../apps/server/duo-roster.js';

const read=name=>readFileSync(new URL('../spec/data/'+name+'-v322.csv',import.meta.url),'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(s=>s.split(','));
const oldArt=new Map(read('catalog').slice(1).map(row=>[row[1],row[4]]));
const rows=readFileSync(new URL('../spec/data/catalog-v323.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(s=>{
  const [rank,id,name,,,rarity,key]=s.split(',');
  return [rank,id,name,rarity,oldArt.get(id)??key,key];
});
const keys=Object.keys(SIGNATURE_ELEMENT_NAMES);
const player=(job,i,level=1)=>({...signaturePreset(job,level),id:'seat'+i,name:'같은 이름'});

test('322 · exact assignment, presentation order, offers, and distinct artwork defaults',async()=>{
  const hook=registerHooks({resolve(spec,ctx,next){
    if(spec.startsWith('./packages/'))return next(new URL('../'+spec.slice(2),import.meta.url).href,ctx);
    return next(spec,ctx);
  }});
  let artworkElement;
  try{({artworkElement}=await import('../public/orb-materials.js'));}finally{hook.deregister();}
  assert.equal(rows.length,54);
  assert.equal(new Set(rows.map(r=>r[1])).size,54);
  assert.deepEqual(SIGNATURE_CATALOG_ORDER,rows.map(r=>r[1]));
  assert.deepEqual(new Set(Object.keys(SIGNATURE_CLASSES)),new Set(SIGNATURE_CATALOG_ORDER));
  assert.deepEqual(Object.values(SIGNATURE_CLASSES).filter(c=>c.hidden).length,16);
  assert.equal(rows.filter(r=>r[4]!==r[5]).length,22);
  assert.equal(rows.filter(r=>r[5]==='neutral').length,14);
  for(const [rank,id,name,rarity,old,key] of rows){
    assert.equal(SIGNATURE_CATALOG_ORDER[Number(rank)-1],id);
    assert.equal(SIGNATURE_CLASSES[id].n[0],name);
    assert.equal(SIGNATURE_CLASSES[id].hidden,rarity==='hidden');
    assert.equal(signatureElement(id),key);
    assert.equal(artworkElement({classId:id,element:key,signature:{}}),old,id);
    assert.equal(artworkElement({classId:id,element:old}),old);
    for(const [lv,pattern,area,extra,pick] of [[1,'abc','a',0,null],[15,'a','b',0,null],[19,'b','a',0,null],[19,'c','b',3,'a']]){
      const b=signaturePreset(id,lv,pattern,area,extra,pick);
      assert.equal(b.element,key);
      assert.equal(signatureProfile(id,lv,b).element,key);
      assert.equal(combatElement({...b,element:'spoof'}),key);
    }
  }
  assert.equal(signatureElement('basic'),'neutral');
  assert.equal(signatureElement('sig_bomb'),'neutral');
  assert.throws(()=>signatureElement('retired_unknown'),RangeError);
  assert.equal(combatElement({classId:'scrap_mech',element:'earth'}),'earth');
});

test('322 · all 121 ordered factors, 1,431 pairs and two original rule sets',()=>{
  assert.deepEqual(SIGNATURE_CYCLES,[['fire','nature','earth','lightning','water'],['light','dark','space','machine','wind']]);
  const [header,...matrix]=read('matrix');
  assert.deepEqual(header.slice(1),keys.map(k=>SIGNATURE_ELEMENT_NAMES[k]));
  assert.deepEqual(matrix.map(r=>r[0]),header.slice(1));
  let strong=0,plain=0,pairs=0,boosted=0;
  for(const [i,a] of keys.entries())for(const [j,b] of keys.entries()){
    const factor=advantage(a,b,true);
    assert.equal(factor,Number(matrix[i][j+1]));
    assert.equal(signatureMatchup(a).strong===b,factor>1);
    assert.equal(signatureMatchup(b).weak===a,factor>1);
    assert.equal(advantage(a,b),ELEMENTS[a].strong===b?1.2:ELEMENTS[a].weak===b?.85:1);
    if(factor===1.06)strong++;
    if(factor===1)plain++;
  }
  assert.deepEqual([strong,plain],[10,111]);
  for(const a of [undefined,null,'toString','__proto__','bad']){
    assert.equal(advantage(a,undefined,true),1);
    assert.equal(advantage('wind',a,true),1);
  }
  for(const [i,x] of rows.entries())for(const y of rows.slice(i+1)){
    const left=advantage(x[5],y[5],true),right=advantage(y[5],x[5],true);
    assert.equal(Math.min(left,right),1);
    if(Math.max(left,right)>1)boosted++;
    pairs++;
  }
  assert.deepEqual([pairs,boosted],[1431,160]);
});

test('322 · spawn, queue, DUO, AI and frozen tournament seats ignore supplied elements',()=>{
  const r=new Room('322050',0,'signature-v3'),session=new RankingSession(r,0);
  const p=r.add('같은 이름');session.join(p);
  const b=p.inventory.slots[0];
  Object.assign(b,signaturePreset('sig_rail',19),{element:'water'});
  assert.equal(session.snapshotBuild(p,0).element,'machine');
  assert.equal(combatant(r,p,b).element,'machine');
  assert.equal(combatant(r,{...p,ai:true},b).element,'machine');
  freezeEntry(p);
  assert.equal(p.build.element,'machine');
  const a=createArena([{...p.build,id:'rail',element:'water'},player('sig_judge',1)]);
  assert.deepEqual(arenaSnapshot(a).balls.map(b=>b.element),['machine','neutral']);
  assert.equal(a.combatVersion,'3.23.0');
});

function queue(a,source,target,extra={}){
  a.pending.push({source,target,power:100/source.atk,kind:'probe',nx:1,ny:0,push:0,
    x:target.x,y:target.y,attackId:'probe-'+source.id,duoArea:true,normalized:true,reactive:true,...extra});
}
function loss(attacker,defender,extra={}){
  const a=createArena([player(attacker,0),player(defender,1)],{seed:32291});
  const [b,t]=a.balls,hp=t.hp;
  queue(a,b,t,extra);stepArena(a);
  return hp-t.hp;
}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' vs '+y);
test('322 · actual HP, frozen projectile, reflected owner, periodic ticks and copied damage',()=>{
  near(loss('sig_daldong','sig_eclosion'),106);
  near(loss('sig_eclosion','sig_daldong'),100);
  near(loss('sig_daldong','sig_judge'),100);
  near(loss('sig_daldong','sig_rail'),100);
  near(loss('sig_rail','sig_iai'),106);
  near(loss('sig_iai','sig_rail'),100);
  near(loss('sig_rail','sig_eclosion',{frozenElement:'fire',creatorId:'creator',kind:'bomb'}),106);
  near(loss('sig_daldong','sig_eclosion',{frozenElement:'space'}),100);
  near(loss('sig_rail','sig_iai',{reflected:true,creatorId:'other'}),106);
  near(loss('sig_daldong','sig_eclosion',{channel:'dot'}),106);
  near(loss('hourglass','sig_rail',{damageCopy:true}),100);
  near(loss('hourglass','sig_rail',{damageCopy:true,freshShare:.75}),104.5);
  for(const id of ['sig_rebound','gomu_pirate','sig_slot','sig_judge']){
    near(loss(id,'sig_eclosion'),100);
    near(loss('sig_rail',id),100);
  }
});

test('322 · a single DUO attack resolves each actual enemy separately and never the teammate',()=>{
  const a=createArena(['sig_daldong','sig_rail','sig_eclosion','sig_angler'].map((id,i)=>player(id,i)),{mode:'duo',duoParty:true,seed:92});
  const [fire,mate,nature,water]=a.balls,before=a.balls.map(b=>b.hp);
  for(const enemy of [nature,mate,water])queue(a,fire,enemy);
  queue(a,water,fire);
  stepArena(a);
  a.balls.forEach((b,i)=>near(before[i]-b.hp,[106,0,106,100][i]));
  near(fire.damage,206);near(water.damage,106);near(mate.damage,0);
});

test('322 · rev26 migration is local and idempotent, preserving paid candidates, deadlines, history and fixed records',()=>{
  const prior={economyVersion:'signature-economy-v3.18.0',abilityRevision:26,buildVersion:'3.21.0',combatVersion:'3.21.0',contentVersion:'3.21.0'};
  for(const mark of [{},{locked:true},{storageLocked:true},{contentVersion:'bad'},{economyVersion:'bad'}]){
    for(const hidden of [false,true]){
      const lesson=createPracticeLesson([['word',['a','b'],0]],'local',{rulesetId:'signature-v3'});
      const slot=lesson.inventory.slots[0];
      const b={...(hidden?signaturePreset('sig_rail',3):initialSignature()),tickets:48,slotId:0,generation:1,instanceId:'local'};
      const act=(type,params={})=>signatureAction(b,{type,commandId:type,...signatureRef(b),...params},b.lastForge?.readyAt??1000,{draw:()=>0,candidateDraw:()=>.1});
      act('enhance',{protect:false,quote:signatureQuote(b)});
      act('ackForge',{resultId:b.lastForge.resultId});
      b.lastForge.version=prior.economyVersion;
      if(hidden)b.hiddenOffer.candidates=['gravity','gomu_pirate','sig_one_punch'];
      assert.equal((hidden?b.hiddenOffer:b.classOffer).candidates.length,hidden?3:6);
      lesson.inventory.tickets=b.tickets;delete b.tickets;
      Object.assign(slot,b,prior,{element:'neutral'},mark);
      lesson.initialSnapshot=structuredClone(slot);
      const expected=structuredClone(lesson.inventory),history=structuredClone(lesson.initialSnapshot);
      if(!Object.keys(mark).length)Object.assign(expected.slots[0],SIGNATURE_META,{element:hidden?'machine':'neutral'});
      tickPracticeLesson(lesson,1501);tickPracticeLesson(lesson,1502);
      const after=structuredClone(lesson.inventory);
      if(!Object.keys(mark).length){
        assert.equal(after.slots[0].localOffer.offerId,(b.classOffer??b.hiddenOffer).offerId);
        delete after.slots[0].localOffer;
      }
      assert.deepEqual(after,expected);
      assert.deepEqual(lesson.initialSnapshot,history);
    }
  }
});
test('322 · the rev26 recording keeps pre-patch identities on random access',async()=>{
  const record=JSON.parse(readFileSync(new URL('../docs/evidence-v3.22.0/rev26-frames.json',import.meta.url),'utf8'));
  assert.equal(record.snapshot.abilityRevision,26);
  const reader=createReplayFrameReader(record);
  try{
    for(const i of [1,2,0,1]){
      const frame=await reader.get(i);
      assert.equal(createHash('sha256').update(JSON.stringify(frame)).digest('hex'),record.frameHashes[i]);
      assert.deepEqual(frame.balls.map(b=>b.element),['light','neutral','earth','neutral']);
      assert.deepEqual(frame.balls.map(b=>signatureElement(b.classId)),['neutral','machine','machine','water']);
    }
  }finally{reader.close();}
});

test('322 · four overlapping domain lifetimes keep per-body affiliation, including shadow and mounted forms',()=>{
  const jobs=['sig_twin_shadow','sig_siege','sig_judge','sig_rail'];
  const a=createArena(jobs.map((id,i)=>player(id,i,19)),{mode:'duo',duoParty:true,seed:32291});
  const active=()=>a.balls.filter(b=>b.sig.zone);
  while(!a.done&&active().length<4&&a.tick<440)stepArena(a);
  assert.equal(active().length,4);
  assert.equal(new Set(active().map(b=>b.sig.zone.ownerId)).size,4);
  assert.deepEqual(arenaSnapshot(a).balls.map(b=>b.element),['dark','machine','neutral','machine']);
  assert.ok(a.balls[0].sig.state.shadow);
});

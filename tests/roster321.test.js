import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {SIGNATURE_CLASSES as classes,SIGNATURE_ARCHIVE,SIGNATURE_META,SIGNATURE_HIDDEN_CLASSES as hidden,
  SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS,signaturePick} from '../packages/content/signature-v3.js';
import {signaturePreset,initialSignature,signatureReady,signatureRef,signatureAction,
  signatureHiddenEligible,signatureOwnerView,validateSignatureRef} from '../packages/content/signature-build.js';
import {signatureQuote,drawHiddenOffer} from '../packages/content/signature-economy.js';
import {createPracticeLesson,tickPracticeLesson} from '../packages/content/practice-loop.js';
import {contractFor} from '../packages/content/signature-contracts.js';
import {focusText,progress318,focusLevels} from '../packages/content/specialization318.js';
import {FINAL_BULK,signatureStats} from '../packages/content/signature-stats.js';
import {ELEMENTS,advantage} from '../packages/content/classes.js';
import {signatureElement} from '../packages/content/economy.js';
import {createArena,arenaSnapshot} from '../packages/sim/arena.js';
import {DOMAIN_TIMING,updateZones} from '../packages/sim/signature-domains.js';
import {SIGNATURE_CATALOG_ORDER} from '../packages/content/signature-elements.js';
import {catalog} from '../public/ball-catalog.js';
import {resolveBallVisual} from '../public/visual-assets.js';
import {Room} from '../tools/connected-room.js';
import {cupFields} from '../tools/cup-controls.mjs';

const mount=new URL('../public/packages/',import.meta.url).href;
const hook=registerHooks({resolve(spec,ctx,next){
  if(spec.startsWith('./packages/')&&new URL(spec,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+spec.slice(2),import.meta.url).href,ctx);
  return next(spec,ctx);
}});
const {guideMarkup,bindGuide}=await import('../public/signature-guide.js');
const {choiceInfo}=await import('../public/signature-choice.js');
hook.deregister();

const fresh={sig_iai:['발도볼','wind'],sig_siege:['공성볼','machine'],sig_angler:['낚시볼','water'],
  sig_bido:['비도볼','wind'],sig_judge:['재판볼','neutral']};
const ids=Object.keys(fresh),active=Object.keys(classes);
const basic='sig_pure_basic',pool=active.filter(id=>!classes[id].hidden&&id!==basic);
const csv=file=>readFileSync(new URL('../spec/data/'+file+'-v321.csv',import.meta.url),'utf8')
  .trim().split(/\r?\n/).slice(1).map(row=>row.split(','));
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,`${x} != ${y}`);

test('R01 · 54 active classes, ordered additions and a read-only bomb archive',()=>{
  assert.equal(active.length,54);assert.equal(pool.length+1,38);assert.equal(hidden.length,16);
  assert.deepEqual(active.slice(45,50),ids);assert.deepEqual(hidden.slice(10,12),ids.slice(-2));
  assert.deepEqual(new Set(active.filter(id=>classes[id].hidden)),new Set(hidden));
  assert.equal(classes.sig_bomb,undefined);assert.ok(SIGNATURE_ARCHIVE.sig_bomb);
  assert.throws(()=>signaturePreset('sig_bomb',1));
  assert.ok(signaturePick('sig_bomb',3,'a'));
  assert.match(resolveBallVisual({classId:'sig_bomb',level:19,abilityRevision:25}).coreUrl,/\/bomb\/ball_bomb_transcend_core\.png$/);
  for(const [id,[name,element]] of Object.entries(fresh)){
    const job=classes[id];
    assert.deepEqual(job.n,Array(5).fill(name));assert.equal(job.fixedName,true);
    assert.equal(job.visualId,id.slice(4));assert.equal(signatureElement(id),element);
  }
  for(const list of [SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS])
    assert.ok(list.every(row=>active.includes(row.classId)));
});

function wallet(build=initialSignature()){
  return {...build,slotId:0,generation:1,instanceId:'local',tickets:100};
}
function action(b,type,params={},options={},now=500){
  return signatureAction(b,{...signatureRef(b),type,resultId:b.lastForge?.resultId,...params},now,options);
}
function forge(b,options={}){
  return action(b,'enhance',{commandId:'forge',protect:false,quote:signatureQuote(b)},
    {draw:()=>0,candidateDraw:()=>0,...options},0);
}
test('R02 · every one of 37 initial slots rerolls over exactly the remaining 32',()=>{
  for(const [i,id] of pool.entries()){
    const b=wallet();let draws=0;
    forge(b,{candidateDraw:()=>draws++?0:(i+.5)/37});action(b,'ackForge');
    const first=b.classOffer.candidates;
    assert.equal(draws,5);assert.equal(first[0],basic);assert.equal(first[1],id);
    const rest=pool.filter(v=>!first.includes(v));assert.equal(rest.length,32);
    for(const [j,expected] of rest.entries()){
      const copy=structuredClone(b);
      action(copy,'rerollClass',{},{candidateDraw:()=>(j+.5)/32});
      const second=copy.classOffer.candidates;
      assert.equal(second[0],basic);assert.equal(second[1],expected);
      assert.equal(second.length,6);assert.equal(new Set([...first,...second]).size,11);
      assert.ok(second.slice(1).every(v=>rest.includes(v)));assert.equal(copy.tickets,b.tickets);
      if(!j)assert.throws(()=>action(copy,'rerollClass'));
    }
  }
});
test('R03 · gate at exactly 4%, complete ordered four-card offers and per-position frequencies',()=>{
  assert.equal(drawHiddenOffer(()=>.04,()=>assert.fail('sampled after rejection')),null);
  const all=new Set(),freq=new Map(hidden.map(id=>[id,[0,0,0,0]]));
  for(let i=0;i<16;i++)for(let j=0;j<15;j++)for(let k=0;k<14;k++)for(let m=0;m<13;m++){
    const gate=[.04-Number.EPSILON,(i+.5)/16],rest=[(j+.5)/15,(k+.5)/14,(m+.5)/13];
    const offer=drawHiddenOffer(()=>gate.shift(),()=>rest.shift());
    assert.equal(offer[0],hidden[i]);assert.equal(new Set(offer).size,4);
    assert.equal(gate.length+rest.length,0);all.add(offer.join('/'));
    offer.forEach((id,n)=>freq.get(id)[n]++);
  }
  assert.equal(all.size,43680);
  for(const counts of freq.values())assert.deepEqual(counts,[2730,2730,2730,2730]);
});

test('R04 · no offer before Lv.5, on failure, on free upgrades or while hidden',()=>{
  const b=signaturePreset('sig_iai',3);
  const q=signatureQuote(b);
  assert.equal(q.targetDisplayLevel,5);assert.ok(signatureHiddenEligible(b,q,true));
  assert.equal(signatureHiddenEligible(b,{...q,totalCost:0},true),false);
  assert.equal(signatureHiddenEligible(b,q,false),false);
  for(const [id,level,draw] of [['sig_iai',2,0],['sig_siege',3,.99999],['sig_bido',3,0],['sig_judge',3,0]]){
    const w=wallet(signaturePreset(id,level));
    forge(w,{draw:()=>draw,hiddenDraw:()=>assert.fail('ineligible draw')});
    assert.equal(w.hiddenOffer,null);
  }
});

// Exercise room receipts, not just the drawing helper. The same player sees
// only the accepted class and no teammate inherits their discovery.
for(const outcome of ['sig_bido','sig_judge','decline','expire']){
  test('R04 · private offer, one paid upgrade and one resolution · '+outcome,()=>{
    const room=new Room('321123',0,SIGNATURE_META.rulesetId),p=room.add('참여자'),q=room.add('다른 참여자');
    let now=0,seq=0;
    const cmd=(actor,type,fields={})=>room.dispatch(actor,{type,commandId:'c'+(++seq),runId:room.runId,
      ...cupFields(room),...fields},now);
    const at=value=>room.tick(now=value);
    const slot=()=>p.inventory.slots[0];
    const act=(type,fields={})=>cmd(p,type,{...signatureRef(slot()),resultId:slot().lastForge?.resultId,...fields});
    cmd(room.teacher,'settings',{mode:'ranking'});cmd(room.teacher,'start');at(60000);
    const accept=ids.includes(outcome);
    Object.assign(slot(),signaturePreset('sig_iai',accept?15:3,'abc','b'),{investedTickets:12});
    p.inventory.tickets=100;
    const rolls=[0,0,(outcome==='sig_judge'?11.5:10.5)/16];
    room.signatureDraw=()=>rolls.shift();room.signatureCandidateDraw=()=>0;
    const quote=signatureQuote(slot()),receipt=act('enhance',{protect:false,quote});
    const {offerId,candidates,expiresAt}=slot().hiddenOffer;
    assert.equal(expiresAt,receipt.readyAt+30000);
    assert.equal(rolls.length,0);assert.equal(candidates.length,4);
    assert.equal(signatureOwnerView(slot()).hiddenOffer,null);
    assert.ok(!JSON.stringify(room.state(q,now)).includes(offerId));
    at(receipt.readyAt);act('ackForge');
    assert.deepEqual(signatureOwnerView(slot()).hiddenOffer.candidates,candidates);
    assert.equal(p.acceptedHidden.length,0);
    const fields={offerId,accept,...(accept?{classId:outcome}:{})};
    if(outcome==='expire')at(expiresAt);
    else act('hidden',fields);
    assert.throws(()=>act('hidden',fields));
    assert.equal(p.inventory.tickets,100-quote.totalCost);
    assert.equal(slot().hiddenOffer,null);assert.deepEqual(q.discoveredHidden??[],[]);
    assert.deepEqual(p.acceptedHidden,accept?[outcome]:[]);
    assert.deepEqual(p.discoveredHidden??[],accept?[outcome]:[]);
    assert.equal(slot().classId,accept?outcome:'sig_iai');assert.equal(slot().level,accept?1:4);
    if(accept){
      assert.deepEqual(slot().augmentPicks,{});assert.equal(slot().awakeningPick,null);
      assert.equal(slot().investedTickets,0);assert.equal(slot().lastForge.resolvedOffer.refundedTickets,0);
    }else assert.equal(slot().investedTickets,12+quote.totalCost);
  });
}

test('R05 · rev25 practice resumes paid five/six and single/triple offers without rewriting history',()=>{
  for(const version of ['3.18.0','3.19.0','3.20.0'])for(const size of [1,3,5,6]){
    const lesson=createPracticeLesson([['질문',['정답','오답'],0]],'old',{rulesetId:SIGNATURE_META.rulesetId});
    const b=wallet(size<=3?signaturePreset('sig_current',3):initialSignature());
    b.investedTickets=31;
    forge(b);action(b,'ackForge');
    const economyVersion=b.lastForge.version='signature-economy-v3.18.0';
    if(size<=3)b.hiddenOffer.candidates=['gravity','gomu_pirate','sig_one_punch'];
    if(size===5){
      b.classOffer.candidates.length=5;
      b.lastForge.immutableCandidates.classes.length=5;
    }
    if(size===1){
      b.hiddenOffer.classId=b.hiddenOffer.candidates[0];delete b.hiddenOffer.candidates;
    }
    const slot=lesson.inventory.slots[0];
    lesson.inventory.tickets=b.tickets;delete b.tickets;
    Object.assign(slot,b,{economyVersion,abilityRevision:25,contentVersion:version,buildVersion:version,combatVersion:version});
    assert.throws(()=>validateSignatureRef(slot,signatureRef(slot)));
    const expected=structuredClone(lesson.inventory);Object.assign(expected.slots[0],SIGNATURE_META);
    if(size===1)expected.slots[0].hiddenOffer.candidates=[slot.hiddenOffer.classId];
    tickPracticeLesson(lesson,501);tickPracticeLesson(lesson,502);
    const after=structuredClone(lesson.inventory);
    assert.equal(after.slots[0].localOffer.offerId,(slot.classOffer??slot.hiddenOffer).offerId);
    delete after.slots[0].localOffer;
    assert.deepEqual(after,expected);
    assert.equal((slot.classOffer??slot.hiddenOffer).candidates.length,size);
  }
});
test('R05 · locked practice slots and unrelated versions keep their original metadata',()=>{
  for(const mark of [{locked:true},{storageLocked:true},{economyVersion:'mismatch'}]){
    const lesson=createPracticeLesson([['질문',['정답','오답'],0]],'old',{rulesetId:SIGNATURE_META.rulesetId});
    Object.assign(lesson.inventory.slots[0],signaturePreset('sig_golden',19,'a','b',3,'c'),{
      economyVersion:'signature-economy-v3.18.0',abilityRevision:25,contentVersion:'3.19.0',buildVersion:'3.19.0',combatVersion:'3.19.0',...mark});
    const expected=structuredClone(lesson.inventory);
    tickPracticeLesson(lesson,500);assert.deepEqual(lesson.inventory,expected);
  }
});
test('R06 · 11×11 keeps the legacy cycle separate from the two directional signature cycles',()=>{
  const cycle=['fire','nature','earth','lightning','water'],second=['light','dark','space','machine','wind'],all=[...cycle,...second,'neutral'];
  assert.deepEqual(new Set(Object.keys(ELEMENTS)),new Set(all));
  for(const a of all){
    assert.ok(ELEMENTS[a].icon&&ELEMENTS[a].name&&ELEMENTS[a].color);
    for(const b of all){
      const i=cycle.indexOf(a);
      const win=i>=0&&cycle[(i+1)%5]===b,loss=i>=0&&cycle[(i+4)%5]===b;
      const j=second.indexOf(a);
      assert.equal(advantage(a,b,true),win||j>=0&&second[(j+1)%5]===b?1.06:1);
      assert.equal(advantage(a,b),win?1.2:loss?.85:1);
    }
  }
});
test('R06 · filters expose no undiscovered names, urls, element counts or alternate text in any stage',()=>{
  const order=SIGNATURE_CATALOG_ORDER;
  assert.deepEqual(new Set(order),new Set(Object.keys(catalog)));
  assert.equal(order[0],basic);
  for(const [id,prior] of [['sig_iai','sig_fencing'],['sig_siege','sig_rail'],['sig_angler','sig_paint']])
    assert.equal(order.indexOf(id),order.indexOf(prior)+1);
  const list={},zoom={};
  const shelf={querySelector:selector=>selector==='.sg-zoom'?zoom:list,querySelectorAll:()=>[],contains:()=>true};
  const click=dataset=>shelf.onclick({target:{closest:()=>({dataset,hasAttribute:()=>false})}});
  bindGuide({querySelector:()=>shelf},[]);
  for(const stage of ['2','16','20']){
    click({stage});
    for(const element of Object.keys(ELEMENTS))for(const rarity of ['normal','hidden','all']){
      click({element});click({rarity});
      const expected=rarity==='hidden'?[]:order.filter(id=>!classes[id].hidden&&signatureElement(id)===element);
      assert.deepEqual([...list.innerHTML.matchAll(/data-guide-job="(.*?)"/g)].map(m=>m[1]),expected);
      assert.doesNotMatch(list.innerHTML,/발견 0 \/|비도볼|재판볼|sig_(bido|judge)|\/classes\/(bido|judge)\//);
    }
  }
  for(const id of ids.slice(-2)){
    const html=guideMarkup([id]);
    assert.ok(html.includes(classes[id].n[0])&&html.includes('/classes/'+classes[id].visualId+'/'));
    assert.ok(!html.includes(ids.slice(-2).find(other=>other!==id)));
  }
});

test('R07 · all 115 CSV cards match gameplay IDs, guide names, visible copy, triggers and counterplay',()=>{
  const totals={augment:0,domain:0,transcend:0},seen=new Set();
  for(const [id,lv,direction,name,summary] of csv('abilities')){
    const level=Number(lv),key=level===16?'domain':level;
    const row=signaturePick(id,key,direction);
    assert.equal(row.id,'v3:'+id+':'+key+':'+direction);
    assert.ok(ids.includes(id)&&!seen.has(row.id));seen.add(row.id);totals[row.effectType]++;
    assert.equal(row.name,name);assert.equal(row.summary,summary);
    const card=choiceInfo(classes[id],level,direction);
    assert.equal(card.name,name);assert.equal(card.description,summary);
    assert.doesNotMatch(card.description,/틱|[JU]|%p|질량|v3:|sig_/);
    const contract=contractFor(row.id);
    assert.equal(contract.payoff,summary);
    assert.ok(card.trigger&&row.trigger&&contract.setup&&contract.counterplay&&contract.feedback);
    if(level===16)assert.equal(signaturePick(id,16,direction),undefined);
  }
  assert.deepEqual(totals,{augment:90,domain:10,transcend:15});
  assert.equal(SIGNATURE_AUGMENTS.filter(r=>r.level<20).length,972);
  assert.equal(SIGNATURE_DOMAINS.length,108);assert.equal(SIGNATURE_AUGMENTS.filter(r=>r.level===20).length,162);
});
test('R08 · 15 CSV specializations at 3, 4, 5, 6 and after mixed picks, downgrade and recovery',()=>{
  const seen=new Set();
  for(const [id,key,lane,name,summary] of csv('focus')){
    assert.equal(focusText(id,key),name+' · '+summary);assert.equal(classes[id].u['abc'.indexOf(key)][0],lane);
    seen.add(id+key);
    for(const n of [3,4,5,6]){
      const lv=focusLevels[n-1],picks=signaturePreset(id,lv-1,key).augmentPicks;
      const state=progress318({...picks,16:key,20:key,23:key},23);
      assert.equal(state.count[key],n);assert.equal(state.focus,n<4?undefined:key);
    }
    const other=key==='a'?'b':'a',mixed=signaturePreset(id,19,key+other+key+other+key+key+other,'a',3,key);
    for(const level of [18,17,18]){
      const left={...mixed,id:'a',name:id,level:level-1,prestige:0,finalBulkPick:null};
      const a=createArena([left,{...signaturePreset('sig_rebound',1),id:'b',name:'B'}],{seed:321});
      assert.equal(a.balls[0].sig.focus,level===18?key:undefined);
    }
  }
  assert.equal(seen.size,15);
  assert.equal(active.flatMap(id=>[...'abc'].map(k=>focusText(id,k))).filter(Boolean).length,162);
});
test('R09 · 90 legal Lv.23 paths use the selected bulk, domain boundaries and ultimate',()=>{
  const seen=new Set();
  for(const id of ids)for(const area of 'ab')for(const ult of 'abc')for(const bulk of 'abc'){
    const build=signaturePreset(id,19,'abcabc'+ult,area,3,bulk);
    assert.ok(signatureReady(build));
    const a=createArena([{...build,id:'A',name:id},{...signaturePreset('sig_siege',19),id:'B',name:'other'}],
      {seed:321,mode:'duel'});
    const b=a.balls[0],c=b.sig.adapter,s=b.sig,stats=signatureStats(id,19,{},3,build);
    assert.equal(s.ultimate.id,'v3:'+id+':20:'+ult);assert.equal(s.domain.id,'v3:'+id+':domain:'+area);
    assert.equal(b.finalBulkPick,bulk);near(b.contactScale,FINAL_BULK[bulk].body);
    near(stats.maxHp,b.maxHp);near(stats.mass,b.cl.mass);near(stats.bodyDamage,b.atk*b.cl.bodyPower*b.contactScale);
    const {warning,start,duration}=DOMAIN_TIMING;
    const at=tick=>{a.tick=tick;updateZones(a,c.m);};
    const offset=s.offset??0;
    at(warning+offset-1);assert.equal(s.status,'charging');
    at(warning+offset);assert.equal(s.status,'warning');
    at(start+offset-1);assert.equal(c.zone(),undefined);
    at(start+offset);const zone=s.zone;
    assert.equal(c.zone(zone),area);
    assert.equal(c.zone({x:a.width-zone.x,y:zone.y}),undefined);
    at(start+offset+duration-1);assert.equal(c.zone(zone),area);
    at(start+offset+duration);assert.equal(s.status,'spent');assert.equal(c.zone(zone),undefined);
    const frame=arenaSnapshot(a).balls[0];assert.equal(frame.finalBulkPick,bulk);
    seen.add([id,area,ult,bulk].join('/'));
  }
  assert.equal(seen.size,90);
});

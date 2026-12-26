import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {SIGNATURE_CLASSES as classes,SIGNATURE_META,AUGMENT_LEVELS} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {signatureElement} from '../packages/content/economy.js';
import {createPracticeLesson,tickPracticeLesson} from '../packages/content/practice-loop.js';
import {dispatch} from '../packages/sim/signature-expansion.js';
import {guard314,view314} from '../packages/sim/four314.js';
import {createArena,arenaSnapshot} from '../packages/sim/arena.js';
import * as names from '../packages/sim/attack-names.js';
import {ClarityFeed} from '../public/clarity-feed.js';
import {drawClarity} from '../public/clarity-ink.js';
import {SIGNATURE_CATALOG_ORDER} from '../packages/content/signature-elements.js';
import {catalog} from '../public/ball-catalog.js';
import {cardText,cardDetails} from '../public/choice-copy.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {choiceInfo}=await import('../public/signature-choice.js');
const {guideMarkup}=await import('../public/signature-guide.js');
const {signatureForge,signatureDraft}=await import('../public/signature-forge.js');
const {drawDuoMarks,drawDuoZones}=await import('../public/duo-canvas.js');
hooks.deregister();

test('student copy covers all 1,242 choices including optional details without technical units',()=>{
  const seen=new Set();
  for(const c of Object.values(classes)){
    for(const level of [...AUGMENT_LEVELS,16]){
      for(const pick of level===16?'ab':'abc'){
        const id=c.id+':'+level+':'+pick;
        const {name,description,trigger,detail}=choiceInfo(c,level,pick);
        assert.ok(name&&description&&trigger,id);
        assert.doesNotMatch([description,trigger,detail].join(' '),/틱|질량|%p|[0-9]J\b|자동 · 재사용|undefined|NaN/,id);
        seen.add(id);
      }
    }
  }
  assert.equal(seen.size,1242);
  for(const key of [...Object.keys(cardText),...Object.keys(cardDetails)])assert.ok(seen.has(key),key);
  assert.equal(choiceInfo(classes.sig_golden,6,'b').description,'골문 너비 +4%');
  assert.equal(choiceInfo(classes.sig_slot,3,'b').description,'첫 슬롯 0.4초 단축');
  for(const line of ['잽 +1회','스코프 반경 +9%','주먹 넉백 +0.13']){
    assert.ok([...seen].some(key=>{
      const [id,lv,k]=key.split(':');
      return choiceInfo(classes[id],Number(lv),k).description===line;
    }),line);
  }
  const b=signaturePreset('sig_slot',2);
  delete b.augmentPicks[3];b.pendingChoice='augment';
  const html=signatureForge({room:{phase:'FORGE'},me:b,draft:signatureDraft(b,'sigPreview','b')});
  assert.match(html,/첫 슬롯 0.4초 단축/);
  assert.match(html,/<details class="sig-choice-detail">.*첫 회전만/);
});
test('catalog order is separate from roster, hidden identity is private and elements agree with live builds',()=>{
  const order=Object.keys(classes),ids=SIGNATURE_CATALOG_ORDER;
  assert.deepEqual(new Set(ids),new Set(Object.keys(catalog)));
  assert.deepEqual(ids.slice(0,6),['sig_pure_basic','sig_brawler','sig_one_punch','cue_master','sig_dice','sig_rebound']);
  assert.deepEqual(new Set(ids),new Set(order));
  assert.equal(ids.filter(id=>signatureElement(id)==='neutral').length,14);
  assert.equal(signatureElement('sig_eclosion'),'nature');
  assert.equal(signatureElement('sig_bomb_reborn'),'fire');
  assert.equal(signatureElement('sig_polarity'),'lightning');
  for(const id of ids)assert.equal(signaturePreset(id,19).element,signatureElement(id));
  assert.equal(classes.sig_eclosion.hidden,true);
  assert.doesNotMatch(guideMarkup([]),/우화볼|sig_eclosion/);
  assert.match(guideMarkup(['sig_eclosion']),/data-kind="nature">[^]*?우화볼<small>변신/);
  assert.deepEqual(Object.keys(classes),order);
});
test('v3.16.0 practice refreshes the live butterfly only, leaving the saved loadout untouched',()=>{
  const lesson=createPracticeLesson([['meaning',['a','b'],1]],'saved',{rulesetId:'signature-v3'});
  const slot=lesson.inventory.slots[0];
  Object.assign(slot,signaturePreset('sig_eclosion',19),{abilityRevision:22,element:'neutral',
    economyVersion:'signature-economy-v3.15.0',buildVersion:'3.16.0',contentVersion:'3.16.0',combatVersion:'3.16.0'});
  lesson.inventory.highestBuild=structuredClone(slot);
  tickPracticeLesson(lesson,1);
  assert.equal(slot.element,'nature');assert.equal(slot.abilityRevision,SIGNATURE_META.abilityRevision);
  assert.equal(lesson.inventory.highestBuild.element,'neutral');
  assert.equal(lesson.inventory.highestBuild.abilityRevision,22);
});
test('20% HP once for duo room doubles only, including an AI and final bulk',()=>{
  const builds=['sig_pure_basic','sig_eclosion','sig_polarity','sig_vampire'].map((id,i)=>({
    ...signaturePreset(id,19,'abc','a',3,'abca'[i]),id:'b'+i,name:id,ai:i===1
  }));
  const frozen=structuredClone(builds);
  const doubles=duoParty=>createArena(builds,{mode:'duo',seed:7,duoParty}).balls;
  const base=doubles(false);
  const solo=createArena(builds.slice(0,2),{mode:'duel',duoParty:true}).balls;
  for(const match of [doubles(true),doubles(true)])match.forEach((b,i)=>{
    if(i<2)assert.equal(solo[i].maxHp,base[i].maxHp);
    assert.equal(b.maxHp,base[i].maxHp*1.2);
    assert.equal(b.hp,b.maxHp);assert.equal(b.initialMaxHp,b.maxHp);
    assert.equal(b.atk,base[i].atk);
  });
  assert.deepEqual(builds,frozen);
});
test('single block counter lasts 90 ticks, full link wins on the last eligible tick',()=>{
  for(const scenario of ['empty','single','last','auto','long']){
    const a=createArena(['sig_polarity','crimson'].map((id,i)=>({
      ...signaturePreset(id,9,scenario==='long'?'c':'b'),id:'p'+i,name:id})),{seed:17});
    const b=a.balls[0],c=b.sig.adapter;
    const at=t=>{a.tick=t;dispatch(b,'before');return view314(c);};
    at(1);
    if(scenario!=='empty')guard314(c,{attackId:'first',share314:1},10);
    if(scenario==='auto'){
      b.sig.state.v314.miss=2;
      assert.equal(at(130).pair,false);
    }
    const end=scenario==='long'?187:151;
    assert.equal(at(end).form,'defense');
    if(scenario==='last')guard314(c,{attackId:'last',share314:0},10);
    const form=at(end+1);
    if(['empty','auto'].includes(scenario)){assert.equal(form.form,'defense');continue;}
    const full=scenario==='last',ticks=full?180:90;
    assert.equal(form.form,'attack');
    assert.equal(form.formTicks,ticks);assert.equal(form.formDuration,ticks);
    assert.equal(form.interlock,full);
    const event={body:{power:b.cl.bodyPower},nx:1,ny:0,x:120,y:125,rootAttackId:'strike'};
    dispatch(b,'contact',event);
    assert.equal(event.body.signatureDirect>0,full);
    assert.equal(at(end+ticks).form,'attack');
    assert.equal(at(end+ticks+1).form,'defense');
  }
});

test('duo names and slot markers never enter the playfield or the damage label feed',()=>{
  const builds=[0,1,2,3].map(i=>({...signaturePreset('crimson',19),id:'b'+i,name:'학생'+i}));
  const f=arenaSnapshot(createArena(builds,{mode:'duo',seed:3161}));
  const info=new ClarityFeed(f,names).view(0,390);
  assert.equal(info.markers.size,0);
  assert.deepEqual(f.balls.map(b=>b.slot),['A1','A2','B1','B2']);
  const ctx=new Proxy({fillText:()=>assert.fail('unexpected arena label')},{get:(target,k)=>target[k]??(()=>{})});
  drawDuoZones(ctx,f);drawDuoMarks(ctx,f,f.balls,'b1');
  const layers=drawClarity(ctx,info,f.balls,{w:390,h:500,scale:1,ox:0,oy:0,hudHeight:60,dpr:1},{});
  assert.deepEqual(layers,[]);
});


test('v3.22 · independent element inspection on ordinary and rare cards, in draw order',()=>{
  const plain=['sig_pure_basic','sig_rail','seed','sig_paint','prism','hourglass'];
  const rare=['sig_golden_spin','gomu_pirate','sig_eclosion'];
  for(const candidates of [plain,rare]){
    const hidden=candidates===rare;
    const me={level:1,slotId:0,tickets:10,pendingChoice:hidden?'hidden-offer':'class',
      [hidden?'hiddenOffer':'classOffer']:{offerId:'choices',candidates,expiresAt:1000}};
    const html=signatureForge({room:{phase:'FORGE'},me});
    const actions=[...html.matchAll(/data-action="(?:hidden|sigPreview)" data-value="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(actions.filter(id=>id!=='no'),candidates);
    assert.equal((html.match(/class="sig-inspect"/g)||[]).length,candidates.length);
    assert.equal((html.match(/class="sig-element"/g)||[]).length,candidates.length);
    assert.match(html,/빛<\/em>/);
    assert.match(html,/어둠에게 주는 데미지 \+6%/);
    assert.match(html,/바람에게 받는 데미지 \+6%/);
    assert.match(html,/무속성<\/em>/);
    assert.match(html,/주는 데미지와 받는 데미지 모두 그대로/);
    assert.doesNotMatch(html,/×1\.20|×0\.85|화염 속성|물결|공용 속성|undefined/);
  }
});

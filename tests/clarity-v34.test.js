import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import * as names from '../packages/sim/attack-names.js';
import {ClarityFeed} from '../public/clarity-feed.js';
import {themeFor,readoutTiming,addDamage} from '../public/clarity-themes.js';
import {flightDuration,FOLLOWTHROUGH} from '../public/impact-followthrough.js';
import {reserveNear,separated} from '../public/clarity-ink.js';
import {PresentationClock} from '../public/presentation.js';
import {damageGroups,damageNumber,damageLettering,feedbackFor} from '../public/combat-feedback.js';
const json=file=>JSON.parse(readFileSync(new URL(file,import.meta.url)));
const rules=json('../spec/rules.json');
const sample=json('fixtures/clarity-v34.json');
const build=(classId,id,level=17,lane='a',area='a')=>({...signaturePreset(classId,level,lane,area),id,name:id});
const builds=sample.roster.map(b=>build(b.job,b.id,b.display-1,b.picks,b.area));
const balls=builds.map(b=>({id:b.id,classId:b.classId,level:b.level,maxHp:300,signature:{
  augmentPicks:b.augmentPicks,awakeningPick:b.awakeningPick}}));
const events=sample.events.map(([tick,seq,signal,sourceId,targetId,abilityId,rootAttackId,damage])=>{
  const [type,kind]=signal.split('/');
  return {matchId:sample.matchId,tick,seq,type,kind,sourceId,targetId,abilityId,rootAttackId,damage};
});
const frame=(tick,list=events)=>({id:sample.matchId,tick,balls,rulesetId:rules.rulesetId,abilityRevision:5,events:list});
const opts={abilityRevision:5,width:360};
const feed=()=>new ClarityFeed(frame(0),names);

test('V01 · every loadout alias is shared by the server, cast signal, frozen snapshot and confirmed impact',()=>{
  assert.equal(SIGNATURE_AUGMENTS.length,1134);
  assert.equal(SIGNATURE_DOMAINS.length,108);
  for(const pick of [...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS]){
    const domain=pick.effectType==='domain';
    const roster=[build(pick.classId,'p',19,domain?'a':pick.direction,domain?pick.direction:'a')];
    const e={type:domain?'domain-start':'signature',kind:pick.effectType,sourceId:'p',abilityId:pick.id};
    const cast=names.resolveCast(e,roster);
    if(['sig_pure_basic','sig_rebound'].includes(pick.classId)){
      assert.equal(cast,null,pick.id);
      continue;
    }
    assert.ok(cast?.name&&cast.name!=='기타 피해',pick.id);
    assert.equal(names.attackName({...e,type:'hit'},roster),cast.name);
    if(domain)assert.equal(cast.name,pick.name);
    const wrong=build(pick.classId,'p',19,pick.direction==='a'?'b':'a',pick.direction==='a'?'b':'a');
    assert.equal(names.resolveCast(e,[wrong]),null);
  }
  for(const [i,e] of events.entries()){
    if(sample.events[i][8])assert.equal(names.attackName(e,balls),sample.events[i][8]);
  }
  for(const [kind,expected] of [['blue-fold','청색 인력'],['gap-ward','접근 차단'],['gap-release','장막 반발']]){
    const e={sourceId:'r',abilityId:'v3:muhahan:base:a',kind,type:'signature-spawn'};
    assert.equal(names.attackName({...e,type:'hit',kind:'signature-'+kind},builds),expected);
    assert.equal(names.resolveCast(e,builds)?.name,kind==='gap-release'?undefined:expected);
  }
  const reflected={type:'hit',kind:'echo',sourceId:'l',creatorId:'r',reflected:true};
  assert.match(names.attackName(reflected,builds),/반사/);
  const f=feed();f.accept(frame(20,[{...events[1],tick:20,abilityId:'v3:gravity:unknown:a'}]));
  assert.deepEqual([...f.unknown],['v3:gravity:unknown:a']);
});

test('V02 · supplied sample/11223, burst, receipts, exact seek, duplicate packets and expiry',()=>{
  const f=feed();
  for(const tick of [438,465,466,471,474,480,482]){
    for(let n=0;n<2;n++)f.accept(frame(tick));
    const snapshot=f.view(tick,360);
    const seek=feed();seek.accept(frame(tick));
    assert.deepEqual(seek.view(tick,360),snapshot);
    if(tick===438)assert.equal(snapshot.casts[0].name,'중력 붕괴');
    if(tick===465)assert.equal(snapshot.receipts.get('l').text,'중심 충격 10.6');
    if(tick>=466){
      assert.equal(snapshot.casts.filter(c=>c.name==='이중 수렴').length,1);
      assert.equal(snapshot.casts.find(c=>c.sourceId==='r').seq,209);
    }
    const g=snapshot.flights.filter(e=>e.rootAttackId==='G');
    if(tick===471)assert.equal(g[0].label.text,'−4.5');
    if(tick===474){
      assert.equal(g[0].label.text,'−9.0');assert.deepEqual(g[0].eventIds,[212,213]);
      assert.equal(snapshot.receipts.get('r').text,'이중 수렴 9.0 · 2타');
    }
    if(tick===480){
      assert.equal(snapshot.receipts.get('l').text,'중력 붕괴 36.8');
      assert.equal(snapshot.flights[0].label.color,'#FFC866');
    }
    if(tick===482){
      assert.deepEqual(g.map(e=>e.label.text).sort(),['−7.6','−9.0']);
      assert.equal(snapshot.receipts.get('r').text,'이중 수렴 16.6 · 3타');
    }
  }
  assert.equal(f.seen.size,2);
  f.accept(frame(550));
  assert.equal(f.receipts.size+f.flights.size+f.casts.size,0);
});

test('V02 · cast arbitration ignores warning, child, body, miss damage and rejected casts',()=>{
  const full=build('gravity','l',19);
  const signal={seq:1,type:'signature',kind:'augment',abilityId:'v3:gravity:9:a',sourceId:'l',tick:0};
  const transcend={...signal,seq:4,kind:'transcend',abilityId:'v3:gravity:20:a'};
  const domain={...signal,seq:3,type:'domain-start',abilityId:'v3:gravity:domain:a'};
  const prepend={...signal,seq:2,type:'signature-spawn'};
  const start={...frame(0,[transcend,domain,prepend,signal]),balls:[full,balls[1]]};
  const f=new ClarityFeed(start,names);f.accept(start);
  assert.equal(f.casts.get('l').priority,5);
  assert.equal(f.receipts.size,0);assert.equal(f.seen.size,3);
  for(const x of [{cancelled:true},{rejected:true},{active:false},{type:'signature-warning'},{type:'signature-cue'}]){
    assert.equal(names.resolveCast({...signal,...x},[full]),null);
  }
  const basic={type:'field',kind:'gravity',sourceId:'l',objectId:'o1'};
  assert.equal(names.attackKey(basic,balls),names.attackKey({...basic,type:'hit',kind:'collapse'},balls));
  assert.equal(names.resolveCast({...basic,type:'skill',kind:'collapse'},balls),null);
  assert.equal(names.resolveCast({...basic,type:'hit',kind:'body',damage:4},balls),null);
  const g=feed();g.accept(frame(5,[{...basic,tick:5,seq:1}]));
  g.accept(frame(37,[{...basic,objectId:'o2',tick:37,seq:2}]));
  assert.equal(g.casts.get('l').tick,5);
  g.accept(frame(38,[{...basic,objectId:'o3',tick:38,seq:3}]));
  assert.equal(g.casts.get('l').tick,38);assert.equal(g.seen.size,3);
});

test('V02 · separate critical, reflection, KO, DoT, actual guard and recovery',()=>{
  const hit={...events[7],tick:0,seq:1,damage:8,decisive:true};
  const list=[hit,{...hit,tick:9},{...hit,tick:10},{...hit,critical:true,criticalReason:'skill'},
    {...hit,reflected:true},{...hit,finishing:true},{...hit,kind:'burn',impactKind:'dot'},{...hit,damage:0}];
  assert.deepEqual(damageGroups(list,opts).map(e=>e.damage),[16,8,8,8,8,8]);
  assert.equal(addDamage(.1,.2),.3);
  const f=feed();f.accept(frame(0,[hit,{...hit,seq:2,type:'block',sourceId:'l',blocked:5},
    {...hit,seq:3,type:'heal',healing:2}]));
  assert.equal(f.receipts.get('r').finishing,false);assert.equal(f.receipts.get('r').damage,8);
  assert.equal(f.support.get('l/block').sum,5);assert.equal(f.support.get('r/heal').sum,2);
  const g=feed();g.accept({...frame(0,[hit,{...hit,seq:2,type:'ko'}]),outcome:{winnerId:'r'}});
  assert.equal(g.receipts.get('r').finishing,true);
  assert.equal(g.view(0,360).flights[0].label.grade,4);
  assert.equal(damageNumber({...hit,type:'block',blocked:5},opts).icon,'shield');
  assert.equal(damageNumber({...hit,type:'heal',healing:2},opts).text,'+2.0');
  assert.equal(damageNumber({...hit,type:'part-hit'},opts).icon,'gear');
});

test('V02 · 55 themes, sizes, contrast, stop, corner and mirror constraints',()=>{
  const {flightMs,largeFlightMs,displacedFadeMs,projectileFadeMs,...common}=rules.display;
  assert.deepEqual(readoutTiming,{...common,flightMs:560,largeFlightMs:740},'old recordings retain their timing');
  assert.equal(flightDuration(false,rules.abilityRevision),flightMs);
  assert.equal(flightDuration(true,rules.abilityRevision),largeFlightMs);
  assert.equal(FOLLOWTHROUGH.retireMs,displacedFadeMs);
  assert.equal(projectileFadeMs,160);
  const luminance=color=>color.slice(1).match(/../g).reduce((sum,x,i)=>{
    const v=parseInt(x,16)/255;return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  },0);
  assert.equal(new Set(rules.themes.map(t=>t.id)).size,55);
  for(const row of rules.themes){
    const {id,color,outline,face,motif}=row;
    assert.deepEqual(themeFor(id),{id,color,outline,face,motif});
    assert.ok((luminance(color)+.05)/(luminance(outline)+.05)>=3,id);
    assert.ok((luminance(color)+.05)/(luminance('#101c28')+.05)>=4.5,id);
    const base={type:'hit',sourceClassId:id,initialMaxHp:100};
    for(const [n,damage] of [1,1.5,4,9,16].entries()){
      const e={...base,damage},label=damageNumber(e,opts);
      assert.equal(label.grade,n);assert.equal(label.color,color);
      assert.equal(label.size,[13,17,23,31,40][n]);
      assert.equal(damageNumber(e,{...opts,width:700}).size,[17,23,32,44,56][n]);
      assert.equal(damageLettering(label,{},e,.5,true).dy,0);
    }
    assert.equal(damageNumber({...base,damage:4,critical:true,criticalReason:'  '},opts).grade,2);
    assert.equal(damageNumber({...base,damage:4,critical:true,criticalReason:'skill'},opts).grade,3);
  }
  const heavy=feedbackFor({abilityRevision:5,type:'hit',damage:40,initialMaxHp:300});
  assert.ok(heavy.stopMs>=35&&heavy.stopMs<=55);assert.equal(feedbackFor({abilityRevision:5,type:'ko'}).stopMs,80);
  const f=new ClarityFeed({...frame(1),balls:[balls[0],{...balls[0],id:'other'}]},names);
  assert.deepEqual([...f.markers.values()],['●','◆']);
  const bounds={left:0,right:360,top:97,bottom:456};
  for(const x of [26,334])for(const y of [125,429]){
    const occupied=[{left:x-24,right:x+24,top:y-24,bottom:y+24}];
    for(const [w,h,cast] of [[45,17,false],[96,42,false],[108,26,true]]){
      const before=occupied.slice(),box=reserveNear({x,y,r:24},w,h,bounds,occupied,{cast});
      assert.ok(box&&before.every(o=>separated(box,o)));
      assert.ok(box.left>=0&&box.top>=97&&box.bottom<=456&&box.right<=360);
    }
  }
});

test('V03 · product feed consumes only committed snapshots and leaves tick, events, winner and final hash unchanged',()=>{
  const duel=[build('gravity','l',19),build('muhahan','r',19)];
  function simulate(enabled){
    const a=createArena(duel,{seed:11223,id:'v34',outcomePolicy:'ranking'});
    const f=enabled&&new ClarityFeed(arenaSnapshot(a),names),hash=createHash('sha256');
    while(!a.done){
      stepArena(a);
      if(enabled&&(a.tick%6===0||a.done)){const snap=arenaSnapshot(a);f.accept(snap);f.view(a.tick,360);}
      hash.update(JSON.stringify(a.tickEvents));
    }
    if(enabled)assert.deepEqual([...f.unknown],[]);
    return hash.update(JSON.stringify(arenaSnapshot(a))).digest('hex');
  }
  assert.equal(simulate(false),simulate(true));
});

test('V01 · base release and impact share a key and a name across the roster',()=>{
  const pairs={
    gravity:['field','gravity','collapse'],seed:['field','seed','bloom'],portal:['skill','portal','portalstrike'],
    summoner:['shot','shadow'],crystal:['shot','shard'],prism:['shot','prism'],cue_master:['field','hero-cue'],
    beam:['skill','beam'],bolt:['skill','dash'],frost:['skill','icewave'],blade:['shot','crescent'],
    mace:['hit','mace'],crimson:['hit','blaze'],hourglass:['hit','echo'],scrap_mech:['hit','scrap_mech'],
    muhahan:['signature-spawn','blue-fold','signature-blue-fold'],gomu_pirate:['signature-spawn','piston','signature-piston']
  };
  assert.equal(Object.keys(pairs).length,17);
  for(const [id,[type,kind,hit=kind]] of Object.entries(pairs)){
    const b=[build(id,'actor')];
    const event={type,kind,seq:11,matchId:'duel',rootAttackId:'cast',sourceId:'actor',damage:type==='hit'?4:0,
      abilityId:type==='signature-spawn'?'v3:'+id+':base:a':undefined};
    const contact={...event,type:'hit',seq:12,kind:hit,damage:4};
    const cast=names.resolveCast(event,b);
    assert.ok(cast&&cast.name!=='기타 피해',id);
    assert.equal(cast.name,names.attackName(contact,b));
    assert.equal(names.castIdentity(event,b),names.castIdentity(contact,b));
  }
});

test('V02 · ordinary repeat keeps the newest visible and the rolling freeze cap crosses whole seconds',()=>{
  const f=feed();
  const all=[{...events[6],seq:1,tick:1,damage:6.9},{...events[6],seq:2,tick:11,damage:9.1},
    {...events[7],seq:3,tick:15,damage:4.5}];
  f.accept(frame(15,all));
  assert.equal(f.view(15,360).flights[0].label.text,'−4.5');
  const clock=new PresentationClock();
  assert.equal(clock.pulse({stopMs:1000},980),90);
  assert.equal(clock.pulse({stopMs:80},1001),30);
  assert.equal(clock.pulse({stopMs:55},1510),0);
  assert.equal(clock.pulse({stopMs:80},1980),80);
});

test('V02 · build capstone interrupts support, ties prefer new names and then earlier sequence',()=>{
  const full=build('mace','l',14,'b');
  const signal=(seq,tick,level)=>({seq,tick,type:'signature',kind:'augment',sourceId:'l',
    rootAttackId:'root-'+seq,abilityId:'v3:mace:'+level+':b'});
  const start={...frame(1,[signal(1,1,12)]),balls:[full,balls[1]]};
  const f=new ClarityFeed(start,names);
  f.accept(start);assert.equal(f.casts.get('l').name,'반경 확장');
  f.accept(frame(19,[signal(2,19,15)]));assert.equal(f.casts.get('l').name,'쌍철퇴 소용돌이');
  f.accept(frame(60,[signal(5,60,6),signal(3,60,12),signal(4,60,9)]));
  assert.equal(f.casts.get('l').seq,4);
  const strike=(seq,tick,damage)=>({type:'hit',kind:'mace',seq,tick,sourceId:'l',targetId:'r',damage,initialMaxHp:376});
  f.accept(frame(70,[strike(6,70,57.9)]));f.accept(frame(74,[strike(7,74,22.2)]));
  assert.equal(f.receipts.get('l').text,'철퇴 강타 57.9');
});

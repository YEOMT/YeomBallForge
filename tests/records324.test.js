import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {MOMENTS324} from '../packages/content/moments324.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {battleMoments,observeMoment,actualDamage,observeRecall,observePull,observeWallCollision} from '../packages/sim/moments324.js';
import {applyDomainAwareSlow} from '../packages/sim/domain-control.js';
import {recordBattle,battleAwards} from '../apps/server/battle-awards.js';
import {condition324,boardHeight} from '../public/score323.js';
import {createReplayFrameReader} from '../packages/replay/frame-codec.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {damageBars,momentText}=await import('../public/battle-awards.js');
hooks.deregister();

// Full seeded battles, no state injection. [seed, loadout, expected first,
// expected second] are regression values, not display fixtures.
const cases={
  sig_pure_basic:[1,0,7,350.36236307692303],
  sig_brawler:[5,0,17,2],
  sig_one_punch:[9,0,2,62.98122600000001],
  cue_master:[13,0,5,5],
  sig_dice:[17,0,7,2],
  sig_rebound:[21,0,10,6],
  sig_taichi:[25,0,3,2],
  sig_shooter:[29,0,5,5],
  crimson:[33,0,5,5],
  sig_meteor:[37,0,2,51.948260000000005],
  sig_bomb_reborn:[41,0,4,4],
  seed:[45,0,8,142.874375],
  sig_sporearmor:[49,0,6,225.07985564166674],
  sig_daesong:[53,0,14,2],
  mace:[57,0,3,25.803008],
  crystal:[61,0,4,3],
  sig_mason:[65,0,9,7],
  bolt:[69,0,8,2],
  sig_potential:[73,0,3,125.88648428416666],
  sig_polarity:[78,1,7,261.89349165],
  frost:[81,0,8,1],
  sig_current:[85,0,9,2],
  sig_paint:[90,1,15,2],
  prism:[93,0,5,9],
  beam:[97,0,7,118.36499999999991],
  blade:[101,0,14,2],
  summoner:[105,0,13,5],
  sig_twin_shadow:[109,0,5,4],
  sig_vampire:[113,0,6,57.74901999999999],
  portal:[117,0,4,4],
  hourglass:[121,0,5,64.736],
  gravity:[125,0,2,1],
  scrap_mech:[129,0,2,55.22016500000001],
  sig_pendulum:[134,1,2,1],
  sig_rail:[137,0,6,1],
  sig_balloon:[141,0,3,3],
  sig_fencing:[145,0,3,3],
  sig_iai:[150,1,8,1],
  sig_angler:[156,3,7,2],
  gomu_pirate:[157,0,6,6],
  muhahan:[161,0,1,2],
  sig_siege:[165,0,19,13],
  sig_warlord:[169,0,2,192.59600220000002],
  sig_golden_spin:[173,0,1,1],
  sig_daldong:[178,1,14,766.03446481485],
  sig_eclosion:[181,0,13.15,130.9439368703704],
  sig_slot:[188,3,4,1],
  sig_golden:[189,0,1,1],
  sig_bido:[194,1,56,2],
  sig_judge:[197,0,2,2],
  sig_stormcloud:[201,0,5,149.329009375],
  sig_blackfang:[206,1,9,1],
  sig_tagbomb:[209,0,3,1],
  sig_baseball:[213,0,1,3],
};
const player=(id,job,idx=0)=>({id,name:id,...signaturePreset(job,[14,19,19,19][idx],['abc','a','b','c'][idx],idx%2?'a':'b')});
const values=(a,b=a.balls[0])=>battleMoments(a,b).metrics.map(m=>m.value);
const play=a=>{while(!a.done)stepArena(a);return a;};
const roomFor=a=>({students:new Map(a.balls.map(b=>[b.id,{id:b.id}]))});
const arena=(jobs,ticks=1)=>createArena(jobs.map((job,i)=>player('p'+i,job)),{
  mode:jobs.length===4?'duo':'duel',seed:324,id:'same-id',limitTicks:ticks});

test('REC01 · every active class has two stable keys with explicit units',()=>{
  assert.deepEqual(Object.keys(MOMENTS324).sort(),Object.keys(SIGNATURE_CLASSES).sort());
  assert.deepEqual(Object.keys(cases),Object.keys(MOMENTS324));
  const keys=new Set();
  for(const [job,s] of Object.entries(MOMENTS324)){
    assert.equal(s.metrics.length,2);
    for(const m of s.metrics){
      assert.ok(m.metricId.startsWith(job+'.'));
      keys.add(m.metricId);
      const suffix=m.label.includes('데미지')||m.label==='HP 회복'?'':({
        '득점':'골','비도 회수':'개','모은 재료':'/14','만개 시각':'초'
      })[m.label]??'회';
      assert.equal(momentText(m,2.63),(suffix==='초'?'2.6':'3')+suffix);
      assert.equal(momentText(m,undefined),'');
    }
  }
  assert.equal(keys.size,108);
});
for(const [job,[seed,idx,one,two]] of Object.entries(cases))test('REC01 · '+job+' positive, inert, other class, duplicate and zero',()=>{
  const builds=[player('a',job,idx),player('b',idx%2?'sig_pure_basic':'sig_brawler',idx)];
  const a=createArena(builds,{id:'x',seed});
  const empty=play(createArena(builds,{id:'x',seed,limitTicks:1}));
  let seq=100;
  while(!a.done){
    stepArena(a);
    for(const e of a.tickEvents){
      // The same paid receipt arriving twice must not affect any totals.
      observeMoment(a,{...e},null,actualDamage(e));
      if(e.sourceId!=='a')continue;
      const noise={...e,eventId:'x:'+(++seq),seq,type:'resolve'};
      observeMoment(empty,noise,null,0);
      if(e.type==='hit')observeMoment(empty,{...e,seq:++seq,eventId:'x:'+seq},null,0);
      observeMoment(empty,{...e,sourceId:'b',seq:++seq,eventId:'x:'+seq,fromId:'b'},null,actualDamage(e));
    }
  }
  const observed=values(a);
  for(const [i,n] of [one,two].entries()){
    assert.ok(n>0&&Math.abs(n-observed[i])<1e-7,job+' field '+i+' '+observed[i]+' vs '+n);
  }
  assert.deepEqual(values(empty),[job==='sig_eclosion'?null:0,0]);
  assert.deepEqual(battleMoments(a,a.balls[0]).metrics.map(m=>m.metricId),MOMENTS324[job].metrics.map(v=>v.metricId));
  assert.equal(battleMoments(a,empty.balls[0]),undefined);
});

test('REC01 · state entries count transitions rather than ongoing contacts',()=>{
  const a=arena(['gravity','frost','sig_mason','sig_bido']),[g,f,m,k]=a.balls;
  const wall={},field={id:'vortex'};
  for(let n=1;n<=4;n++){
    a.tick=n;observePull(a,g,m,field);observePull(a,g,f,field);
    observeWallCollision(m,g,wall);observeWallCollision(m,k,wall);
    observeRecall(k,7);
    applyDomainAwareSlow(a,m,{source:f,ticks:6,factor:.62});
  }
  a.tick=12;observePull(a,g,m,field);observeWallCollision(m,f,wall);
  applyDomainAwareSlow(a,m,{source:f,ticks:6,factor:.62});
  stepArena(a);
  assert.equal(values(a,g)[0],2);assert.equal(values(a,f)[0],2);
  assert.equal(values(a,m)[1],2);assert.equal(values(a,k)[0],1);
});

function park(b,x,y=74){
  b.x=b.px=x;b.y=b.py=y;b.kx=b.ky=b.vx=b.vy=b.cl.speed=0;
}
test('REC02 · settled swings distinguish a third out from a home run KO',()=>{
  for(const home of [false,true]){
    const a=arena(['sig_baseball','sig_pure_basic']),[b,t]=a.balls;
    park(b,42);park(t,home?124:85);
    Object.assign(b.sig.state.v323,{target:t,ready:1,next:61,angle:0,s:2,o:2});
    if(home)t.hp=.07;
    stepArena(a);
    assert.deepEqual(values(a),home?[1,0]:[0,1]);
    if(home){
      assert.ok(battleMoments(a,t).loss.includes('홈런'));assert.equal(b.damage,.07);
    }else{
      assert.equal(battleMoments(a,b).loss,'3아웃 탈락');
      assert.equal(t.kills,0);assert.equal(t.damage,0);
    }
  }
});
test('REC02 · the actual bomb holder loses, enemy versus ally/self accounting is disjoint',()=>{
  for(const seat of [0,1,2]){
    const a=arena(['sig_tagbomb','sig_pure_basic','sig_pure_basic','sig_pure_basic']);
    const [b]=a.balls,t=a.balls[seat];
    a.balls.forEach((p,i)=>park(p,i<2?30:180,i%2?180:60));t.hp=.1;
    b.sig.state.v323.bomb={id:'bomb',holderId:t.id,start:0,end:1,passes:1,stack:0,lastPass:0};
    stepArena(a);
    assert.equal(battleMoments(a,t).loss,'폭탄을 들고 폭발');
    assert.equal(values(a)[1],seat===2?1:0);
    assert.equal(b.kills,seat===2?1:0);assert.equal(b.damage,seat===2?.1:0);
    const room=roomFor(a);recordBattle(room,a);
    assert.equal(battleAwards(room).some(x=>x.key==='ko'),seat===2);
  }
});
test('REC02 · direct third goal, duo elimination, reset and accumulation across two cycles',()=>{
  for(const duo of [false,true]){
    const a=arena(duo?['sig_golden','sig_pure_basic','sig_pure_basic','sig_pure_basic']:['sig_golden','sig_pure_basic'],120);
    const b=a.balls[0],f=b.sig.state.v315;
    for(const t of a.balls.slice(duo?2:1)){
      for(let i=1;i<=3;i++){
        park(b,42);
        park(t,a.width-t.r-.5,114);t.vx=176;
        const goal={wall:'right',x:a.width,y:114,width:60};
        Object.assign(f,{goal,ready:0,shot:{id:t.id+i,targetId:t.id,at:a.tick,until:a.tick+108,goal}});
        stepArena(a);
      }
      if(duo){assert.equal(t.elimination,'golden_out');assert.equal(f.goals,0);}
    }
    assert.ok(a.done);assert.equal(a.outcome.winnerId,b.id);
    assert.equal(values(a)[1],duo?6:3);
    for(const t of a.balls.slice(duo?2:1))assert.equal(battleMoments(a,t).loss,'세 번째 골로 탈락');
  }
});
test('REC03–04 · player and class are frozen per attempt, archived charts do not re-aggregate or change awards',async()=>{
  const a=arena(['sig_eclosion','sig_baseball'],200),room=roomFor(a);
  const frames=[arenaSnapshot(a)],events=[];
  while(!a.done){
    stepArena(a);events.push(...a.tickEvents);
    if(a.tick%6===0||a.done)frames.push(arenaSnapshot(a));
  }
  const chart=recordBattle(room,a),before=structuredClone(chart),awards=battleAwards(room);
  const reader=createReplayFrameReader({practice:true,frames,events},{allowLocalPractice:true});
  try{
    for(const i of [0,10,reader.length-1,0,reader.length-1]){
      const frame=await reader.get(i);
      assert.equal(frame.balls[0].classId,'sig_eclosion');
      assert.equal(recordBattle(room,a),chart);
    }
  }finally{reader.close();}
  const me=damageBars(chart,'p0'),viewer=damageBars(chart,'teacher');
  assert.match(me,/내 활약 · 우화볼/);assert.match(me,/미달성/);
  assert.match(viewer,/선수별 활약/);assert.doesNotMatch(viewer,/내 활약/);
  assert.doesNotMatch(damageBars(chart.map(({moments,...row})=>row),'p0'),/활약|미달성/);
  assert.deepEqual(battleAwards(room),awards);
  const next=play(arena(['sig_rail','sig_angler','sig_pure_basic','sig_dice'],30));
  const second=recordBattle(room,next);
  assert.match(damageBars(second,'p0'),/내 활약 · 레일볼/);
  assert.match(damageBars(second,'p0'),/팀 합산 데미지/);
  assert.deepEqual(chart,before);
  const after=battleAwards(room);
  assert.equal(recordBattle(room,{...next,done:false}),undefined);
  assert.equal(recordBattle(room,{...next,outcome:{draw:true}}),undefined);
  assert.deepEqual(battleAwards(room),after);
});

test('REC05 · a four-player clock never reveals hidden targets, future rewards or expired buffs',()=>{
  const a=arena(['sig_tagbomb','sig_blackfang','sig_slot','sig_golden'],400);
  while(a.tick<100)stepArena(a);
  const frame=arenaSnapshot(a),[bomb,fang,slot,gold]=frame.balls;
  const label=(b,tick=frame.tick)=>condition324(b,{...frame,tick},false,bomb.id)?.text;
  const q=bomb.four.tagbomb.bomb;
  assert.match(label(bomb),/^! 나 · /);assert.equal(label(bomb,q.end),undefined);
  q.holderId=fang.id;assert.match(label(bomb),/^! p1/);
  q.holderId=slot.id;assert.doesNotMatch(label(bomb),/^!/);
  for(const [phase,want] of [['hide','잠복'],['warning','잠복'],['windup','사냥'],['lunge','포식']]){
    Object.assign(fang.four.blackfang,{phase,devour:phase==='lunge',targetId:'private'});
    assert.equal(label(fang),want);
  }
  gold.cycleGoals=2;assert.match(label(gold),/탈락 기회/);
  assert.match(condition324({...gold,four:{goals:2}},{...frame,mode:'duel'}).text,/매치 포인트/);
  Object.assign(slot.four,{start:10,reels:['star','star','star'],grade:'jackpot',jackpotUntil:274});
  for(const [t,want] of [[42,'0/3'],[43,'1/3'],[63,'1/3'],[64,'2/3'],[93,'2/3'],[94,'잭팟']]){
    assert.ok(label(slot,t).includes(want));if(t<94)assert.doesNotMatch(label(slot,t),/잭팟/);
  }
  assert.equal(label(slot,274),undefined);assert.equal(label(slot,42),'회전 중 0/3');
  assert.equal(condition324(slot,{...frame,done:true}),undefined);
});
test('REC05 · a fixed baseball board and the remaining six gauges share only public state',()=>{
  const a=arena(['sig_baseball','sig_daldong','sig_stormcloud','sig_eclosion']);
  const frame=arenaSnapshot(a),[,cook,cloud,wing]=frame.balls;
  const show=(b,tick)=>condition324(b,{...frame,tick})?.text;
  assert.equal(boardHeight(frame),36);
  Object.assign(cook.four.pantry,{count:13});assert.equal(show(cook,99),'재료 13/14');
  Object.assign(cook.four.pantry,{count:14,completed:100});assert.equal(show(cook,100),'완성');
  Object.assign(cloud.four.stormcloud,{pins:[{},{}],cast:{start:20,end:56}});
  assert.equal(show(cloud,19),'피뢰침 2/3');assert.equal(show(cloud,20),'감옥 완성');assert.equal(show(cloud,56),'피뢰침 2/3');
  wing.four.phase='shell';assert.equal(show(wing,0),'고치');
  Object.assign(wing.four,{phase:'adult',wings:2,flightEnd:200});
  assert.match(show(wing,199),/만개 · 날개 2/);assert.equal(show(wing,200),'만개');
  const [spin,pendulum]=arenaSnapshot(arena(['sig_golden_spin','sig_pendulum'])).balls;
  spin.signature.phi={left:2,until:200};assert.equal(show(spin,199),'강타 2회');assert.equal(show(spin,200),'회전 0/4');
  Object.assign(pendulum.six,{maxUntil:200,maxHits:1});
  assert.equal(show(pendulum,199),'최대 진폭 1회');assert.doesNotMatch(show(pendulum,200),/최대/);
});

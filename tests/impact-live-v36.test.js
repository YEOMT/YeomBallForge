import test from 'node:test';
import assert from 'node:assert/strict';
import * as names from '../packages/sim/attack-names.js';
import {matchMoment,moveText,eventSummary} from '../packages/sim/replay.js';
import {digits} from '../public/clarity-themes.js';
import {ClarityFeed} from '../public/clarity-feed.js';
import {damageGroups,damageNumber} from '../public/combat-feedback.js';
import {PresentationClock} from '../public/presentation.js';
import {EndPresentation,retainResult} from '../public/end-presentation.js';
import {startFinish,advanceFinish,drawFinishTitle} from '../public/final-impact.js';

const balls=['crimson','mace'].map((classId,i)=>({
  id:String(i),name:'학생'+i,classId,x:40+i*70,y:95,r:17,hp:i?0:24,maxHp:300,level:8
}));
const opts={abilityRevision:7};
const frame=(tick,events=[])=>({id:'duel',width:244,height:244,tick,balls,...opts,events,done:false});
const hit=(seq,tick,damage,kind='body')=>({
  seq,tick,damage,kind,matchId:'duel',type:'hit',targetId:'1',sourceId:'0',rootAttackId:'a',x:110,y:95
});
const terminal=(tick=519,reason='ko')=>({...frame(tick),done:true,outcome:{winnerId:'0',reason}});

test('Q07 · format applied values once, without changing summary or historical labels',()=>{
  for(const bad of [null,undefined,'',NaN,Infinity,-Infinity,-0,-1,0,.4])assert.equal(digits(bad),'');
  for(const n of [12.4,27.8,103,42.5])assert.equal(digits(n),String(Math.round(n)));
  const critical=damageNumber({...hit(1,0,42.5),critical:true,criticalReason:'core'},opts);
  assert.equal(critical.text,'43');assert.equal(critical.icon,'star');
  assert.equal(damageNumber({...hit(1,0,42.5),critical:true},opts).icon,'');
  assert.equal(damageNumber({type:'heal',healing:13.7},opts).text,'+14');
  const block=damageNumber({type:'block',blocked:7.6},opts);
  assert.equal(block.icon,'shield');assert.equal(block.text,'8');
  assert.equal(damageNumber({type:'part-hit',damage:12.4},opts).icon,'gear');
  assert.equal(damageNumber(hit(1,0,12.4),{abilityRevision:6}).text,'−12.4');
  assert.equal(damageNumber(hit(1,0,.4),opts),null);
  const row=Object.freeze({sourceId:'0',name:'공격',damage:27.8,hits:2,blocked:7.6});
  assert.equal(moveText(row,digits),'공격 · 2타 · 피해 28');
  assert.equal(eventSummary(row,digits),'공격 · 피해 28 · 방어량 8');
  assert.equal(matchMoment({clarity:{top:[row]}},'0',digits).attack,moveText(row,digits));
});

test('Q07 · bursts stay anchored to first tick and reappear without losing hidden damage',()=>{
  const f=new ClarityFeed(frame(0),names);
  f.accept(frame(1,[hit(1,1,.4)]));assert.equal(f.view(1,360).flights.length,0);
  const group=[...f.flights][0];assert.equal(group.damage,.4);
  f.accept(frame(10,[hit(1,1,.4),hit(2,10,.4)]));
  const visible=f.view(10,360).flights[0];
  assert.equal(visible.group,group);assert.equal(visible.label.text,'1');
  assert.match(f.receipts.get('0').text,/ 1 · 2타$/);
  f.accept(frame(11,[hit(3,11,2.4)]));
  assert.deepEqual(f.view(11,360).flights.map(x=>x.label.text).sort(),['1','2']);
  const [burst]=damageGroups([1,2,3,4].map(i=>hit(i,i,.3)),opts);
  assert.equal(burst.damage,1.2);assert.equal(damageNumber(burst,opts).text,'1');
  const variants=[{}, {kind:'wallslam'}, {reflected:true}, {finishing:true}, {critical:true,criticalReason:'hit'},
    {kind:'burn'}, {matchId:'other'}, {rootAttackId:'b'}, {targetId:'other'}];
  const groups=damageGroups(variants.map((x,i)=>({...hit(i,i,1),skillKey:'same',...x})),opts);
  assert.equal(groups.length,variants.length);
});

test('Q07/Q09 · wall KO is distinct from a body hit, reflects keep their own targets',()=>{
  const f=new ClarityFeed(frame(0),names);
  f.accept(frame(1,[hit(1,1,32),{...hit(2,1,7),targetId:'0',sourceId:'1'}]));
  assert.deepEqual(f.view(1,390).flights.map(e=>e.label.text).sort(),['32','7']);
  f.accept({...terminal(8),events:[hit(3,8,12,'wallslam'),{seq:4,tick:8,type:'ko',sourceId:'0',targetId:'1',lethalKind:'wallslam'}]});
  const numbers=f.view(8,390).flights.filter(e=>e.targetId==='1');
  assert.deepEqual(numbers.map(e=>e.label.text),['12','32']);
  assert.ok(numbers[0].finishing);assert.equal(f.receipts.get('0').damage,12);
});

test('Q09 · finish stays at recorded position and uses the adjudicated winner, name, HP and rule',()=>{
  for(const kind of ['body','projectile','burn','wallslam','domain']){
    const f={...terminal(),events:[hit(1,519,24,kind)]};
    const raw=structuredClone(f),end=startFinish(f,null,0);
    assert.equal(end.loser.x,110);assert.equal(end.winner.id,'0');assert.equal(end.shatter,true);
    const cues=[];
    for(const ms of [200,345,345,1350,1485,1620,4500])advanceFinish(end,ms,{sound:true},e=>cues.push(e));
    assert.equal(cues.length,4);assert.deepEqual(f,raw);
  }
  for(const reason of ['decision_time','decision_double_ko']){
    const f=terminal(2400,reason);f.outcome.tieRule='effective_damage';
    f.balls=f.balls.map(b=>({...b,hp:reason==='decision_time'?24:0}));
    const end=startFinish(f,null,0),printed=[];
    assert.equal(end.shatter,reason==='decision_double_ko');
    assert.equal(end.loser.id,'1');
    const c=new Proxy({fillText:s=>printed.push(s)},{get:(o,k)=>o[k]??(()=>{})});
    drawFinishTitle(c,end,{reveal:1},{width:300,height:300,x:0,y:0});
    assert.match(printed[0],/학생0 판정승/);
    assert.ok(printed[1].includes('유효 피해 비율 · 남은 HP '+f.balls[0].hp));
  }
});

test('Q10 · terminal catch-up includes 514 and consumes same-tick completion once under jitter',()=>{
  for(const gap of [80,120,200]){
    const clock=new PresentationClock(),seen=[];
    let arrived=0;
    for(let at=0;at<gap*4+240;at+=8){
      if(at%gap===0&&at<=gap*4){
        const i=at/gap;
        if(i<4)clock.push(frame([500,505,510,514][i]));
        else{arrived=at;clock.push(terminal(),at);assert.equal(clock.push(terminal(),at+8),false);}
      }
      const sample=clock.sample(at);
      for(const f of sample.commits){
        if(f.tick===510)clock.pulse({stopMs:60,slowMs:100,slowRate:.35},at);
        if(f.done)assert.ok(at-arrived<=200);
        seen.push(f.tick);
      }
    }
    assert.deepEqual(seen,[500,505,510,514,519]);
  }
  const c=new PresentationClock();
  c.push(frame(519));assert.equal(c.sample(0).commits.length,1);
  c.push(terminal(),12);assert.ok(c.sample(12).commits[0].done);
  c.push(terminal(),15);c.push(frame(490));assert.deepEqual(c.sample(20).commits,[]);
  const lagged=new PresentationClock();
  lagged.push(frame(490));lagged.sample(0);lagged.push(frame(514));lagged.push(terminal(),1);
  assert.deepEqual(lagged.sample(201).commits.map(s=>s.tick),[514,519]);
});

test('Q10/Q11 · RESULTS borrows only remaining time from the visible duel and never replays on recovery',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let count=0;
  const doc=new EventTarget(),clock=new EndPresentation(()=>count++,doc);
  const old={phase:'DRAINING',runId:'round-1'},arena=terminal(),received=[];
  const battle={mode:'ranking',finalArena:arena},room={phase:'RESULTS',runId:old.runId,battle};
  const view={latest:frame(514),update:x=>received.push(x)};
  const session={attached:true,old,room,me:{role:'student',id:'1'},ranking:{view,liveId:'duel',tab:'live'}};
  const hold=(s=session,o=old)=>retainResult(s,o,clock);
  for(const extra of [{locked:true},{attached:false},{me:{role:'student',id:'3'}},{ranking:{tab:'quiz'}}])assert.ok(!hold({...session,...extra}));
  for(const extra of [{runId:'other'},{phase:'RESULTS'}])assert.ok(!hold(session,{...old,...extra}));
  for(const extra of [{id:'another'},{skipEndAnimation:true},{outcome:{reason:'void'}}]){
    battle.finalArena={...arena,...extra};assert.ok(!hold());
  }
  battle.finalArena=arena;doc.hidden=true;assert.ok(!hold());doc.hidden=false;
  assert.ok(hold());assert.equal(received.length,1);
  assert.ok(clock.start(arena,'duel',undefined,old.runId));
  t.mock.timers.tick(4499);assert.equal(count,0);t.mock.timers.tick(1);assert.equal(count,1);
  assert.ok(!hold());assert.equal(received.length,1);
  view.latest=arena;view.finish={start:performance.now()-3000};
  const cup={...session,ranking:null,me:{role:'teacher'},broadcast:{watchedId:'duel',views:new Map([['duel',{view}]])}};
  clock.reset();assert.ok(hold(cup,{...old,phase:'BATTLE'}));t.mock.timers.tick(1500);
  assert.equal(count,2);assert.equal(received.length,1);
  view.finish.start=performance.now()-4501;clock.reset();assert.ok(!hold(cup));
  clock.reset();view.finish.start=performance.now();assert.ok(hold(cup));
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(count,3);
  t.mock.timers.tick(5000);assert.equal(count,3);
});

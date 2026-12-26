import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import {Room} from '../apps/server/room.js';
import {RankingSession} from '../apps/server/ranking.js';
import {sealDuo,DUO_FRAME_INTERVAL} from '../apps/server/league316.js';
import {recordBattle,battleAwards} from '../apps/server/battle-awards.js';
import {createReplayFrameReader,validateReplayRecord} from '../packages/replay/frame-codec.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {summarizeEvents} from '../packages/sim/replay.js';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' ≠ '+y);
const total=rows=>rows.reduce((n,e)=>n+e.damage,0);
const builds=jobs=>jobs.map((classId,i)=>({
  ...signaturePreset('sig_'+classId,19,['aaaaaab','bbbbbbc','cccccca','abc'][i],i%2?'a':'b',3,'abca'[i]),
  id:'seat'+i,name:'같은 이름'
}));
function run(jobs,seed){
  const room=new Room('321321',0,'signature-v3'),league=new RankingSession(room,0);
  const line=builds(jobs);
  for(const p of line)room.students.set(p.id,{id:p.id,name:p.name});
  const settings={id:'match'+seed,mode:'duo',seed,duoParty:true,limitTicks:2400,outcomePolicy:'ranking'};
  const arena=createArena(line,settings);
  const m={arena,seed,builds:line,frames:[],events:[],lastSeq:0,storageBytes:8192,rawBytes:8192,maxDecodedFrameBytes:0};
  league.recordFrame(m);
  while(!arena.done){
    stepArena(arena);
    league.recordEvents(m,false);
    if(arena.tick%DUO_FRAME_INTERVAL===0||arena.done)league.recordFrame(m);
    assert.ok(!m.recordLimited);
  }
  const {bytes}=sealDuo(league,m);
  const replay=JSON.parse(inflateSync(bytes));
  const metrics=validateReplayRecord(replay);
  assert.ok(metrics.workingBytes<=2*1024*1024);
  assert.ok(replay.frames.length<=402);
  assert.ok(Buffer.byteLength(JSON.stringify({type:'ack',commandId:'x'.repeat(128),ok:true,data:replay}))<=2*1024*1024+128*1024);
  assert.equal(replay.snapshot.abilityRevision,28);
  return {arena,replay,settings,room};
}
for(const [jobs,seed] of [
  [['siege','judge','bido','angler'],32181],
  [['iai','bido','angler','judge'],32182]
]){
  test('X04–05 · '+jobs.join('/')+' exact outcomes, damage, skip and random-access round trip',async()=>{
    const {arena,replay,settings,room}=run(jobs,seed);
    const chart=recordBattle(room,arena);
    assert.equal(recordBattle(room,arena),chart);
    const {events,snapshot}=replay;
    for(const b of arena.balls){
      const hits=events.filter(e=>e.type==='hit'&&e.sourceId===b.id&&e.damage>0);
      const incoming=events.filter(e=>e.type==='hit'&&e.targetId===b.id&&e.damage>0);
      assert.ok(hits.every(e=>arena.index.get(e.targetId).teamId!==b.teamId));
      near(total(hits),b.damage);
      near(total(incoming),b.receivedDamage??0);
      near(Math.max(0,...hits.map(e=>e.damage)),b.largestHit??0);
      const row=room.battleBook.totals.get(b.id);
      near(row.dealt,b.damage);near(row.taken,b.receivedDamage??0);
      assert.equal(chart.find(x=>x.id===b.id).damage,Math.round(b.damage));
      assert.equal(summarizeEvents(events,b.id,snapshot.frozenBuilds).damage,Math.round(b.damage*10)/10);
    }
    const copy=createArena(snapshot.frozenBuilds,settings),observed=[];
    const reader=createReplayFrameReader(replay);
    try{
      const end=reader.length-1,mid=end>>1;
      const sample=await reader.get(mid);
      const final=await reader.get(end);
      assert.ok(sample.balls.some(b=>b.four));
      assert.equal(hash({frame:final,events,outcome:final.outcome}),replay.finalHash);
      assert.equal((await reader.get(0)).tick,0);
      assert.equal(hash(await reader.get(mid)),hash(sample));
      assert.ok(reader.cachedFrames<=2);
      while(!copy.done){
        stepArena(copy);observed.push(...copy.tickEvents);
        if(copy.tick===sample.tick){
          const frame=arenaSnapshot(copy,{sinceTick:reader.ticks[mid-1]});frame.events=[];
          assert.equal(hash(frame),hash(sample));
        }
      }
      assert.equal(hash(observed),hash(events));
      assert.equal(hash(copy.outcome),hash(replay.summary.outcome));
      assert.deepEqual(copy.results,arena.results);
    }finally{reader.close();}
  });
}
test('X04 · real HP apportionment of lethal simultaneous hits determines six awards and excludes overkill',()=>{
  const line=builds(['siege','judge']);
  const a=createArena(line,{seed:32183}),[b,t]=a.balls;
  const room={students:new Map(line.map(p=>[p.id,p]))};
  Object.assign(b,{x:55,y:70,vx:1,vy:0});Object.assign(t,{x:170,y:70,vx:1,vy:0,hp:3});
  const c=b.sig.adapter;
  for(const damage of [125,250])c.hit(c.root(damage),'siege-blast',damage);
  stepArena(a);
  assert.equal(a.outcome.winnerId,b.id);
  near(b.damage,3);near(t.receivedDamage,3);near(b.largestHit,2);
  recordBattle(room,a);recordBattle(room,a);
  const awards=battleAwards(room);
  assert.deepEqual(awards.map(row=>[row.key,row.value,...row.winners]),[
    ['dealt',3,b.id],['taken',3,t.id],['hit',2,b.id],['ko',1,b.id],['loss',1,t.id],['peace',0,t.id]
  ]);
});
test('X05 · actual rev25 first, middle and last packed examples use the current browser decoder without simulating',async()=>{
  const record=JSON.parse(await readFile(new URL('../docs/evidence-v3.21.0/records/rev25-frames.json',import.meta.url),'utf8'));
  assert.equal(record.snapshot.abilityRevision,25);
  const reader=createReplayFrameReader(record);
  try{
    for(const index of [1,2,0,1]){
      const frame=await reader.get(index);
      assert.equal(hash(frame),record.frameHashes[index]);assert.ok(reader.cachedFrames<=2);
    }
  }finally{reader.close();}
});
test('X05 · full forty-second ranked duel fits 401 frames, cached reads and replay response',async t=>{
  const room=new Room('321322',0,'signature-v3');
  const pupils=['재판 하나','재판 둘'].map(name=>{
    const p=room.add(name);p.socket={readyState:1};return p;
  });
  room.dispatch(room.teacher,{type:'start',commandId:'start',runId:room.runId},0);
  room.tick(120000);
  const league=room.ranking;
  for(const p of pupils){
    const slot=p.inventory.slots[0];
    Object.assign(slot,signaturePreset('sig_judge',19,'c','a'));
    p.queue={slotId:0,build:{...slot,id:p.id,name:p.name}};
  }
  const match=league.startMatch(...pupils);
  match.seed=3229;
  match.arena=createArena(match.builds,{id:match.id,seed:match.seed,outcomePolicy:'ranking',limitTicks:2400});
  Object.assign(match,{frames:[],storageBytes:8192,rawBytes:8192,maxDecodedFrameBytes:0});
  league.recordFrame(match);
  for(let i=1;i<=450&&league.active.size;i++)room.tick(120000+i*100);
  assert.equal(match.status,'complete');
  const replay=league.replay(pupils[0],match.id);
  assert.equal(replay.summary.durationTicks,2400);assert.equal(replay.frames.length,401);
  const reader=createReplayFrameReader(replay);
  try{
    const end=await reader.get(400);
    assert.equal(end.tick,2400);assert.deepEqual(end.outcome,match.arena.outcome);
    assert.equal((await reader.get(200)).tick,1200);assert.equal((await reader.get(0)).tick,0);
    assert.equal(hash(await reader.get(400)),hash(end));assert.ok(reader.cachedFrames<=2);
    const bytes=Buffer.byteLength(JSON.stringify({type:'ack',commandId:'0'.repeat(128),ok:true,data:replay}));
    assert.ok(reader.workingBytes<=2097152);assert.ok(bytes<=2228224);
    t.diagnostic(JSON.stringify({seed:3229,frames:reader.length,workingBytes:reader.workingBytes,responseBytes:bytes}));
  }finally{reader.close();}
});
test('X04 · third golden goal preempts a pending execution, preserves both HP bars and credits the finish once',()=>{
  const line=builds(['golden','judge']);
  const arena=createArena(line,{seed:32184}),[striker,judge]=arena.balls;
  const room={students:new Map(line.map(p=>[p.id,p]))};
  Object.assign(striker,{x:42,y:66});
  Object.assign(judge,{x:arena.width-judge.r-.5,y:114,vx:176,vy:0});
  const f=striker.sig.state.v315;
  f.goals=2;
  f.goal={wall:'right',x:arena.width,y:114,width:60};
  f.shot={id:'golden',targetId:judge.id,at:0,until:108,goal:{...f.goal}};
  const c=judge.sig.adapter;
  striker.hp=10;
  c.hit(c.root(100),'judge-verdict',100);
  stepArena(arena);
  assert.equal(arena.outcome.reason,'golden_goal');assert.equal(arena.outcome.goals[striker.id],3);
  assert.equal(striker.hp,10);assert.equal(judge.hp,judge.maxHp);
  assert.equal(arena.tickEvents.some(e=>e.type==='ko'||e.type==='hit'),false);
  recordBattle(room,arena);recordBattle(room,arena);
  const scores=Object.fromEntries(battleAwards(room).map(x=>[x.key,x]));
  assert.deepEqual(scores.ko.winners,[striker.id]);assert.deepEqual(scores.loss.winners,[judge.id]);
  assert.equal(scores.ko.value,arena.tick);assert.equal(scores.hit,undefined);
});

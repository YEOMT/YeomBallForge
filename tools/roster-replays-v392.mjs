// node tools/roster-replays-v392.mjs [directory] [--verify]
// Capture ranking records from disposable 2-seat rooms. --verify rechecks
// the published seeds, receipts and compressed frames without replacing files.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {Room} from '../apps/server/room.js';
import {RANKING_RULES} from '../apps/server/ranking.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,SIGNATURE_META} from '../packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {attackName} from '../packages/sim/attack-names.js';
import {createReplayFrameReader,validateReplayRecord} from '../packages/replay/frame-codec.js';
import {verifyReplayHash} from '../public/auto-broadcast.js';

const PURE='sig_pure_basic',GOLD='sig_golden_spin',VAMP='sig_vampire';
const cases=[[PURE,PURE],[GOLD,VAMP],[VAMP,PURE]];
const dir=process.argv.slice(2).find(s=>!s.startsWith('--'))??'docs/evidence-v3.9.2/replays';
const verify=process.argv.includes('--verify');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const {frameEveryTicks,recordMaxTicks}=RANKING_RULES;
const index=[];
assert.equal(SIGNATURE_META.abilityRevision,11);

function capture(jobs){
  const room=new Room('000000',0,SIGNATURE_META.rulesetId);
  const players=jobs.map((job,i)=>{
    const p=room.add(SIGNATURE_CLASSES[job].n[0]+(i+1));
    p.socket={readyState:1};
    return p;
  });
  room.startQuiz(0);
  room.advance(0);
  players.forEach((p,i)=>{
    const build=signaturePreset(jobs[i],19,i?'cbacbab':'abcabca',i?'b':'a',2);
    Object.assign(p.inventory.slots[0],build);
  });
  room.advance(0);
  const league=room.ranking;
  for(const p of players){
    const {instanceId,revision}=p.inventory.slots[0];
    league.queue(p,0,instanceId,revision);
  }
  league.startMatch(...players);
  const id=players[0].currentMatch;
  // Advance through the unmodified server clock. All 60 Hz steps, including
  // overkill settlement, are performed by RankingSession.tick.
  for(let now=100;league.active.size&&now<=50000;now+=100)room.tick(now);
  assert.equal(league.completed.size,1);
  const record=league.replay(room.teacher,id);
  assert.equal(record.summary.status,'complete');
  assert.ok(!('unavailableReason' in record));
  for(const p of players){
    assert.ok(p.recentMatches.includes(id));
    assert.equal(league.replay(p,id).finalHash,record.finalHash);
    assert.equal(p.wins,Number(p.id===record.summary.winnerId));
    assert.equal(p.losses,1-p.wins);
  }
  return record;
}

// Select an actual decisive contact. This chooses demonstration clips only,
// never a sample for win-rate or damage statistics.
function mark(record){
  const {events,snapshot:{frozenBuilds:[owner]}}=record;
  const own=events.filter(e=>e.sourceId===owner.id);
  const kind=owner.classId===PURE?'body':owner.classId===GOLD?'steelball-impact':'fang-impact';
  const shots=own.filter(e=>e.type==='hit'&&e.kind===kind&&e.damage>0&&e.tick>=90);
  const hits=shots.map(hit=>{
    const linked=own.filter(e=>hit.rootAttackId&&e.rootAttackId===hit.rootAttackId);
    const heal=linked.find(e=>e.kind==='vampire-heal'&&e.healAmount>0);
    const bounce=linked.find(e=>e.kind==='steelball-wall'&&e.tick<=hit.tick);
    return {hit,heal,bounce,linked};
  }).filter(({heal})=>owner.classId!==VAMP||heal);
  hits.sort((x,y)=>Number(!!y.bounce)-Number(!!x.bounce)||
    (y.heal?.healAmount??0)-(x.heal?.healAmount??0)||y.hit.damage-x.hit.damage);
  return hits[0];
}

function verifyEvents(record){
  for(const [i,e] of record.events.entries()){
    assert.equal(e.seq,i+1);
    assert.ok(Number.isInteger(e.tick)&&e.tick>=0&&e.tick<=record.summary.durationTicks);
  }
  for(const build of record.snapshot.frozenBuilds){
    const own=record.events.filter(e=>e.sourceId===build.id);
    const hits=own.filter(e=>e.type==='hit');
    if(build.classId===PURE){
      assert.ok(!own.some(e=>['skill','heal','shot','field'].includes(e.type)||e.type.startsWith('signature')));
      assert.ok(hits.every(e=>e.kind==='body'&&!e.abilityId));
    }
    const paid=new Map(),healed=new Set(),casts=new Map();
    for(const e of own){
      const root=e.rootAttackId;
      if(['steelball-release','fang-warning'].includes(e.kind)){
        assert.ok(root);
        casts.set(root,e.tick);
      }
      if(e.type==='hit'&&['steelball-impact','fang-impact'].includes(e.kind)){
        assert.ok(root&&casts.get(root)<=e.tick);
        assert.ok(e.abilityId&&e.targetId&&e.targetId!==build.id);
        assert.ok(Number.isFinite(e.x)&&Number.isFinite(e.y));
        if(e.damage>0)paid.set(root,e.damage);
      }
      if(e.type==='heal'&&e.kind==='vampire-heal'){
        assert.equal(build.classId,VAMP);
        assert.ok(root&&paid.has(root)&&!healed.has(root));
        assert.ok(Math.abs(paid.get(root)-e.actualDamage)<=.11&&e.healAmount>0&&e.healAmount<=e.actualDamage+.11);
        healed.add(root);
      }
    }
  }
}

// Recreate this exact current-version arena only. Historical captures are
// verified in tests/v392-archive.test.js without running them on new rules.
async function inspect(record){
  const {snapshot,summary,events,frames,finalHash,matchId}=record;
  const {bytes,workingBytes}=validateReplayRecord(record);
  const {frozenBuilds,seed}=snapshot;
  for(const [key,value] of Object.entries(SIGNATURE_META))assert.equal(snapshot[key],value);
  assert.equal(summary.finalHash,finalHash);
  verifyEvents(record);
  const arena=createArena(frozenBuilds,{seed,id:matchId,mode:'duel',outcomePolicy:'ranking',limitTicks:recordMaxTicks});
  const frameHash=createHash('sha256');
  const reader=createReplayFrameReader(record);
  let n=0,eventIndex=0,highestCache=0;
  try{
    const last=await reader.get(reader.length-1);
    await verifyReplayHash(record,last);
    assert.equal(last.outcome.winnerId,summary.winnerId);
    assert.equal(digest({frame:last,events,outcome:last.outcome}),finalHash);
    // Seek out of order, then consume the entire delayed stream.
    await reader.get(Math.floor(reader.length/2));
    for(;;){
      if(arena.tick%frameEveryTicks===0||arena.done){
        const live=arenaSnapshot(arena,{sinceTick:frames[n-1]?.tick});
        live.events=[];
        const decoded=await reader.get(n);
        assert.equal(decoded.abilityRevision,11);
        assert.equal(decoded.combatVersion,'3.9.2');
        assert.equal(digest(decoded),digest(live),'authoritative frame '+arena.tick);
        assert.equal(digest(unpackFrame(frames[n])),digest(live),'server frame '+arena.tick);
        frameHash.update(JSON.stringify(decoded));
        highestCache=Math.max(highestCache,reader.cachedFrames);
        n++;
      }
      if(arena.done)break;
      stepArena(arena);
      assert.ok(!arena.eventOverflow);
      for(const e of arena.tickEvents){
        assert.equal(digest(e),digest(events[eventIndex++]),'event '+e.seq);
      }
    }
    assert.equal(n,frames.length);
    assert.equal(eventIndex,events.length);
    assert.equal(arena.tick,summary.durationTicks);
    assert.equal(arena.outcome.winnerId,summary.winnerId);
    assert.ok(highestCache<=2);
  }finally{reader.close();}
  const {hit,linked,heal,bounce}=mark(record);
  const name=attackName(hit,frozenBuilds);
  assert.notEqual(name,'기타 피해');
  return {classId:frozenBuilds[0].classId,opponent:frozenBuilds[1].classId,revision:snapshot.abilityRevision,
    kind:hit.kind,seed,tick:hit.tick,damage:hit.damage,name,rootAttackId:hit.rootAttackId,
    linked:linked.map(e=>({tick:e.tick,kind:e.kind,seq:e.seq})),
    healed:heal?.healAmount??0,ricochet:!!bounce,frames:n,frameSHA:frameHash.digest('hex'),
    events:eventIndex,eventSHA:digest(events),duration:arena.tick,winner:summary.winnerId,
    bytes,workingBytes,highestCache,finalHash};
}

function sideChecks(){
  const rows=[];
  const jobs=[PURE,GOLD,VAMP];
  for(const [i,left] of jobs.entries())for(const right of jobs.slice(i)){
    for(const order of [[0,1],[1,0]]){
      const builds=[left,right].map((k,j)=>({
        ...signaturePreset(k,19,j?'bac':'abc',j?'b':'a',2),id:String(j),name:k+j
      }));
      const start=()=>createArena(order.map(j=>builds[j]),{id:'identity',mode:'duel',outcomePolicy:'ranking',seed:392419});
      const a=start(),b=start();
      const events=[];
      assert.equal(a.abilityRevision,11);
      while(!a.done){
        stepArena(a);stepArena(b);
        assert.equal(digest(a.tickEvents),digest(b.tickEvents));
        assert.ok(!a.eventOverflow);
        events.push(...a.tickEvents);
      }
      assert.deepEqual(a.outcome,b.outcome);
      assert.deepEqual(a.results,b.results);
      assert.ok(['0','1'].includes(a.outcome.winnerId));
      verifyEvents({snapshot:{frozenBuilds:builds},summary:{durationTicks:a.tick},events});
      rows.push({classes:order.map(j=>builds[j].classId),sides:order,tick:a.tick,reason:a.outcome.reason,
        seed:392419,winner:a.outcome.winnerId,eventSHA:digest(events),resultSHA:digest(a.results)});
    }
  }
  return rows;
}

const parity=sideChecks();
if(!verify)mkdirSync(dir,{recursive:true});
for(const [classId,opponent] of cases){
  const file=join(dir,classId+'.json.gz');
  if(!verify){
    let chosen;
    for(let i=0;i<30;i++){
      const record=capture([classId,opponent]);
      const highlight=mark(record);
      if(!highlight)continue;
      chosen=record;
      if(classId!==GOLD||highlight.bounce)break;
    }
    assert.ok(chosen,'no qualifying showcase: '+classId);
    writeFileSync(file,gzipSync(JSON.stringify(chosen)));
  }
  const record=JSON.parse(gunzipSync(readFileSync(file)));
  const row=await inspect(record);
  assert.equal(row.classId,classId);
  assert.equal(row.opponent,opponent);
  index.push(row);
  console.log(classId,row.kind,row.tick,row.name,row.damage,row.finalHash);
}
for(const [name,rows] of [['index',index],['sides',parity]]){
  const file=join(dir,name+'.json');
  if(verify)assert.deepEqual(rows,JSON.parse(readFileSync(file)));
  else writeFileSync(file,JSON.stringify(rows,null,2)+'\n');
}
console.log('PASS:',index.length,'ranking replays,',parity.length,'deterministic ordered trials');

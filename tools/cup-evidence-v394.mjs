// Local, accelerated server time. No network or wall-time performance claims.
import {Room} from './connected-room.js';
import {cupFields} from './cup-controls.mjs';
import {arenaSnapshot} from '../packages/sim/index.js';
import {SIGNATURE_RULESET,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';

const evidence=[];
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
for(const size of [2,3,8,16,30]){
  const room=new Room('394822',0,SIGNATURE_RULESET);
  const host=room.teacher,students=Array.from({length:size},(_,i)=>room.add('검증'+(i+1)));
  let now=0,serial=0;
  const tick=ms=>room.tick(now+=ms);
  const send=(type,args={},actor=host)=>room.dispatch(actor,{runId:room.runId,type,
    commandId:'audit'+(++serial),...cupFields(room),...args},now);
  const report={size,rounds:[],watchFromZero:0,replayAfterKO:0,
    largestBattle:0,largestState:0,peakRoundPayload:0,peakMatchPayload:0,peakMatches:0,peakRss:0};
  const frame=p=>{
    const packet=room.battlePacket(p);
    assert.ok(packet.battle.arenas.length<=1);
    report.largestBattle=Math.max(report.largestBattle,bytes(packet));
    return packet.battle;
  };
  const classes=Object.keys(SIGNATURE_CLASSES);
  send('settings',{mode:'tournament'});send('start');send('advance',{confirm:true});
  students.forEach((p,i)=>Object.assign(p.inventory.slots[0],signaturePreset(classes[i%classes.length],19,'abc','b',2)));
  send('advance',{confirm:true});
  const c=room.competition,cup=room.cup;
  report.byes=c.bracket.filter(r=>r.bye).length;
  let verified=0;
  while(room.phase!=='RESULTS'&&report.rounds.length<6){
    assert.equal(cup.stage,'round-intro');
    assert.equal(cup.recordings.size,0);
    tick(4000);
    const first=c.active[0];
    const replay=id=>{
      send('watch',{matchId:id,restart:true});
      const f=frame(host);
      assert.equal(f.arenas[0].tick,0);
      assert.equal(f.countdownRemainingMs,3000);
      report.watchFromZero++;
    };
    replay(first.id);
    if(c.active.length>1){replay(c.active[1].id);replay(first.id);}
    const done=new Set();
    let n=0;
    for(;cup.stage==='round-live'&&n<1000;n++){
      tick(250);
      report.peakMatches=Math.max(report.peakMatches,c.active.length);
      if(!(n%20))report.peakRss=Math.max(report.peakRss,process.memoryUsage().rss);
      for(const arena of c.active){
        if(done.has(arena.id))continue;
        const own=frame(room.students.get(arena.balls[0].id));
        assert.equal(own.cupPresentation.view,'own');
        assert.equal(own.arenas[0].id,arena.id);
        if(arena.done){
          done.add(arena.id);
          assert.equal(JSON.stringify(own.arenas[0].events),JSON.stringify(arenaSnapshot(arena).events));
          assert.equal(own.arenas[0].tick,arena.tick);
          assert.equal(own.arenas[0].outcome.winnerId,arena.outcome.winnerId);
        }
      }
    }
    assert.equal(cup.stage,'last-ko-hold');
    const records=[...cup.recordings.values()];
    assert.equal(done.size,records.length);
    verified+=records.length;
    assert.equal(room.completedDuels.size,verified);
    const last=c.active.find(a=>cup.ended.get(a.id)===cup.clock);
    tick(4499);
    assert.equal(frame(room.students.get(last.balls[1].id)).cupPresentation.view,'own');
    tick(1);
    assert.equal(cup.stage,'round-results');
    const before=JSON.stringify([...c.totals]);
    for(const r of records){
      assert.equal(r.frames[0].tick,0);
      assert.equal(r.frames.at(-1).tick,r.head);
      assert.equal(r.result.winnerId,room.duelReports.get(r.id).winnerId);
      assert.ok(Object.isFrozen(r.frames));
      replay(r.id);report.replayAfterKO++;
    }
    const viewing=records.at(-1);
    tick(3000);tick(500);
    const shared=frame(host);
    for(const p of [host,...students]){
      const f=frame(p);
      assert.equal(f.cupPresentation.view,'host');
      assert.equal(f.cupPresentation.playbackId,shared.cupPresentation.playbackId);
      assert.deepEqual(f.arenas[0],shared.arenas[0]);
      report.largestState=Math.max(report.largestState,bytes(room.state(p,now)));
    }
    const end=viewing.head*1000/60;
    tick(Math.ceil(end-500));
    assert.equal(frame(host).arenas[0].outcome.winnerId,viewing.result.winnerId);
    tick(4500);
    assert.equal(frame(host).bracket.find(m=>m.id===viewing.id).viewState,'watched');
    assert.equal(JSON.stringify([...c.totals]),before);
    assert.equal(cup.stage,'round-results');
    const total=records.reduce((s,r)=>s+r.bytes,0);
    report.peakRoundPayload=Math.max(report.peakRoundPayload,total);
    report.peakMatchPayload=Math.max(report.peakMatchPayload,...records.map(r=>r.bytes));
    report.rounds.push({round:c.round,matches:records.length,base64Bytes:total});
    assert.ok(total<=64*1024*1024&&report.largestBattle<=128*1024);
    send('advance',{confirm:true});
  }
  assert.equal(cup.recordings.size,0);
  assert.equal(room.phase,'RESULTS');
  assert.equal(verified,size-1);
  assert.equal(c.results.tournament.filter(x=>x.rank===1).length,1);
  report.settled=verified;
  evidence.push(report);
  console.log(size,verified,report.peakRoundPayload,report.largestBattle,report.largestState);
}
writeFileSync('docs/evidence-v3.9.4/cup-recordings.json',JSON.stringify({
  scenario:'Accelerated in-memory Room. Lv.22, rotating classes, 250 ms per call, no sockets. Base64 body lengths exclude headers, builds, decoded cache and VM overhead. RSS sampled across scenarios, not isolated.',
  evidence
},null,2)+'\n');

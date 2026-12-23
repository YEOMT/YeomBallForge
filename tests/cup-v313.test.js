import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Room} from '../tools/connected-room.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createCompetition} from '../packages/sim/index.js';
import {CupPresentation} from '../apps/server/cup-presentation.js';

function run(skip){
  const room=new Room('313000',0,'signature-v3');
  const players=['sig_daldong','sig_shooter','sig_rebound','sig_twin_shadow'].map((job,i)=>({
    ...signaturePreset(job,19,'bacabca',i%2?'a':'b',3,'a'),id:'p'+i,name:'P'+i}));
  room.competition=createCompetition(players,'tournament',313,'cup-test');
  const cup=room.cup=new CupPresentation(room);
  room.setPhase('LOCKED',0,4);
  let now=0,serial=0;
  const tick=ms=>room.tick(now+=ms);
  const cmd=(type,matchId,extra={})=>room.dispatch(room.teacher,{type,matchId,commandId:String(++serial),
    runId:room.runId,phaseRevision:room.phaseRevision,stageId:cup.stageId,
    channelRevision:cup.channelRevision,round:cup.c.round,...extra},now);
  tick(4000);
  const a=cup.c.active[0],id=a.id;
  cmd('watch',id);
  assert.throws(()=>cmd('cupSkipResult',id));
  tick(3001);
  const rec=cup.recordings.get(id);
  if(skip){
    assert.throws(()=>cmd('cupSkipResult','other'));
    assert.throws(()=>cmd('cupSkipResult',id,{channelRevision:-1}));
    const ack=cmd('cupSkipResult',id,{commandId:'skip'});
    assert.deepEqual(cmd('cupSkipResult',id,{commandId:'skip'}),ack);
    assert.throws(()=>cmd('watch',null));
    assert.throws(()=>cmd('cupSkipResult',id));
  }
  for(let i=0;i<2400&&!rec.result;i++){
    const start=a.tick;tick(skip?17:250);
    assert.ok(a.tick-start<=(skip?122:15));
  }
  assert.ok(rec.result);
  if(skip){
    assert.ok(cup.skipHold);
    const frame={bracket:structuredClone(cup.c.bracket)};
    const peer=frame.bracket.find(m=>cup.delayedResults.has(m.id));
    assert.ok(peer);peer.done=true;peer.winnerId=peer.ids[0];
    cup.present(frame,room.teacher);
    assert.equal(peer.done,false);assert.equal(peer.winnerId,undefined);
    assert.equal(frame.arenas[0].tick,rec.head);
    tick(1801);assert.equal(cup.delayedResults,null);
    assert.equal(cup.skipHold,false);
  }
  for(let i=0;i<240&&cup.stage!=='round-results';i++)tick(250);
  assert.equal(cup.stage,'round-results');
  const competitionTick=cup.c.tick;
  cmd('watch',id,{restart:true});tick(3001);
  assert.ok(cup.canSkip());
  cmd('cupSkipResult',id);
  assert.ok(cup.skipHold);assert.equal(cup.c.tick,competitionTick);
  assert.equal(cup.c.round,1);assert.equal(room.duelReports.size,2);
  assert.equal(room.duelReports.get(id).damageChart.length,2);
  assert.deepEqual(room.frame(room.teacher).damageChart,room.duelReports.get(id).damageChart);
  return {result:rec.result,tick:rec.head,hp:a.balls.map(b=>b.hp),
    sha256:createHash('sha256').update(JSON.stringify(rec.frames)).digest('hex')};
}
test('v313 · cup live skip and finished recording seek keep natural verdict and bytes',()=>{
  assert.deepEqual(run(true),run(false));
});

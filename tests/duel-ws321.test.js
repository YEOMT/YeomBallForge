import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID,createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from '../tools/ws-client.js';
import {cupFields} from '../tools/cup-controls.mjs';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {createReplayFrameReader} from '../packages/replay/frame-codec.js';

// Only the forge outcome and passage of classroom time are fixtures. Every
// invitation, response, reconnection, replay chunk and final uses the wire.
test('X03 · solo consent, resume, replay and a teacher-led cup over local WebSockets',{timeout:180000},async t=>{
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const password=randomUUID();
  const app=createGameServer({production:false,password,origins:[]});
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  const peers=new Set();
  t.after(async()=>{for(const p of peers)p.disconnect();await app.close();});
  const send=(p,type,fields={})=>p.send(type,{phaseRevision:p.state?.room.phaseRevision,
    connectionEpoch:p.seat?.connectionEpoch,...fields},randomUUID(),25000);
  const until=async(check,label,pace=180)=>{
    const end=performance.now()+65000;
    while(!check()){
      assert.ok(performance.now()<end,'timeout at '+label);
      now+=pace;
      await sleep(20);
    }
  };
  async function enter(type,details){
    const p=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');
    peers.add(p);
    p.seat=await send(p,type,{...SIGNATURE_HANDSHAKE,...details});
    await until(()=>p.state?.me.id===p.seat.playerId,type);
    return p;
  }
  const host=await enter('create',{password}),code=host.seat.code;
  const room=app.rooms.get(code);
  const left=await enter('join',{code,name:'첫 번째'});
  const right=await enter('join',{code,name:'두 번째'});
  const phase=key=>until(()=>[...peers].every(p=>p.state?.room.phase===key),key);
  await send(host,'settings',{partyMode:'solo',mode:'ranking',finalTournament:true});
  await send(host,'start');await phase('QUIZ');
  await send(host,'advance',{confirm:true});await phase('FORGE');
  for(const [p,id] of [[left,'sig_siege'],[right,'sig_judge']]){
    const slot=room.students.get(p.seat.playerId).inventory.slots[0];
    Object.assign(slot,signaturePreset(id,19,'abc','a',3,'b'));
  }
  await send(host,'advance',{confirm:true});await phase('ACTIVE');
  const own=left.state.me.inventory.slots[0];
  const {inviteId}=await send(left,'challenge',{targetId:right.seat.playerId,...signatureRef(own)});
  await until(()=>right.state.me.incomingChallenge?.inviteId===inviteId,'challenge');
  assert.equal(room.ranking.active.size,0);
  assert.equal(host.state.me.incomingChallenge,undefined);
  const {matchId}=await send(right,'challengeRespond',{inviteId,accept:true});
  const match=room.ranking.active.get(matchId);
  assert.ok(match);
  await until(()=>match.arena.tick>=72,'live match');
  peers.delete(left);
  const back=await enter('resume',{code,token:left.seat.token});
  assert.equal(back.state.me.currentMatch,matchId);
  assert.equal(room.ranking.active.get(matchId),match);
  assert.equal(room.ranking.active.size,1);
  assert.equal(back.state.me.inventory.slots[0].classId,'sig_siege');
  await until(()=>room.ranking.active.size===0,'settlement',240);
  assert.equal(match.status,'complete');
  const replay=await send(back,'replay',{matchId});
  assert.equal(replay.snapshot.abilityRevision,27);
  const reader=createReplayFrameReader(replay);
  try{
    const frame=await reader.get(reader.length-1);
    assert.deepEqual(frame.outcome,match.arena.outcome);
    assert.equal(createHash('sha256').update(JSON.stringify({frame,events:replay.events,outcome:frame.outcome})).digest('hex'),replay.finalHash);
    assert.equal((await reader.get(0)).tick,0);
  }finally{reader.close();}
  await send(host,'endSession',{confirm:true});
  await until(()=>room.cup?.stage==='round-live','cup kick-off');
  await phase('BATTLE');
  const final=room.competition.active[0];
  assert.deepEqual(final.balls.map(b=>b.classId).sort(),['sig_judge','sig_siege']);
  await until(()=>room.cup.stage==='round-results'&&room.cup.snapshot().canAdvance,'cup result',240);
  await send(host,'advance',{confirm:true,...cupFields(room)});
  await phase('RESULTS');
  assert.ok(host.state.room.results.battleAwards.length>=4);
  assert.equal(room.competition.results.tournament[0].id,final.outcome.winnerId);
  t.diagnostic(JSON.stringify({league:{seed:match.seed,ticks:match.arena.tick,frames:reader.length,workingBytes:reader.workingBytes},
    final:{seed:final.seed,ticks:final.tick}}));
});

import {commandFields} from './commands-v24.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Room} from '../tools/connected-room.js';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from '../tools/ws-client.js';
import {PROTOCOL_VERSION,checkCompatibility} from '../packages/protocol/index.js';
import {CONTENT_VERSION} from '../packages/content/balls.js';
import {RULESET_VERSION} from '../packages/sim/index.js';
const fixture=(count=2)=>{const r=new Room('230000',0),students=Array.from({length:count},(_,i)=>r.add('학생'+i));r.startQuiz(0);r.advance(0);r.advance(0);let seq=0;return {r,students,op:(p,type,at=0,fields={})=>r.dispatch(p,{runId:r.runId,commandId:'c'+(++seq),type,...commandFields(p,type,fields)},at)};};
test('ending a paused class resumes only its drain clock and settles accepted matches once',()=>{
 const {r,students:[a,b],op}=fixture();op(a,'queue',0,{slotId:0});op(b,'queue',0,{slotId:0});r.tick(1000);op(r.teacher,'pause',1000);const t=r.ranking.clockMs;const match=[...r.ranking.active.values()][0],before=match.arena.tick;r.tick(50000);assert.equal(match.arena.tick,before);
 op(r.teacher,'endSession',50000,{confirm:true});assert.equal(r.phase,'DRAINING');assert.equal(r.paused,false);assert.equal(r.ranking.clockMs,t);assert.equal(r.deadline,95000);assert.throws(()=>op(a,'enhance',50001,{slotId:0}),/지금은/);
 r.tick(50020);assert.ok(match.arena.tick>before);for(let now=50200;now<=95200&&r.phase!=='RESULTS';now+=200)r.tick(now);assert.equal(r.phase,'RESULTS');assert.equal(r.ranking.completed.size,1);assert.equal(a.recentMatches.length,1);const rating=a.rating;r.tick(100000);assert.equal(a.rating,rating);
});
test('state/frame ordering remains monotonic across pause, reset and a new classroom run',()=>{
 const {r,students:[a],op}=fixture(1);const initial=r.state(a,0),frame=r.battlePacket(a);assert.ok(frame.stateSeq>initial.room.stateSeq);op(r.teacher,'pause',100);const paused=r.state(a,100);assert.ok(paused.room.phaseRevision>initial.room.phaseRevision);op(r.teacher,'endSession',300,{confirm:true});r.tick(301);assert.equal(r.phase,'RESULTS');
 const old=r.state(a,301);op(r.teacher,'rematch',302);const reset=r.state(a,302);assert.notEqual(reset.room.runId,old.room.runId);assert.ok(reset.room.runGeneration>old.room.runGeneration);assert.ok(reset.room.stateSeq>old.room.stateSeq);op(r.teacher,'start',303);assert.equal(a.inventory.tickets,10);assert.equal(a.rating,1000);assert.throws(()=>r.dispatch(a,{type:'queue',slotId:0,commandId:'late',runId:old.room.runId},304),/이전 경기/);
});
test('RESULTS and DRAINING cannot mutate selectedSlot; read-only views never need that command',()=>{
 const {r,students:[a],op}=fixture(1);op(a,'createBall',0,{slotId:1});op(a,'selectSlot',0,{slotId:0});op(r.teacher,'endSession',0,{confirm:true});assert.throws(()=>op(a,'selectSlot',0,{slotId:1}),/지금은/);r.tick(1);assert.equal(r.phase,'RESULTS');assert.throws(()=>op(a,'selectSlot',1,{slotId:1}),/지금은/);assert.equal(a.inventory.selectedSlotId,0);assert.equal(r.state(a,1).me.inventory.slots.length,2);
});
test('tournament spectators cannot request another player arena or follow a winner after their match',()=>{
 const r=new Room('230001',0);r.settings.mode='tournament';const p=Array.from({length:8},(_,i)=>r.add('관전'+i));r.startQuiz(0);r.advance(100);r.advance(200);r.advance(300);
 const own=r.competition.active.find(a=>a.balls.some(b=>b.id===p[0].id)),other=r.competition.active.find(a=>a!==own);
 assert.throws(()=>r.dispatch(p[0],{runId:r.runId,commandId:'bad-watch',type:'watch',matchId:other.id},301),/자신의/);assert.equal(r.frame(p[0]).arenas[0].id,own.id);
 r.competition.active=[other];assert.deepEqual(r.frame(p[0]).arenas,[]);r.teacher.focus=other.id;assert.equal(r.frame(r.teacher).arenas[0].id,other.id);
});
test('compatibility requires matching protocol, content and combat before room creation or joining',async t=>{
 const expected={contentVersion:CONTENT_VERSION,combatVersion:RULESET_VERSION};assert.throws(()=>checkCompatibility({},expected),e=>e.code==='VERSION_MISMATCH');
 const app=createGameServer({password:'v23-test-only'});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());const peer=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');
 for(const fields of [{version:3},{contentVersion:'2.2.0'},{combatVersion:'old'},{version:undefined}])await assert.rejects(peer.send('create',{password:'v23-test-only',...fields}),/새로고침/);
 assert.equal(app.rooms.size,0);const identity=await peer.send('create',{password:'v23-test-only'});assert.equal(identity.version,PROTOCOL_VERSION);assert.equal(identity.contentVersion,CONTENT_VERSION);assert.equal(identity.combatVersion,RULESET_VERSION);await peer.until(p=>p.state);assert.ok(peer.state.room.stateSeq>0);
 const response=await fetch('http://127.0.0.1:'+app.server.address().port+'/packages/sim/hero-contracts.js');assert.equal(response.status,200);
});

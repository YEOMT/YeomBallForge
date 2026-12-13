import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {stepArena,arenaSnapshot,AUTHORITATIVE_EVENTS_PER_TICK} from '../packages/sim/arena.js';

function match(){const room=new Room('230999',0),people=[room.add('기록1'),room.add('기록2')];room.startQuiz(0);room.advance(0);room.advance(0);for(const [i,p]of people.entries())room.dispatch(p,{type:'queue',slotId:0,instanceId:p.inventory.slots[0].instanceId,buildRevision:p.inventory.slots[0].revision,runId:room.runId,commandId:'queue'+i},0);return {room,people,m:[...room.ranking.active.values()][0]};}
// Explicit simultaneous-impact stress fixture. Every queued impact takes the
// same authoritative damage/KO/event path as a real attack; it is not a natural
// combat balance sample and does not change runtime tuning.
function burst(m,n){const b=m.arena.balls[0];for(let i=0;i<n;i++)m.arena.pending.push({target:b,source:null,kind:'stress-impact',power:.001,nx:0,ny:0,x:b.x,y:b.y,attackId:'burst/'+i,reactive:true});stepArena(m.arena);}

test('a simultaneous burst retains every authoritative event while display ring stays at 128',()=>{
 const {room,m}=match();burst(m,180);assert.equal(m.arena.events.length,128);assert.equal(arenaSnapshot(m.arena).events.length,128);
 assert.ok(m.arena.tickEvents.length>=180);assert.equal(m.arena.eventOverflow,false);room.ranking.recordEvents(m);
 assert.equal(m.lastSeq,m.arena.seq);assert.ok(m.events.filter(e=>e.kind==='stress-impact').length===180);
 assert.equal(m.events[0].seq,1);for(let i=1;i<m.events.length;i++)assert.equal(m.events[i].seq,m.events[i-1].seq+1);
 const length=m.events.length;room.ranking.recordEvents(m);assert.equal(m.events.length,length,'duplicate draining is idempotent');
 stepArena(m.arena);room.ranking.recordEvents(m);assert.equal(m.arena.eventOverflow,false);assert.ok(m.arena.tickEvents.length<180,'per-tick batch does not grow across frames');assert.ok(room.ranking.active.has(m.id));
});

test('authoritative burst safety cap explicitly voids the match and never awards Elo or a complete replay',()=>{
 const {room,m,people}=match();burst(m,AUTHORITATIVE_EVENTS_PER_TICK+10);assert.equal(m.arena.tickEvents.length,AUTHORITATIVE_EVENTS_PER_TICK);assert.equal(m.arena.eventOverflow,true);
 room.ranking.recordEvents(m);assert.equal(room.ranking.active.has(m.id),false);assert.deepEqual(people.map(p=>p.rating),[1000,1000]);
 const replay=room.ranking.replay(people[0],m.id);assert.equal(replay.summary.status,'void');assert.match(replay.unavailableReason,/원본 사건 한도/);assert.equal(replay.summary.winnerId,null);
});

test('skipping an authoritative drain is detected as a gap and cannot silently make a replay',()=>{
 const {room,m,people}=match();burst(m,2);burst(m,2);room.ranking.recordEvents(m);
 const replay=room.ranking.replay(people[0],m.id);assert.equal(replay.summary.status,'void');assert.match(replay.unavailableReason,/순서 누락/);assert.equal(people[0].rating,1000);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Room} from '../tools/connected-room.js';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from '../tools/ws-client.js';
import {commandFields} from './commands-v24.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {validateReplayRecord} from '../packages/replay/frame-codec.js';
import {EndPresentation,FINISH_MS,VICTORY_MS,hasDuelResult} from '../public/end-presentation.js';

function setup(count=2,mode='ranking'){
  const room=new Room('260026',0);
  room.settings.mode=mode;
  const students=Array.from({length:count},(_,i)=>room.add('학생'+i));
  room.startQuiz(0);room.advance(0);room.advance(0);
  if(mode==='tournament')room.advance(0);
  else for(const [i,p] of students.entries())
    room.dispatch(p,{type:'queue',commandId:'queue'+i,runId:room.runId,...commandFields(p,'queue',{slotId:0})},0);
  return {room,students};
}
function knockout(arena){
  const [source,target]=arena.balls;
  target.hp=1;
  arena.pending.push({source,target,kind:'body',power:10,nx:1,ny:0,x:target.x,y:target.y,attackId:'last-hit',reactive:true});
}

test('1.5s finish then 3s victory is a single real-time hold with hidden/other-view guards',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const doc=new EventTarget();
  const frame={id:'final',done:true,tick:135,outcome:{winnerId:'p',reason:'ko'},balls:[{id:'p'},{id:'q'}]};
  let released=0;
  const view=new EndPresentation(()=>released++,doc);
  assert.equal(FINISH_MS,1500);assert.equal(VICTORY_MS,3000);
  assert.equal(view.start(frame,'other'),false);
  assert.equal(view.start({...frame,done:false},frame.id),false);
  assert.equal(view.start({...frame,outcome:{reason:'technical_void'}},frame.id),false);
  for(const reason of ['ko','decision_double_ko','decision_time'])
    assert.equal(hasDuelResult({...frame,outcome:{winnerId:'p',reason}}),true);
  assert.equal(view.start(frame,frame.id),true);
  t.mock.timers.tick(1500);
  assert.equal(view.start(structuredClone(frame),frame.id),true);
  t.mock.timers.tick(2999);assert.equal(released,0);
  t.mock.timers.tick(1);assert.equal(released,1);assert.equal(view.frame,null);
  const next={...frame,id:'next'};
  view.start(next,next.id);view.cancel();
  t.mock.timers.tick(5500);assert.equal(released,1);
  view.start(frame,frame.id);doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(released,2);assert.equal(view.start(frame,frame.id),false);
  t.mock.timers.tick(5500);assert.equal(released,2);
});

test('ranking ending is private, no extra frame in the archive, no extra tick before settlement',()=>{
  const {room,students:[p,q,other]}=setup(4);
  const m=room.ranking.active.get(p.currentMatch);
  knockout(m.arena);room.tick(20);
  assert.equal(m.status,'complete');assert.equal(m.arena.tick,1);
  const archive=room.ranking.replay(p,m.id),last=unpackFrame(archive.frames.at(-1));
  assert.deepEqual(last.events,[]);
  for(const viewer of [p,q,room.teacher]){
    const f=room.state(viewer,20).room.battle.finalArena;
    assert.ok(hasDuelResult(f));
    assert.equal(f.id,m.id);assert.equal(f.outcome.winnerId,m.summary.winnerId);
    assert.ok(f.events.some(e=>e.type==='ko'));
    assert.deepEqual({...f,events:[]},last);
    assert.equal(room.battlePacket(viewer).battle.finalArena,undefined);
  }
  for(const x of [p,q]){
    assert.equal(x.currentMatch,null);assert.equal(x.inventory.slots[0].locked,false);
    assert.notEqual(x.rating,1000);
  }
  assert.equal(room.state(other,20).room.battle.finalArena,undefined);
  room.teacher.focus=other.currentMatch;
  assert.equal(room.state(room.teacher,20).room.battle.finalArena,undefined);
  p.epoch++;
  assert.equal(room.state(p,20).room.battle.finalArena,undefined);
});

test('a final ruling survives the tournament phase switch, including time decisions',()=>{
  for(const finish of ['ko','decision_time']){
    const {room,students}=setup(2,'tournament');
    const a=room.competition.active[0];
    if(finish==='ko')knockout(a);
    else a.limitTicks=1;
    room.tick(20);
    assert.equal(room.phase,'RESULTS');
    for(const p of [...students,room.teacher]){
      const f=room.state(p,20).room.battle.arenas[0];
      assert.ok(hasDuelResult(f));assert.equal(f.outcome.reason,finish);
      assert.equal(f.outcome.winnerId,room.competition.results.tournament[0].id);
    }
  }
});

test('an invalid duel or non-finite recorded event cannot block parallel matches or change Elo',()=>{
  for(const fault of ['coordinate','event','frame']){
    const {room,students:[p,q,a]}=setup(4);
    const bad=room.ranking.active.get(p.currentMatch),other=room.ranking.active.get(a.currentMatch);
    if(fault==='coordinate')bad.arena.balls[0].x=NaN;
    else {
      knockout(bad.arena);
      if(fault==='event')bad.events.push({kind:'fixture',type:'skill',nested:{x:NaN}});
      else bad.frames[0].data='bad!';
    }
    assert.doesNotThrow(()=>room.tick(20));
    assert.equal(bad.status,'void');assert.equal(bad.summary.winnerId,null);
    assert.equal(room.ranking.active.size,1);assert.equal(other.arena.tick,1);
    for(const x of [p,q]){
      assert.equal(x.currentMatch,null);assert.equal(x.rating,1000);
      assert.equal(x.inventory.slots[0].locked,false);
      assert.equal(room.state(x,20).room.battle.finalArena,undefined);
    }
    if(fault==='frame')assert.throws(()=>room.ranking.replay(p,bad.id),/기록 오류/);
    else {
      const record=room.ranking.replay(p,bad.id);
      assert.ok(validateReplayRecord(record));assert.ok(record.unavailableReason);
    }
    knockout(other.arena);room.tick(40);
    assert.equal(other.status,'complete');assert.notEqual(a.rating,1000);
  }
});

test('real WebSockets deliver the terminal scene once to each player and the selected host only',async t=>{
  const app=createGameServer({password:'end-test',production:false,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
  const url='ws://127.0.0.1:'+app.server.address().port+'/ws';
  const [host,a,b,c]=await Promise.all(Array.from({length:4},()=>TestPeer.connect(url)));
  const {code}=await host.send('create',{password:'end-test'});await host.until(p=>p.state);
  const students=[a,b,c];
  await Promise.all(students.map((p,i)=>p.send('join',{code,name:'연습'+i})));
  await host.send('start');await host.until(p=>p.state.room.phase==='QUIZ');
  await host.send('advance',{confirm:true});await host.until(p=>p.state.room.phase==='FORGE');
  await host.send('advance',{confirm:true});await Promise.all(students.map(p=>p.until(x=>x.state?.room.phase==='ACTIVE')));
  for(const p of [host,...students]){
    p.endings=[];
    p.ws.on('message',raw=>{
      const packet=JSON.parse(raw),f=packet.room?.battle?.finalArena??packet.battle?.finalArena;
      if(f)p.endings.push({type:packet.type,id:f.id});
    });
  }
  await a.send('queue',commandFields(a,'queue',{slotId:0}));
  await b.send('queue',commandFields(b,'queue',{slotId:0}));
  await Promise.all([host,a,b].map(p=>p.until(x=>x.lastFrame?.arenas?.length===1)));
  const r=app.rooms.get(code).ranking,m=[...r.active.values()][0];
  knockout(m.arena);
  await Promise.all([host,a,b].map(p=>p.until(x=>x.endings.length>0)));
  await host.send('pause');await Promise.all(students.map(p=>p.until(x=>x.state?.room.paused)));
  for(const p of [host,a,b])assert.deepEqual(p.endings,[{type:'state',id:m.id}]);
  assert.equal(c.endings.length,0);assert.equal(r.pendingEndings.size,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Room} from '../tools/connected-room.js';
import {createGameServer} from '../apps/server/index.js';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {finalizeBuild,buildReady} from '../packages/content/forge.js';
import {compatibleTraits} from '../packages/content/traits.js';
import {TestPeer} from '../tools/ws-client.js';

const historyKeys=['slotId','instanceId','level','ballId','classId','path','element','traitId','hiddenClass'].sort();
function fixture(count=2,mode='ranking'){
  const room=new Room('250527',0);room.settings.mode=mode;
  const students=Array.from({length:count},(_,i)=>room.add('학생'+i));let serial=0;
  const op=(p,type,fields={})=>room.dispatch(p,{runId:room.runId,phase:room.phase,commandId:'payload-'+(++serial),type,...fields},0);
  op(room.teacher,'start');
  return {room,students,op,forge:()=>op(room.teacher,'advance',{confirm:true}),seed:()=>op(room.teacher,'advance',{confirm:true})};
}
function legalBuild(p,slotId,level=18,classId='mace'){
  const form=BALL_CATALOG.find(b=>b.classId===classId&&b.tier===21-level),b=p.inventory.slots[slotId];
  Object.assign(b,{level:level-1,ballId:form.id,formId:form.id,classId,profileId:classId,path:form.path,
    element:form.element,classChosen:true,pendingChoice:false,pendingTrait:false,traitId:compatibleTraits(classId)[0]?.id??null});
  finalizeBuild(b);assert.ok(buildReady(b));return b;
}

test('preparation sends no student initial roster and preserves the absent initial snapshot',()=>{
  const {room,students:[p],forge}=fixture();
  for(const phase of ['QUIZ','FORGE']){
    assert.equal(room.phase,phase);const own=room.state(p,0),teacher=room.state(room.teacher,0);
    assert.equal(Object.hasOwn(own.room.ranking,'initialStandings'),false);
    assert.deepEqual(teacher.room.ranking.initialStandings,[]);
    assert.equal(own.me.initialBuilds,null);assert.equal(own.me.initialRank,null);
    assert.deepEqual(own.room.ranking.top10,[]);assert.equal(own.me.inventory.slots.length,2);
    if(phase==='QUIZ')forge();
  }
});

test('thirty students receive their initial result and TOP10 while the teacher retains the full initial roster',()=>{
  const {room,students,forge,seed}=fixture(30);forge();seed();
  const teacher=room.state(room.teacher,0);assert.equal(teacher.room.ranking.initialStandings.length,30);
  const fixed=structuredClone(room.ranking.initialStandings);
  for(const p of students){
    const state=room.state(p,0),row=fixed.find(x=>x.id===p.id);
    assert.equal(Object.hasOwn(state.room.ranking,'initialStandings'),false);
    assert.equal(state.room.ranking.top10.length,10);assert.equal(state.me.initialRank,row.rank);
    assert.equal(state.me.initialRating,row.rating);assert.equal(state.me.initialLevel,row.level);
    assert.equal(state.me.initialCorrect,p.initialCorrect);assert.equal(state.me.initialBuilds.length,2);
    assert.equal(state.me.initialBuilds[1],null);assert.deepEqual(Object.keys(state.me.initialBuilds[0]).sort(),historyKeys);
    assert.ok(state.room.players.every(x=>!Object.hasOwn(x,'inventory')&&!Object.hasOwn(x,'initialBuilds')));
  }
  assert.deepEqual(room.ranking.initialStandings,fixed);
});

test('compact initial builds are independent projections and retain the original after current-slot reset',()=>{
  const {room,students:[p],op,forge,seed}=fixture();forge();op(p,'createBall',{slotId:1});
  const b=legalBuild(p,0,18);legalBuild(p,1,20,'star');
  b.lastForge={resultId:'initial-source-result',commandId:'initial-source-command',createdAt:0,readyAt:400,acknowledged:true,before:{level:16},after:{level:17}};
  seed();const source=structuredClone(p.initialBuilds),before=room.state(p,0),initial=structuredClone(before.me.initialBuilds);
  assert.ok(source[0].lastForge);assert.ok(Object.hasOwn(source[0],'revision'));
  for(const item of initial){assert.deepEqual(Object.keys(item).sort(),historyKeys);assert.equal(Object.hasOwn(item,'lastForge'),false);}
  assert.deepEqual(before.me.inventory.slots[0].lastForge,source[0].lastForge);
  before.me.initialBuilds[0].level=0;assert.deepEqual(p.initialBuilds,source);
  op(p,'resetBall',{slotId:0});const after=room.state(p,0);
  assert.equal(after.me.inventory.slots[0].level,0);assert.deepEqual(after.me.initialBuilds,initial);
  assert.equal(after.me.initialRating,1152);assert.equal(after.me.initialLevel,20);assert.deepEqual(p.initialBuilds,source);
});

test('ACTIVE late join receives its own initial core, empty slot and fixed trailing rank',()=>{
  const {room,forge,seed}=fixture();forge();seed();const late=room.add('늦은 학생');
  const state=room.state(late,0),source=structuredClone(late.initialBuilds);
  assert.equal(state.me.initialRank,3);assert.equal(state.me.initialRating,1000);assert.equal(state.me.initialLevel,1);
  assert.equal(state.me.initialBuilds[0].instanceId,late.inventory.slots[0].instanceId);
  assert.equal(state.me.initialBuilds[0].level,0);assert.equal(state.me.initialBuilds[1],null);
  assert.equal(Object.hasOwn(state.room.ranking,'initialStandings'),false);
  assert.equal(room.ranking.initialStandings.length,2);assert.deepEqual(late.initialBuilds,source);
});

test('tournament initial history remains separate from the selected frozen lower-level entrant',()=>{
  const {room,students:[p],op,forge,seed}=fixture(2,'tournament');forge();op(p,'createBall',{slotId:1});
  const selected=legalBuild(p,0,18),highest=legalBuild(p,1,20,'star');
  op(p,'selectBattleSlot',{slotId:0,instanceId:selected.instanceId,buildRevision:selected.revision});seed();
  const state=room.state(p,0);
  assert.equal(room.phase,'LOCKED');assert.equal(state.me.tournamentSelection.slotId,0);assert.equal(state.me.level,17);
  assert.equal(state.me.initialLevel,20);assert.equal(state.me.initialBuilds[1].ballId,highest.ballId);
  assert.equal(state.me.initialBuilds[0].instanceId,selected.instanceId);assert.equal(state.me.inventory.slots[0].locked,true);
  assert.equal(p.initialBuilds[0].locked,false);assert.ok(Object.hasOwn(p.initialBuilds[0],'revision'));
  assert.equal(room.state(room.teacher,0).room.ranking.initialStandings.length,2);
});

test('socket reconnect receives the same compact initial history and complete current inventory',async t=>{
  const app=createGameServer({password:'v25-payload-local'});app.server.listen(0,'127.0.0.1');await once(app.server,'listening');t.after(()=>app.close());
  const peers=[];t.after(()=>peers.forEach(p=>p.disconnect()));
  const connect=async()=>{const p=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');peers.push(p);return p;};
  const teacher=await connect(),identity=await teacher.send('create',{password:'v25-payload-local'});await teacher.until(p=>p.state);
  const student=await connect(),joined=await student.send('join',{code:identity.code,name:'재접속'});await student.until(p=>p.state);
  await teacher.send('start');await teacher.until(p=>p.state.room.phase==='QUIZ');await teacher.send('advance',{confirm:true});
  await teacher.until(p=>p.state.room.phase==='FORGE');await student.until(p=>p.state.room.phase==='FORGE');
  await student.send('createBall',{slotId:1});const room=app.rooms.get(identity.code),actor=room.students.get(student.state.me.id);legalBuild(actor,0,19);
  await teacher.send('advance',{confirm:true});await student.until(p=>p.state.room.phase==='ACTIVE');
  const history=structuredClone(student.state.me.initialBuilds),source=structuredClone(actor.initialBuilds),wallet=student.state.me.inventory.tickets;
  student.disconnect();const resumed=await connect();await resumed.send('resume',joined);await resumed.until(p=>p.state?.room.phase==='ACTIVE');
  assert.deepEqual(resumed.state.me.initialBuilds,history);assert.equal(resumed.state.me.inventory.tickets,wallet);
  assert.equal(resumed.state.me.inventory.slots.length,2);assert.ok(Object.hasOwn(resumed.state.me.inventory.slots[0],'revision'));
  assert.equal(Object.hasOwn(resumed.state.room.ranking,'initialStandings'),false);assert.deepEqual(actor.initialBuilds,source);
  assert.equal(teacher.state.room.ranking.initialStandings.length,1);
});

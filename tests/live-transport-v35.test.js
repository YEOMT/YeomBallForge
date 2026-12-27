import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {SIGNATURE_HANDSHAKE as meta,replayChunks} from '../packages/protocol/index.js';

const hooks=registerHooks({resolve(name,ctx,next){
  return next(name.startsWith('./packages/')&&ctx.parentURL.endsWith('/public/session-network.js')?
    '../'+name.slice(2):name,ctx);
}});
const {GameConnection,probeServer,getSavedSession,savedStudent,forgetStudent}=await import('../public/session-network.js');
hooks.deregister();
globalThis.location={href:'https://example.invalid/sub/'};
let saved;
globalThis.sessionStorage={getItem:()=>saved,setItem:(_,v)=>saved=v,removeItem:()=>saved=null};

class Socket{
  static OPEN=1;
  constructor(){this.out=[];this.readyState=0;Socket.latest=this;}
  start(){this.readyState=1;this.onopen();}
  send(raw){this.out.push(JSON.parse(raw));}
  emit(m){this.onmessage({data:JSON.stringify(m)});}
  ack(data,id=this.out.at(-1).commandId){this.emit({type:'ack',commandId:id,data,ok:true});}
  drop(code=1006){this.readyState=3;this.onclose({code});}
  close(){this.readyState=3;}
}
globalThis.WebSocket=Socket;
const seat={...meta,playerId:'student',code:'000001',token:'tab-only',role:'student',connectionEpoch:1};
const state=(seq,extra={},me={})=>({type:'state',room:{code:seat.code,runId:'first',runGeneration:1,phase:'FORGE',
  phaseRevision:2,stateSeq:seq,...extra},me:{id:seat.playerId,role:'student',...me}});
function setup(t){
  saved=null;
  t.mock.timers.enable({apis:['setTimeout']});
  const messages=[],lines=[],terminal=[],notices=[];
  function connection(){
    const c=new GameConnection('/ws',{message:m=>messages.push(m),status:m=>lines.push(m),
      terminal:m=>terminal.push(m),notice:m=>notices.push(m)});
    t.after(()=>c.end(true));return c;
  }
  const c=connection();
  const opening=c.open({mode:'join',code:seat.code,name:'학생'});
  const a=Socket.latest;a.start();a.ack(seat);
  function resume(){
    t.mock.timers.tick(9000);
    const b=Socket.latest;b.start();
    assert.deepEqual(b.out.map(o=>o.type),['resume']);
    assert.equal(b.out[0].token,seat.token);
    b.ack({...seat,connectionEpoch:2});return b;
  }
  return {c,a,resume,connection,opening,messages,lines,terminal,notices};
}

test('probe sends no personal fields, accepts only a compatible ACK, cleans up on timeout or abort',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const kind of ['ok','timeout','abort','old']){
    const signal=new AbortController();
    const result=probeServer('/ws',signal.signal),s=Socket.latest;
    s.start();
    assert.deepEqual(s.out,[{...meta,type:'probe',commandId:s.out[0].commandId}]);
    if(kind==='ok'){s.ack(meta);assert.deepEqual(await result,meta);}
    if(kind==='old'){s.ack({...meta,abilityRevision:5});await assert.rejects(result,{code:'VERSION_MISMATCH'});}
    if(kind==='timeout'){t.mock.timers.tick(6001);await assert.rejects(result,/지연/);}
    if(kind==='abort'){signal.abort();await assert.rejects(result,/지연/);}
    assert.equal(s.readyState,3);
  }
});

test('initial ACK then interruption resumes the reserved seat; a battle or foreign snapshot cannot unlock it',async t=>{
  const {a,c,opening,resume,messages}=setup(t);
  const oldMessage=a.onmessage,oldClose=a.onclose;
  a.drop();const b=resume();
  b.emit({...state(999).room,type:'battle'});
  b.emit(state(998,{code:'000002'}));
  b.emit(state(997,{}, {id:'other'}));
  b.emit(state(996,{}, {role:'teacher'}));
  oldMessage({data:JSON.stringify(state(995))});oldClose({code:4001});
  assert.equal(messages.length,0);assert.equal(c.ready,false);
  await assert.rejects(c.request('queue'),/연결/);
  b.emit(state(10));await opening;
  assert.equal(c.ready,true);
  b.emit(state(9));b.emit(state(11,{phaseRevision:1}));
  b.emit(state(12,{runGeneration:0}));b.emit(state(13,{runId:'unrelated'}));
  b.emit({...state(15).room,type:'battle'});
  assert.deepEqual(messages.map(m=>m.type),['state','battle']);
  c.checkLive();c.checkLive();
  assert.equal(b.out.filter(m=>m.type==='probe').length,1);
  b.ack(meta);
  t.mock.timers.tick(65000);assert.equal(Socket.latest,b);
});

test('timeout keeps a paid action pending, one read-only lookup follows the entire state and precedes unlock',async t=>{
  const {a,c,opening,resume}=setup(t);
  a.emit(state(1));await opening;
  const receipt=c.request('enhance',{protect:true,quote:{label:'never-persist'}});
  const original=a.out.at(-1);
  assert.equal(original.connectionEpoch,1);
  assert.equal(saved.includes('never-persist'),false);
  t.mock.timers.tick(15001);
  assert.equal(c.ready,false);
  const b=resume();
  b.emit(state(2,{phase:'ACTIVE',phaseRevision:3}));
  const read=b.out.at(-1);
  assert.equal(c.ready,false);
  assert.equal(read.type,'commandStatus');assert.equal(read.connectionEpoch,2);
  assert.equal(read.targetId,original.commandId);assert.equal(read.targetType,'enhance');
  b.ack({applied:true,result:{resultId:'original'}});
  assert.equal((await receipt).resultId,'original');assert.equal(c.ready,true);
  assert.deepEqual(getSavedSession().pending,[]);
  await assert.rejects(c.request('bank',{text:'"'.repeat(70000)}),/128KiB/);
  assert.deepEqual(b.out.map(m=>m.type),['resume','commandStatus']);
});

test('a fresh page looks up only saved command IDs and rejects unprocessed commands without reapplying',async t=>{
  const {a,c,opening,connection,notices}=setup(t);
  a.emit(state(1));await opening;
  const answer=c.request('answer',{answerId:'private-option',attemptId:'private-attempt'});
  const key=a.out.at(-1).commandId;
  c.end(false);await assert.rejects(answer);
  assert.equal(saved.includes('private'),false);
  const other=connection(),op=other.open({mode:'resume'}),b=Socket.latest;
  b.start();b.ack({...seat,connectionEpoch:2});b.emit(state(3));
  assert.equal(b.out.at(-1).targetId,key);b.ack({applied:false});await op;
  assert.deepEqual(b.out.map(m=>m.type),['resume','commandStatus']);
  assert.match(notices[0],/처리 기록/);assert.deepEqual(getSavedSession().pending,[]);
});

test('v3.8 · lost consent is queried once, old ACKs, old challenges and stale bracket frames cannot rewind a seat',async t=>{
  const {a,c,opening,resume,messages}=setup(t);
  const active={phase:'ACTIVE',phaseRevision:3},invite={inviteId:'private-invite'};
  a.emit(state(1,active,{incomingChallenge:invite}));await opening;
  const decision=c.request('challengeRespond',{...invite,accept:true});
  const original=a.out.at(-1);
  const oldMessage=a.onmessage;
  assert.ok(!saved.includes(invite.inviteId));
  a.drop();
  const b=resume();b.emit(state(8,active,{challengeNotice:'연결이 끊겼어요.'}));
  assert.equal(b.out.at(-1).targetId,original.commandId);
  oldMessage({data:JSON.stringify({type:'ack',ok:true,commandId:original.commandId,data:{matchId:'obsolete'}})});
  b.ack({applied:false});
  await assert.rejects(decision);
  assert.deepEqual(b.out.map(m=>m.type),['resume','commandStatus']);
  const cup={phase:'BATTLE',phaseRevision:5,battle:{cupPresentation:{stageId:5,stage:'round-intro'}}};
  b.emit(state(10,cup));
  const count=messages.length;
  b.emit(state(6,active,{incomingChallenge:invite}));
  b.emit(state(12,active,{incomingChallenge:invite}));
  const stale={type:'battle',stateSeq:9,phaseRevision:5,runGeneration:1,runId:'first',battle:{cupPresentation:{stageId:4}}};
  b.emit(stale);b.emit({...stale,stateSeq:25,runId:'old'});
  assert.equal(messages.length,count);
  b.emit(state(13,{...cup,battle:{cupPresentation:{stageId:6,stage:'round-live'}}}));
  assert.equal(messages.at(-1).room.battle.cupPresentation.stageId,6);
});

test('new run invalidates old operations; ordinary ACK alone cannot release an action',async t=>{
  const {a,c,opening,resume}=setup(t);
  a.emit(state(1));await opening;
  const action=c.request('chooseClass');a.ack({ok:true});
  const id=a.out.at(-1).commandId;
  a.emit(state(2));assert.equal(c.requests.has(id),true);
  a.emit({...state(3),ackCommandId:id});assert.equal((await action).ok,true);
  const queue=c.request('queue');a.drop();
  const b=resume();b.emit(state(4,{runId:'next',runGeneration:2,phase:'LOBBY'}));
  await assert.rejects(queue,/새 판/);
  assert.equal(b.out.length,1);assert.equal(c.runId,'next');
  b.emit(state(400));assert.equal(c.runId,'next');
});

test('replay restarts from chunk zero, stale chunks are ignored and cancellation prevents restart',async t=>{
  const {a,c,opening,resume}=setup(t);a.emit(state(1));await opening;
  const op=c.request('replay',{matchId:'own'}),id=a.out.at(-1).commandId;
  const sendOld=a.onmessage;
  const parts=[...replayChunks(JSON.stringify({type:'ack',ok:true,commandId:id,data:{matchId:'own',body:'x'.repeat(46000)}}),id)];
  a.emit(JSON.parse(parts[0]));a.drop();
  const b=resume();b.emit(state(2));
  sendOld({data:parts[1]});
  assert.equal(b.out.at(-1).commandId,id);
  for(const text of parts)b.emit(JSON.parse(text));
  assert.equal((await op).body.length,46000);
  const cancel=c.request('replay',{matchId:'own'});b.drop();c.cancelReplay();
  await assert.rejects(cancel,/닫았/);
  const d=resume();d.emit(state(3));assert.equal(d.out.length,1);
  const wrong=c.request('replay',{matchId:'own'});d.ack({matchId:'other'});
  await assert.rejects(wrong,/다릅니다/);
});

for(const [code,reason] of [[4001,/다른 창/],[4002,/만료/],[4003,/교사/],['VERSION_MISMATCH',/새로고침/]]){
  test('terminal '+code+' stops retries',async t=>{
    const {a,c,opening,terminal}=setup(t);a.emit(state(1));await opening;
    if(typeof code==='number')a.drop(code);
    else{
      a.drop();t.mock.timers.tick(1000);
      const b=Socket.latest;b.start();b.emit({type:'ack',commandId:b.out[0].commandId,ok:false,code});
    }
    const last=Socket.latest;t.mock.timers.tick(30000);
    assert.equal(Socket.latest,last);assert.equal(c.closed,true);
    assert.match(terminal[0],reason);assert.equal(!!getSavedSession(),code==='VERSION_MISMATCH');
  });
}

function browserStore(t){
  const entries=new Map();
  globalThis.localStorage={getItem:key=>entries.get(key)??null,setItem:(key,v)=>entries.set(key,v),removeItem:key=>entries.delete(key)};
  t.after(()=>{delete globalThis.localStorage;});
  return entries;
}

test('a new tab can reclaim only this server and room, with an opaque receipt check and no second payment',async t=>{
  const entries=browserStore(t);
  const {c,a,opening,connection}=setup(t);
  a.emit(state(1));await opening;
  const paid=c.request('enhance',{protect:true,quote:{name:'private-price'}});
  const original=a.out.at(-1).commandId;
  c.end(false);await assert.rejects(paid);
  saved=null; // close the tab and lose sessionStorage
  assert.equal(entries.size,1);
  assert.doesNotMatch([...entries.values()][0],/private-price|학생|quote/);
  assert.equal(savedStudent('000002'),null);
  assert.equal(savedStudent(seat.code,'wss://another.invalid/ws'),null);
  const next=connection(),op=next.open({mode:'resume',code:seat.code});
  const b=Socket.latest;b.start();
  assert.equal(b.out[0].token,seat.token);
  b.ack({...seat,connectionEpoch:2});b.emit(state(2));
  assert.equal(b.out.at(-1).targetId,original);
  b.ack({applied:true,result:{}});await op;
  assert.deepEqual(b.out.map(m=>m.type),['resume','commandStatus']);
  assert.deepEqual(savedStudent(seat.code).pending,[]);
  next.end(false);
  forgetStudent(savedStudent(seat.code));
  assert.equal(getSavedSession(),null);assert.equal(entries.size,0);
});

test('replacement keeps the browser seat, removal and expired server responses clear it',async t=>{
  const entries=browserStore(t);
  const {a,opening,connection}=setup(t);
  a.emit(state(1));await opening;
  a.drop(4001);
  assert.equal(getSavedSession(),null);
  assert.equal(savedStudent(seat.code).token,seat.token);
  const next=connection(),op=next.open({mode:'resume',code:seat.code});
  const b=Socket.latest;b.start();
  b.emit({type:'ack',commandId:b.out[0].commandId,ok:false,code:'SESSION_EXPIRED'});
  await assert.rejects(op,{code:'SESSION_EXPIRED'});
  assert.equal(entries.size,0);
  await assert.rejects(connection().open({mode:'resume',code:seat.code}),/참가 정보/);
});

test('teacher credentials stay in the tab, room records age out and disabled storage falls back to the tab',async t=>{
  const entries=browserStore(t);
  const {a,opening,connection}=setup(t);a.emit(state(1));await opening;
  const [key,raw]=[...entries][0];
  entries.set(key,JSON.stringify({...JSON.parse(raw),expiresAt:Date.now()-1}));
  saved=null;
  assert.equal(savedStudent(seat.code),null);assert.equal(entries.size,0);
  const teacher=connection(),op=teacher.open({mode:'create'});
  const b=Socket.latest;b.start();b.ack({...seat,role:'teacher',token:'host'});
  b.emit(state(1,{}, {role:'teacher'}));await op;
  assert.equal(entries.size,0);assert.equal(JSON.parse(saved).role,'teacher');
  assert.ok(!Object.hasOwn(b.out[0],'password'));
  assert.equal(savedStudent(seat.code),null);
  globalThis.localStorage.getItem=()=>{throw new Error('disabled');};
  const student=connection(),join=student.open({mode:'join',code:seat.code,name:'단풍'});
  const d=Socket.latest;d.start();d.ack(seat);d.emit(state(2));await join;
  assert.equal(savedStudent(seat.code).token,seat.token);
});

test('a dropped forge confirmation forces recovery in five seconds and only checks the receipt',async t=>{
  const {a,c,opening,resume}=setup(t);
  a.emit(state(1));await opening;
  const op=c.request('ackForge',{resultId:'paid'});
  const id=a.out.at(-1).commandId;
  t.mock.timers.tick(4999);assert.equal(c.ready,true);
  t.mock.timers.tick(1);assert.equal(c.ready,false);
  const b=resume();b.emit(state(2));
  assert.equal(b.out.at(-1).targetId,id);
  b.ack({applied:false});await assert.rejects(op,/처리 기록/);
  assert.deepEqual(b.out.map(m=>m.type),['resume','commandStatus']);
  assert.equal(c.ready,true);
  b.readyState=3; // the OS closed a suspended socket before the close callback
  await assert.rejects(c.request('enhance'),/다시 연결/);
  assert.equal(c.ready,false);
});

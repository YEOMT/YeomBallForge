import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {createGameServer} from '../apps/server/index.js';
import {TEAM_COMMANDS} from '../apps/server/team-finals.js';
import {DUO_COMMANDS} from '../apps/server/duo.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {TestPeer} from '../tools/ws-client.js';

const origin='https://school.invalid';
const MIN=60_000;
async function until(check){
  const end=performance.now()+8000;
  while(!check()){
    assert.ok(performance.now()<end,'timeout '+check);
    await wait(20);
  }
}
async function local(t){
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const game=createGameServer({production:true,origins:[origin]});
  game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
  t.after(()=>game.close());
  const url='ws://127.0.0.1:'+game.server.address().port+'/ws';
  const connect=(options={origin})=>TestPeer.connect(url,options);
  const enter=async(type,fields={},options)=>{
    const peer=await connect(options);
    peer.seat=await peer.send(type,{...meta,...fields},randomUUID(),8000);
    await peer.until(p=>p.state,8000);
    return peer;
  };
  return {game,connect,enter,advance:ms=>now+=ms,time:()=>now};
}
function send(peer,type,fields={}){
  return peer.send(type,{phaseRevision:peer.state.room.phaseRevision,
    connectionEpoch:peer.seat.connectionEpoch,...fields});
}

for(const legacy of [false,true])test(legacy?'PUB02/07 · stale environment and surplus fields have no effect':'PUB01/03 · production creation requires exactly the configured HTTPS origin',async t=>{
  const before=process.env.TEACHER_PASSWORD;
  const marker=randomUUID();
  t.after(()=>{if(before===undefined)delete process.env.TEACHER_PASSWORD;else process.env.TEACHER_PASSWORD=before;});
  if(legacy)process.env.TEACHER_PASSWORD=marker;
  else delete process.env.TEACHER_PASSWORD;
  for(const origins of [[],['http://school.invalid'],[origin+'/path'],['*']])
    assert.throws(()=>createGameServer({production:true,origins}));
  const logs=[];
  for(const method of ['log','error','warn'])t.mock.method(console,method,(...args)=>logs.push(args));
  const {game,connect}=await local(t);
  for(const headers of [{},{origin:'http://school.invalid'},{origin:origin+'.test'},{origin:'https://other.invalid'}])
    await assert.rejects(connect(headers),/403/);
  const peer=await connect(),wire=[];
  peer.ws.on('message',raw=>wire.push(JSON.parse(raw)));
  await peer.send('probe',meta);assert.equal(game.rooms.size,0);
  const old={...meta,buildVersion:'3.23.0',contentVersion:'3.23.0',combatVersion:'3.23.0'};
  await assert.rejects(peer.send('create',{...old,password:marker}),/새로고침/);
  assert.equal(game.rooms.size,0);
  for(const fields of [{partyMode:'admin'},{partyMode:'duo',formationSeconds:61},{finalMode:'forged'}])
    await assert.rejects(peer.send('create',{...meta,...fields}));
  assert.equal(game.rooms.size,0);
  const seat=await peer.send('create',{...meta,...(legacy?{password:{unused:marker},role:'student',token:marker}:{}),finalTournament:true});
  await peer.until(p=>p.state);
  const room=game.rooms.get(seat.code);
  assert.match(seat.code,/^\d{6}$/);
  assert.equal(room.members().length,1);assert.equal(room.teacher.id,seat.playerId);
  assert.equal(seat.role,'teacher');assert.ok(seat.token!==marker);
  assert.equal(room.settings.partyMode,'solo');assert.equal(room.settings.finalMode,'individual_tournament');
  assert.ok(!JSON.stringify([wire,logs]).includes(marker));
  assert.ok(!JSON.stringify(wire.filter(p=>p.type==='state')).includes(seat.token));
  assert.equal(game.rooms.size,1);
});

test('PUB08/09/10/12/13 · two rooms, teacher replacement, revoked seat and every teacher control',async t=>{
  const {game,enter,connect,advance}=await local(t);
  const a=await enter('create'),code=a.seat.code;
  const b=await enter('create',{code,role:'teacher',token:a.seat.token});
  assert.notEqual(b.seat.code,code);
  const room=game.rooms.get(code),other=game.rooms.get(b.seat.code);
  const bank=randomUUID();
  await send(b,'bank',{filename:'demo.txt',text:'문항|'+bank+'|둘|셋|넷'});
  const target={code:b.seat.code,role:'teacher',runId:other.runId,matchId:'foreign',clipId:'foreign'};
  for(const type of ['bankPreview','start','settings','remove','teamSkipIntro','replay','momentReplay','close'])
    await assert.rejects(send(a,type,target),/이전 경기/);
  await assert.rejects(send(a,'bankPreview',{code:b.seat.code,role:'teacher'}),/현재 방/);
  assert.throws(()=>other.dispatch(room.teacher,{type:'bankPreview',runId:other.runId},Date.now()),/교사/);
  const ownPreview=await send(a,'bankPreview');
  assert.ok(!JSON.stringify(ownPreview).includes(bank));
  assert.equal(other.phase,'LOBBY');assert.ok(!other.closed);
  const probe=await connect();
  for(const fields of [{code},{code,token:b.seat.token},{code:b.seat.code,token:a.seat.token}])
    await assert.rejects(probe.send('resume',{...meta,...fields}),/만료/);
  const student=await enter('join',{code,role:'teacher',name:'교사'});
  assert.equal(student.seat.role,'student');
  const removed=await enter('join',{code,name:'참가자'});
  const closed=once(removed.ws,'close');
  await send(a,'remove',{playerId:removed.seat.playerId});
  assert.equal((await closed)[0],4003);
  await assert.rejects(probe.send('resume',{...meta,code,token:removed.seat.token}),/만료/);
  const replaced=once(a.ws,'close'),teacher=await enter('resume',{code,token:a.seat.token});
  assert.equal((await replaced)[0],4001);
  assert.equal(teacher.seat.playerId,a.seat.playerId);assert.equal(game.rooms.size,2);
  await assert.rejects(send(teacher,'start',{connectionEpoch:a.seat.connectionEpoch}),/이전 연결/);
  await send(teacher,'settings',{mode:'tournament'});
  await send(teacher,'bank',{filename:'test.txt',text:'문항|정답|둘|셋|넷'});
  await send(teacher,'start');
  advance(100);
  await student.until(p=>p.state.room.phase==='QUIZ');
  const viewer=await enter('join',{code,name:'관전자'});
  assert.ok(viewer.state.me.waiting);
  const controls=[...TEAM_COMMANDS,...Array.from(DUO_COMMANDS).filter(s=>s.startsWith('formation.')),
    'cupSkipResult','settings','bank','bankPreview','remove','start','advance','pause','resumeGame',
    'rematch','close','endSession','watchMode'];
  for(const peer of [student,viewer]){
    const before=JSON.stringify([room.phase,room.phaseRevision,room.settings,room.bank,room.paused]);
    for(const type of controls){
      await assert.rejects(send(peer,type,{role:'teacher',formationRevision:room.duo.formationRevision,
        playerId:student.seat.playerId,showreel:'off',confirm:true}),/교사/);
    }
    assert.equal(JSON.stringify([room.phase,room.phaseRevision,room.settings,room.bank,room.paused]),before);
    const snapshot=JSON.stringify(peer.state);
    assert.ok(![a.seat.token,b.seat.token,bank,'correctAnswer','"bank":','"token":'].some(v=>snapshot.includes(v)));
  }
  await send(teacher,'pause');assert.ok(room.paused);
  await send(teacher,'resumeGame');assert.ok(!room.paused);
});

test('PUB14/17 · a proxy shares 20 creates per five minutes independently of 30 joins and resumes',async t=>{
  const {enter,connect,advance,game}=await local(t);
  const options=i=>({origin,headers:{'X-Forwarded-For':'192.0.2.'+(i+1),'Forwarded':'for=192.0.2.'+(i+1)}});
  const host=await enter('create',{},options(0)),code=host.seat.code;
  for(let i=1;i<20;i++)await enter('create',{},options(i));
  const extra=await connect(options(99));
  await assert.rejects(extra.send('create',meta),/잠시 후 다시 시도/);
  const peers=await Promise.all(Array.from({length:30},(_,i)=>enter('join',{code,name:'참가'+i},options(i))));
  const restored=await Promise.all(peers.map((p,i)=>enter('resume',{code,token:p.seat.token},options(i+30))));
  assert.deepEqual(restored.map(p=>p.seat.playerId),peers.map(p=>p.seat.playerId));
  assert.ok(restored.every(p=>p.seat.role==='student'&&p.seat.connectionEpoch===2));
  assert.equal(game.rooms.get(code).students.size,30);
  await send(host,'start');assert.equal(game.rooms.get(code).phase,'QUIZ');
  advance(5*MIN-1);await assert.rejects(extra.send('create',meta),/잠시 후 다시 시도/);
  advance(1);await extra.send('create',meta);assert.equal(game.rooms.size,21);
});

test('PUB15 · 100 rooms, capacity refusal, existing class progress and returned capacity',async t=>{
  const {game,connect,enter}=await local(t);
  let sequence=0;
  // Controlled server-side socket fixture only. No forwarded header or production test hook.
  game.server.prependListener('upgrade',req=>Object.defineProperty(req.socket,'remoteAddress',
    {value:'192.0.2.'+(1+Math.floor(sequence++/20))}));
  const hosts=[];
  for(let i=0;i<5;i++)hosts.push(...await Promise.all(Array.from({length:20},()=>enter('create'))));
  assert.equal(game.rooms.size,100);
  const extra=await connect();
  await assert.rejects(extra.send('create',meta),/사용 가능한 방이 없습니다/);
  const first=hosts[0],code=first.seat.code;
  const p=await enter('join',{code,name:'참가'});
  await send(first,'start');assert.equal(game.rooms.get(code).phase,'QUIZ');
  await send(hosts.at(-1),'close');assert.equal(game.rooms.size,99);
  await extra.send('create',meta);assert.equal(game.rooms.size,100);
  await send(first,'pause');assert.equal(game.rooms.get(code).paused,true);
  assert.equal(p.seat.role,'student');
});

test('PUB12/16 · exact 15 minute idle and 12 hour total lifetime, resume before expiry and drop cleanup',async t=>{
  const {game,enter,connect,advance,time}=await local(t);
  const gone=await enter('create'),saved=await enter('create'),expiring=game.rooms.get(gone.seat.code);
  gone.disconnect();saved.disconnect();
  await until(()=>expiring.emptySince!==null&&game.rooms.get(saved.seat.code).emptySince!==null);
  advance(15*MIN-1);
  const live=await enter('resume',{code:saved.seat.code,token:saved.seat.token});
  const room=game.rooms.get(saved.seat.code);
  assert.equal(room.emptySince,null);
  advance(1);await wait(50);assert.equal(game.rooms.size,2);
  advance(1);await until(()=>game.rooms.size===1);
  const stale=await connect();
  await assert.rejects(stale.send('resume',{...meta,code:gone.seat.code,token:gone.seat.token}),/만료/);
  await enter('join',{code:saved.seat.code,name:'참가'});
  await send(live,'start');await send(live,'pause');
  assert.ok(room.reel);
  advance(room.createdAt+12*60*MIN-time());await wait(50);assert.equal(game.rooms.size,1);
  const closed=once(live.ws,'close');
  advance(1);assert.equal((await closed)[0],4002);
  assert.equal(game.rooms.size,0);assert.ok(room.closed);
  for(const member of room.members()){
    assert.equal(member.socket,null);assert.equal(member.seen.size,0);
  }
  for(const key of ['competition','cup','teamFinal','ranking','reel'])assert.equal(room[key],null);
  await assert.rejects(stale.send('resume',{...meta,code:saved.seat.code,token:saved.seat.token}),/만료/);
});

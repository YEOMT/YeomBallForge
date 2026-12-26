import assert from 'node:assert/strict';
import test from 'node:test';
import {once} from 'node:events';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as release} from '../packages/protocol/index.js';
import {TestPeer} from '../tools/ws-client.js';

const origin='https://class.invalid';
const settings={production:true,origins:[origin],password:'',publicHosting:true};
async function serve(t,options={}){
  const app=createGameServer({...settings,...options});
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  const base='127.0.0.1:'+app.server.address().port;
  const peers=[];
  t.after(async()=>{for(const p of peers)p.disconnect();await app.close();});
  async function open(){
    const peer=await TestPeer.connect('ws://'+base+'/ws',{origin});
    peers.push(peer);
    return peer;
  }
  async function enter(type,fields={}){
    const p=await open();
    p.identity=await p.send(type,{...release,...fields});
    await p.until(q=>q.state?.me.id===q.identity.playerId);
    return p;
  }
  return {app,base,open,enter};
}

test('public hosts own only their own classroom and do not need a shared password',async t=>{
  const {base,app,open,enter}=await serve(t);
  const first=await open();
  assert.equal((await first.send('probe',release)).publicHosting,true);
  assert.equal((await (await fetch('http://'+base+'/health')).json()).publicHosting,true);
  assert.equal(app.rooms.size,0);
  await assert.rejects(TestPeer.connect('ws://'+base+'/ws',{origin:'https://other.invalid'}),/403/);
  await assert.rejects(first.send('create',{...release,buildVersion:'3.19.0'}),/새로고침/);
  const host=await enter('create'),duo=await enter('create',{partyMode:'duo'});
  const {code,token}=host.identity;
  assert.equal(host.identity.role,'teacher');
  assert.equal(duo.state.room.settings.partyMode,'duo');
  assert.notEqual(code,duo.identity.code);
  assert.notEqual(token,duo.identity.token);
  const student=await enter('join',{code,name:'학생'});
  assert.equal(student.identity.role,'student');
  assert.ok(!JSON.stringify(student.state).includes(token));
  for(const action of ['bankPreview','start','close'])await assert.rejects(student.send(action),/교사/);
  await assert.rejects(enter('resume',{code,token:duo.identity.token}),/만료/);
  await host.send('start');
  await student.until(p=>p.state.room.phase==='QUIZ');
  assert.equal(duo.state.room.phase,'LOBBY');
  const restored=await enter('resume',{code,token});
  assert.equal(restored.identity.playerId,host.identity.playerId);
  assert.equal(restored.identity.role,'teacher');
});

test('room limit stops new hosting but allows joining and recovering seats',async t=>{
  const {open,enter}=await serve(t,{roomLimit:1});
  const host=await enter('create');
  const {code}=host.identity;
  const next=await open();
  await assert.rejects(next.send('create',release),/모두 사용/);
  const a=await enter('join',{code,name:'가람'});
  const b=await enter('resume',{code,token:a.identity.token});
  assert.equal(b.identity.playerId,a.identity.playerId);
  await host.send('close');
  assert.equal((await next.send('create',release)).role,'teacher');
});

test('private production stays private even when a client asks for public hosting',async t=>{
  assert.throws(()=>createGameServer({...settings,publicHosting:false}),/TEACHER_PASSWORD/);
  assert.throws(()=>createGameServer({...settings,origins:[]}),/ALLOWED_ORIGINS/);
  for(const roomLimit of [0,101,1.5,'abc'])assert.throws(()=>createGameServer({...settings,roomLimit}),/BALLFORGE_ROOM_LIMIT/);
  const {open}=await serve(t,{publicHosting:false,password:'test-private-only'});
  const peer=await open();
  assert.equal((await peer.send('probe',release)).publicHosting,undefined);
  await assert.rejects(peer.send('create',{...release,publicHosting:true}),/비밀번호/);
  assert.equal((await peer.send('create',{...release,password:'test-private-only'})).role,'teacher');
});

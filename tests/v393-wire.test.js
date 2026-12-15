import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as current} from '../packages/protocol/index.js';
import {TestPeer} from '../tools/ws-client.js';

test('v3.9.2 handshake cannot enter a v3.9.3 room or replace a live session',async t=>{
  const password='test-loopback-room',app=createGameServer({password,production:false,origins:[]});
  const peers=[];
  t.after(async()=>{
    for(const p of peers)p.disconnect();
    await app.close();
  });
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  const connect=async()=>{
    const p=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');
    peers.push(p);
    return p;
  };
  const old={...current,buildVersion:'3.9.2',contentVersion:'3.9.2',combatVersion:'3.9.2',abilityRevision:11};
  const stale=await connect(),replies=[];
  stale.ws.on('message',raw=>{
    const msg=JSON.parse(raw);
    if(msg.type==='ack')replies.push([msg.code,msg.recovery]);
  });
  const denied=(type,fields={})=>assert.rejects(stale.send(type,{...old,...fields}),/새로고침/);
  await denied('probe');
  await denied('create',{password});
  assert.equal(app.rooms.size,0);

  const host=await connect(),{code}=await host.send('create',{...current,password});
  const room=app.rooms.get(code);
  await denied('join',{code,name:'stale'});
  assert.equal(room.students.size,0);
  const student=await connect(),name='student';
  const {playerId,token,connectionEpoch}=await student.send('join',{...current,code,name});
  await denied('resume',{code,token});
  assert.equal(room.students.get(playerId).epoch,connectionEpoch);
  assert.deepEqual(replies,Array.from({length:4},()=>['VERSION_MISMATCH','refresh']));
  assert.equal((await student.send('probe',current)).abilityRevision,12);
});

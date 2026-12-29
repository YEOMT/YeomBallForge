import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as current} from '../packages/protocol/index.js';
import {TestPeer} from '../tools/ws-client.js';

for(const [version,revision] of [['3.9.2',11],['3.9.3',12],['3.9.4',13],['3.9.5',14],['3.10.0',15],['3.11.0',16],['3.11.1',17],['3.13.0',18],['3.13.2',19],['3.14.0',20],['3.15.0',21],['3.16.0',22],['3.16.1',23],['3.17.0',24],['3.18.0',25],['3.19.0',25],['3.20.0',25],['3.21.0',26],['3.22.0',27],['3.23.0',28],['3.24.0',28]])
test('v'+version+' handshake cannot enter a v3.25.0 room or replace a live session',async t=>{
  const app=createGameServer({production:false,origins:[]});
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
  const old={...current,buildVersion:version,contentVersion:version,combatVersion:version,
    economyVersion:revision===28?current.economyVersion:revision>=25?'signature-economy-v3.18.0':revision===17?'signature-economy-v3.11.0':revision>=15?'signature-economy-v'+version:revision>=13?'signature-economy-v3.9.4':'signature-economy-v3.9.2',abilityRevision:revision};
  const stale=await connect(),replies=[];
  stale.ws.on('message',raw=>{
    const msg=JSON.parse(raw);
    if(msg.type==='ack')replies.push([msg.code,msg.recovery]);
  });
  const denied=(type,fields={})=>assert.rejects(stale.send(type,{...old,...fields}),/새로고침/);
  await denied('probe');
  await denied('create',{});
  assert.equal(app.rooms.size,0);

  const host=await connect(),{code}=await host.send('create',{...current});
  const room=app.rooms.get(code);
  await denied('join',{code,name:'stale'});
  assert.equal(room.students.size,0);
  const student=await connect(),name='student';
  const {playerId,token,connectionEpoch}=await student.send('join',{...current,code,name});
  await denied('resume',{code,token});
  assert.equal(room.students.get(playerId).epoch,connectionEpoch);
  assert.deepEqual(replies,Array.from({length:4},()=>['VERSION_MISMATCH','refresh']));
  assert.equal((await student.send('probe',current)).abilityRevision,28);
});

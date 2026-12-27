import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {WebSocketServer} from 'ws';
import {createGameServer,output} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';
import {TestPeer} from '../tools/ws-client.js';

test('slow league writes suppress only replaceable frames of that match, never controls, state or endings',()=>{
  const ws=Object.assign(new EventEmitter(),{readyState:1,bufferedAmount:0});
  const writes=[];
  ws.send=(data,finish)=>writes.push({packet:JSON.parse(data),finish});
  const packet=(id,tick,extra={})=>({type:'battle',battle:{mode:'ranking',arenas:[{id,tick,contacts:[{tick:4},{tick:8}],...extra}]}});
  assert.ok(output(ws,packet('one',4),true));
  assert.equal(output(ws,packet('one',8),true),false);
  assert.ok(output(ws,{type:'ack',commandId:'advance'},false));
  assert.ok(output(ws,{type:'state',room:{battle:packet('one',9).battle}}));
  assert.ok(output(ws,packet('one',10,{done:true}),true));
  assert.ok(output(ws,packet('two',10),true));
  assert.ok(output(ws,packet('two',0),true));
  for(const {finish} of writes)finish();
  assert.ok(output(ws,packet('two',11),true));
  assert.deepEqual(writes.map(x=>x.packet.type),['battle','ack','state','battle','battle','battle','battle']);
});

test('closed classroom peer reports its close code before and during commands instead of an ACK timeout',async t=>{
  const ws=new WebSocketServer({host:'127.0.0.1',port:0});
  t.after(()=>ws.close());
  await once(ws,'listening');
  ws.on('connection',s=>s.on('message',()=>s.close(1013)));
  const peer=await TestPeer.connect('ws://127.0.0.1:'+ws.address().port);
  await assert.rejects(peer.send('advance'),/1013.*during advance/);
  await assert.rejects(peer.send('advance'),/1013.*before advance/);
  assert.equal(peer.pending.size,0);
});

test('private solo quiz/forge traffic reaches actor immediately and classroom on the regular summary',async t=>{
  // Only the wall clock of this boundary test is controlled. The end-to-end
  // classroom in tools/realtime324.mjs uses real time throughout.
  t.mock.timers.enable({apis:['Date'],now:1750000000000});
  const app=createGameServer({production:false,origins:[]});
  const peers=[];
  t.after(async()=>{for(const p of peers)p.disconnect();await app.close();});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  async function seat(type,fields={}){
    const p=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');
    peers.push(p);p.seat=await p.send(type,{...meta,...fields});
    await p.until(c=>c.state);return p;
  }
  const h=await seat('create',{partyMode:'solo'});
  const join=name=>seat('join',{code:h.seat.code,name});
  const a=await join('하나'),other=await join('둘');
  await h.send('start');
  async function all(phase){
    t.mock.timers.tick(100);
    await Promise.all(peers.map(p=>p.until(x=>x.state.room.phase===phase)));
  }
  await all('QUIZ');
  async function action(type,fields){
    const before=other.state;
    await a.send(type,fields,type);
    await a.until(p=>p.state.ackCommandId===type);
    t.mock.timers.tick(100);
    await wait(100);
    assert.equal(other.state,before);
    t.mock.timers.tick(1100);
    await other.until(p=>p.state!==before);
  }
  const q=a.state.me.question;
  await action('answer',{questionId:q.id,attemptId:q.attemptId,answerId:q.answers[0].id});
  await h.until(p=>p.state.room.players.find(x=>x.id===a.seat.playerId)?.answered===1);
  await h.send('advance',{confirm:true});await all('FORGE');
  const b=a.state.me.inventory.slots[0];
  await action('enhance',{...signatureRef(b),protect:false,quote:signatureQuote(b,false)});
  assert.ok(a.state.me.inventory.slots[0].lastForge);
});

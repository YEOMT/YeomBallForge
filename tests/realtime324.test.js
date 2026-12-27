import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {WebSocketServer} from 'ws';
import {createGameServer,output} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';
import {packLeagueFrame,healthSamples,recordedFrames} from '../apps/server/replay-record.js';
import {buildHighlights} from '../packages/sim/highlights.js';
import {TestPeer} from '../tools/ws-client.js';

test('league health samples give identical comeback and KO highlights and reject corrupt frames',()=>{
  const hp=[[95,50],[40,70],[0,25]];
  const frames=hp.map(([a,b],index)=>packLeagueFrame({
    tick:index*6,events:[],objects:[],
    balls:[{id:'a',hp:a,maxHp:100,alive:a>0,level:15},{id:'b',hp:b,maxHp:100,alive:true,level:5}]
  }));
  const events=[
    {type:'hit',sourceId:'b',targetId:'a',tick:6,damage:55,seq:1},
    {type:'ko',sourceId:'b',targetId:'a',tick:12,seq:2}
  ];
  const archive=recordedFrames(frames);
  const reference=buildHighlights('duel',archive,events);
  assert.ok(reference.some(h=>h.kind==='comeback'));
  assert.ok(reference.some(h=>h.kind==='lower-level-win'));
  assert.deepEqual(buildHighlights('duel',archive,events,healthSamples(frames)),reference);
  assert.deepEqual(buildHighlights('duel',archive,events,healthSamples(structuredClone(frames))),reference);
  assert.equal([...healthSamples(frames)][0].objects,undefined);
  assert.deepEqual(Object.keys(frames[0]).sort(),['byteLength','data','tick']);
  const replacement=packLeagueFrame({tick:0,events:[],objects:[],balls:[{hp:1,maxHp:100},{hp:2,maxHp:100}]});
  Object.assign(frames[0],replacement);
  assert.deepEqual([...healthSamples(frames)][0],archive.at(0));
  assert.ok(!buildHighlights('duel',archive,events,healthSamples(frames)).some(h=>h.kind==='comeback'));
  frames[1].data='AAAA';
  assert.throws(()=>buildHighlights('duel',archive,events,healthSamples(frames)));
});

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

test('missing a heartbeat reproduces 1006 only on the nonresponding peer', {timeout:10000},async t=>{
  // Fault injection, separate from the unmodified timers in the load test.
  t.mock.timers.enable({apis:['setInterval']});
  const app=createGameServer({production:false,origins:[]});
  t.after(()=>app.close());
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const url='ws://127.0.0.1:'+app.server.address().port+'/ws';
  const online=await TestPeer.connect(url);
  const [serverPeer]=app.wss.clients;
  const silent=await TestPeer.connect(url,{autoPong:false});
  const heard=once(silent.ws,'ping'),reply=once(serverPeer,'pong');
  t.mock.timers.tick(30000);
  await Promise.all([heard,reply]);
  assert.equal(silent.ws.readyState,1);
  const lost=once(silent.ws,'close'),again=once(serverPeer,'pong');
  t.mock.timers.tick(30000);
  assert.equal((await lost)[0],1006);
  await again;
  assert.equal(online.ws.readyState,1);
  await assert.rejects(silent.send('advance'),/1006.*before advance/);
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

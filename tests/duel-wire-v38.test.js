import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createGameServer,output,sendCupSnapshot} from '../apps/server/index.js';
import {TestPeer} from '../tools/ws-client.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signatureRef} from '../packages/content/signature-build.js';

test('A8/C22 · 31 sockets, fresh epoch, targeted traffic, simultaneous replies, retry and read-only recovery',async t=>{
  const password='local-only-v38',app=createGameServer({password,production:false,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const peers=[];
  t.after(async()=>{for(const peer of peers)peer.disconnect();await app.close();});
  const connect=async(type,fields)=>{
    const p=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');
    peers.push(p);p.info=await p.send(type,{...meta,...fields});return p;
  };
  const host=await connect('create',{password}),code=host.info.code,room=app.rooms.get(code);
  const pupils=[];
  for(let i=0;i<30;i++)pupils.push(await connect('join',{code,name:'소켓'+i}));
  await host.until(p=>p.state?.room.players.length===30);
  await host.send('start');await host.until(p=>p.state.room.phase==='QUIZ');
  for(const phase of ['FORGE','ACTIVE']){
    await host.send('advance',{confirm:true});await host.until(p=>p.state.room.phase===phase);
  }
  await Promise.all(pupils.map(p=>p.until(x=>x.state.room.phase==='ACTIVE')));
  const stamp=p=>({connectionEpoch:p.info.connectionEpoch,phaseRevision:p.state.room.phaseRevision});
  const [a,old]=pupils;
  const invite=(p,q)=>p.send('challenge',{...stamp(p),targetId:q.state.me.id,...signatureRef(p.state.me.inventory.slots[0])});
  const first=await invite(a,old);
  await old.until(x=>x.state.me.incomingChallenge?.inviteId===first.inviteId);
  const b=pupils[1]=await connect('resume',{code,token:old.info.token});
  await b.until(x=>x.state?.room.phase==='ACTIVE');
  assert.equal(room.ranking.invites.entries.size,0);assert.ok(!b.state.me.incomingChallenge);
  assert.ok(b.info.connectionEpoch>old.info.connectionEpoch);
  const status=(targetId)=>b.send('commandStatus',{...stamp(b),targetId,targetType:'challengeRespond'});
  assert.deepEqual(await status('never-arrived'),{applied:false});
  await assert.rejects(b.send('challengeRespond',{...stamp(b),accept:true,inviteId:first.inviteId}));
  const all=[host,...pupils],seen=[];
  for(const p of all)p.ws.on('message',raw=>{
    const message=JSON.parse(raw);
    if(message.type==='state')seen.push({p,wire:raw.toString(),size:raw.length});
  });
  const pairs=pupils.filter((_,i)=>i%2===0).map((p,i)=>[p,pupils[2*i+1]]);
  const sent=await Promise.all(pairs.map(([p,q])=>invite(p,q)));
  await Promise.all(pairs.map(([,q],i)=>q.until(x=>x.state.me.incomingChallenge?.inviteId===sent[i].inviteId)));
  await host.until(x=>x.state.room.ranking.pendingInvites===15);
  assert.equal(room.ranking.active.size,0);
  for(const {p,wire} of seen)for(const [i,{inviteId}] of sent.entries())
    if(!pairs[i].includes(p))assert.ok(!wire.includes(inviteId));
  // Each pair sees private summaries, others get only the periodic room broadcast.
  const bytes=seen.reduce((n,m)=>n+m.size,0);
  assert.ok(seen.length<15*10,'per-request all-room flood');
  t.diagnostic(JSON.stringify({invites:sent.length,fullStates:seen.length,decodedBytes:bytes,
    meanBytesPerPair:Math.round(bytes/sent.length),peakStateBytes:Math.max(...seen.map(m=>m.size))}));
  const accept={...stamp(b),inviteId:sent[0].inviteId,accept:true};
  for(const wrong of [{runId:'old-run'},{phaseRevision:accept.phaseRevision-1},{connectionEpoch:old.info.connectionEpoch}])
    await assert.rejects(b.send('challengeRespond',{...accept,...wrong}));
  assert.equal(room.ranking.active.size,0);
  const decisions=await Promise.allSettled([
    b.send('challengeRespond',accept,'confirmed'),
    b.send('challengeRespond',{...accept,accept:false}),
    ...pairs.slice(1).map(([,q],i)=>q.send('challengeRespond',{...stamp(q),inviteId:sent[i+1].inviteId,accept:true}))
  ]);
  assert.equal(decisions[1].status,'rejected');
  assert.equal(decisions.filter(x=>x.status==='fulfilled').length,15);
  const reply=decisions[0].value;
  assert.deepEqual(await b.send('challengeRespond',accept,'confirmed'),reply);
  assert.deepEqual(await status('confirmed'),{applied:true,result:reply});
  await Promise.all(pupils.map(p=>p.until(x=>!!x.state.me.currentMatch)));
  assert.equal(room.ranking.active.size,15);assert.equal(room.ranking.invites.entries.size,0);
  assert.equal(new Set(pupils.map(p=>p.state.me.currentMatch)).size,15);
  for(const [p,q] of pairs)assert.equal(p.state.me.currentMatch,q.state.me.currentMatch);
  assert.equal(a.state.me.currentMatch,reply.matchId);
});

test('C22 · dropped cup frames never suppress authoritative state or a changed round',()=>{
  const ws={readyState:1,bufferedAmount:300*1024,once(){},sent:[],send(s,cb){this.sent.push(JSON.parse(s));cb();}};
  const battle={battleId:'cup',round:1,arenas:[],cupPresentation:{stage:'round-results',stageId:4,bracketRevision:9}};
  const packet={type:'battle',runId:'one',battle};
  assert.equal(sendCupSnapshot(ws,packet),false);
  const state={type:'state',room:{runId:'one',phaseRevision:5,stateSeq:10,battle},me:{challengeNotice:'만료'}};
  assert.equal(output(ws,state),true);assert.deepEqual(ws.sent,[state]);
  ws.bufferedAmount=0;
  assert.ok(sendCupSnapshot(ws,packet));assert.ok(!sendCupSnapshot(ws,packet));
  battle.cupPresentation={stage:'round-intro',stageId:5,bracketRevision:10};
  assert.ok(sendCupSnapshot(ws,packet));
  assert.ok(sendCupSnapshot(ws,{...packet,runId:'two'}));
  assert.equal(ws.sent.length,4);
});

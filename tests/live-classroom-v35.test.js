import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import jsQR from 'jsqr';
import {PNG} from 'pngjs';
import {TestPeer} from '../tools/ws-client.js';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signatureRef,signaturePreset} from '../packages/content/signature-build.js';
import {forgeQuote} from '../packages/content/forge.js';
import {studentLink} from '../public/classroom-live.js';

test('live client crosses forge cutoff with one protected receipt at four interruption points',()=>{
  const rows=execFileSync(process.execPath,['tools/live-wire-v35.mjs'],{encoding:'utf8',timeout:45000})
    .trim().split(/\r?\n/).map(s=>JSON.parse(s));
  assert.deepEqual(rows.map(r=>r.cut),['before-send','before-ack','after-ack','after-state']);
  assert.deepEqual(rows.map(r=>r.charged),[0,5,5,5]);
  assert.deepEqual(rows.map(r=>r.draws),[0,2,2,2]);
  for(const [i,r] of rows.entries()){
    assert.equal(r.attempt,1);
    assert.equal(r.choice,i>0);
    const trace=r.trace.slice(r.trace.indexOf('>resume'));
    assert.equal(trace[1],'<ack');
    assert.equal(trace[2],'<ACTIVE');
    if(i<3)assert.equal(trace[3],'>commandStatus');
  }
});

async function local(t){
  const password=randomUUID(),buildSha='a'.repeat(40);
  const game=createGameServer({production:true,origins:['https://class.invalid'],password,buildSha});
  game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
  const base='http://127.0.0.1:'+game.server.address().port;
  const all=[];
  t.after(async()=>{for(const p of all)p.disconnect();await game.close();});
  async function connect(origin='https://class.invalid'){
    const peer=await TestPeer.connect(base.replace('http','ws')+'/ws',{origin});
    all.push(peer);return peer;
  }
  async function enter(type,fields={}){
    const peer=await connect();
    peer.seat=await peer.send(type,{...meta,...fields});
    await peer.until(p=>p.state?.me.id===p.seat.playerId);
    return peer;
  }
  const create=()=>enter('create',{password});
  const join=(host,name='동일')=>enter('join',{code:host.seat.code,name});
  const resume=peer=>enter('resume',{code:peer.seat.code,token:peer.seat.token});
  return {game,base,buildSha,connect,create,join,resume};
}
const phase=(p,phase)=>p.until(x=>x.state?.room.phase===phase);
async function start(host){
  await host.send('start');await phase(host,'QUIZ');
}
async function advance(host,to){
  await host.send('advance',{confirm:true});await phase(host,to);
}
const current=p=>p.state.me.inventory.slots[0];
const lookup=(p,targetType,targetId,fields={})=>p.send('commandStatus',{targetType,targetId,connectionEpoch:p.seat.connectionEpoch,...fields});

test('health and WSS probe expose only public version fields, no room allocation, QR round trips a zero-prefixed code',async t=>{
  const {game,base,buildSha,connect}=await local(t);
  const peer=await connect();
  for(const path of ['/health','/healthz']){
    const res=await fetch(base+path);
    assert.equal(res.headers.get('access-control-allow-origin'),null);
    assert.deepEqual(await res.json(),{ok:true,protocol:6,...meta,buildSha});
  }
  assert.deepEqual(await peer.send('probe',meta),{...meta,buildSha});
  await assert.rejects(peer.send('probe',{...meta,buildVersion:'3.4.1'}),/새로고침/);
  await assert.rejects(peer.send('commandStatus',{targetId:'x'}));
  await assert.rejects(connect('https://unrelated.invalid'),/403/);
  assert.equal(game.rooms.size,0);
  const link=studentLink('https://yeomt.github.io/YeomBallForge/?other=1#fragment','012345').toString();
  assert.equal(link,'https://yeomt.github.io/YeomBallForge/?code=012345');
  const png=await fetch(base+'/api/qr?url='+encodeURIComponent(link));
  const {data,width,height}=PNG.sync.read(Buffer.from(await png.arrayBuffer()));
  assert.equal(jsQR(new Uint8ClampedArray(data),width,height).data,link);
  for(const asset of ['classroom-live.js','classroom-live.css','classroom-replay.js','session-network.js']){
    assert.equal((await fetch(base+'/'+asset)).status,200);
  }
});

test('start requires an eligible connection, roster removal and stale teacher confirmation cannot cross revisions',async t=>{
  const {create,join,resume}=await local(t);
  const h=await create(),a=await join(h);
  a.disconnect();await h.until(p=>p.state.room.players[0]?.connected===false);
  await assert.rejects(h.send('start'),/접속/);
  const b=await join(h),removed=once(b.ws,'close');
  await h.send('remove',{playerId:b.seat.playerId});assert.equal((await removed)[0],4003);
  await assert.rejects(resume(b),/만료/);
  await resume(a);await start(h);
  const rev=h.state.room.phaseRevision;
  await h.send('pause');await h.send('resumeGame');
  await assert.rejects(h.send('close',{phaseRevision:rev}),/단계/);
  assert.equal(h.state.room.phase,'QUIZ');
});

test('journal is scoped to one player, epoch and run, even after a phase change and lost answer ACK',async t=>{
  const {create,join,resume,game}=await local(t);
  const h=await create(),a=await join(h),other=await join(h);
  await start(h);await phase(a,'QUIZ');
  const room=game.rooms.get(h.seat.code),p=room.students.get(a.seat.playerId),q=p.rankingQuestion;
  const payment={questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id};
  const old=once(a.ws,'close');
  const ack=await a.send('answer',payment,'attempt');
  const restored=await resume(a);
  assert.equal((await old)[0],4001);
  assert.equal(ack.awarded,2);
  assert.equal(restored.state.me.inventory.tickets,12);
  assert.equal(restored.state.me.lastAnswer.attemptId,q.attemptId);
  await assert.rejects(restored.send('answer',payment),/첫 제출/);
  await advance(h,'FORGE');await phase(restored,'FORGE');
  const size=p.seen.size;
  assert.deepEqual(await lookup(restored,'answer','attempt'),{applied:true,result:ack});
  assert.deepEqual(await lookup(other,'answer','attempt'),{applied:false});
  await assert.rejects(lookup(restored,'answer','attempt',{connectionEpoch:a.seat.connectionEpoch}),/연결/);
  await assert.rejects(lookup(restored,'enhance','attempt'),/종류/);
  assert.deepEqual(await restored.send('answer',payment,'attempt'),ack);
  assert.equal(p.seen.size,size);assert.equal(p.inventory.tickets,12);
  const runId=room.runId;
  await h.send('endSession',{confirm:true});await phase(h,'RESULTS');
  await h.send('rematch');await phase(restored,'LOBBY');
  await assert.rejects(lookup(restored,'answer','attempt',{runId}),/이전 경기/);
  await assert.rejects(restored.send('answer',{...payment,runId},'attempt'),/이전 경기/);
  assert.deepEqual(await lookup(restored,'answer','attempt'),{applied:false});
});

test('closing a queued socket releases it, replacing a paired socket restores exactly one existing match',async t=>{
  const {game,create,join,resume}=await local(t);
  const h=await create(),a=await join(h),b=await join(h);
  const room=game.rooms.get(h.seat.code);
  await start(h);await advance(h,'FORGE');await advance(h,'ACTIVE');await phase(a,'ACTIVE');
  const first=signatureRef(current(a));
  await a.send('queue',first,'one');
  const moved=await resume(a);
  assert.equal(moved.state.me.queue,null);assert.ok(moved.state.me.queueCancelled);
  assert.equal(current(moved).locked,false);
  await moved.send('queue',first,'one');assert.equal(room.ranking.active.size,0);
  assert.equal(room.students.get(a.seat.playerId).queue,null);
  await moved.send('queue',signatureRef(current(moved)),'two');
  await b.send('queue',signatureRef(current(b)),'other');
  const match=[...room.ranking.active.values()][0],back=await resume(moved);
  assert.equal(back.state.me.currentMatch,match.id);
  assert.equal(back.state.me.queueCancelled,false);
  await back.send('queue',first,'two');
  assert.equal(room.ranking.active.size,1);assert.equal(room.ranking.active.get(match.id),match);
  await h.send('endSession',{confirm:true});await phase(back,'DRAINING');
  assert.equal(back.state.room.ranking.activeCount,1);
  await assert.rejects(back.send('queue',first));
  await assert.rejects(back.send('enhance',first));
});

test('two independent classes with identical names retain private banks, offers, answers, tokens and match history',async t=>{
  const {game,create,join,resume}=await local(t);
  let h=await create();
  const g=await create(),x=await join(h),y=await join(h),z=await join(g),w=await join(g);
  const setup=async (host,label)=>{
    await host.send('bank',{text:label+'|A|B|C|D',filename:'questions.txt'});
    await assert.rejects(host.send('bank',{text:'\nBAD'}),/2줄/);
    await host.until(p=>p.state.room.bank.count===1);
    await start(host);
  };
  await setup(h,'first-bank');await setup(g,'second-bank');
  await phase(x,'QUIZ');await phase(z,'QUIZ');
  const r=game.rooms.get(h.seat.code),s=game.rooms.get(g.seat.code),p=s.students.get(z.seat.playerId);
  const q=p.rankingQuestion;
  await z.send('answer',{questionId:q.id,attemptId:q.attemptId,answerId:q.answers.find(a=>a.id!==q.correctAnswer.id).id});
  await advance(g,'FORGE');await phase(z,'FORGE');
  const ball=Object.assign(p.inventory.slots[0],signaturePreset('bolt',3));
  const draws=[0,.02,.8];s.signatureDraw=()=>draws.shift();
  const receipt=await z.send('enhance',{...signatureRef(ball),protect:false,quote:forgeQuote(ball)},'private-roll');
  await z.until(peer=>current(peer).lastForge?.resultId===receipt.resultId);
  await new Promise(resolve=>setTimeout(resolve,550));
  await z.send('ackForge',{...signatureRef(current(z)),resultId:receipt.resultId});
  await z.until(peer=>current(peer).hiddenOffer);
  const offer=current(z).hiddenOffer;
  const otherRun=s.runId,amount=p.inventory.tickets;
  await advance(h,'FORGE');await advance(h,'ACTIVE');await phase(y,'ACTIVE');
  await x.send('queue',signatureRef(current(x)));await y.send('queue',signatureRef(current(y)));
  const match=[...r.ranking.active.values()][0];
  await h.send('watch',{matchId:match.id});
  h=await resume(h);assert.equal(h.state.me.focus,match.id);
  await assert.rejects(g.send('watch',{matchId:match.id}));
  await assert.rejects(w.send('replay',{matchId:match.id}));
  await assert.rejects(x.send('resume',{code:g.seat.code,token:x.seat.token}));
  for(const peer of [x,y,w]){
    const packet=JSON.stringify(peer.state);
    for(const secret of [z.seat.token,h.seat.token,receipt.resultId,offer.offerId,q.attemptId,'second-bank'])
      assert.equal(packet.includes(secret),false);
    assert.equal(peer.state.room.bank,undefined);
    for(const player of peer.state.room.players)assert.equal(player.inventory,undefined);
  }
  await h.send('endSession',{confirm:true});await phase(h,'DRAINING');
  // Local isolation fixture only. Advance logical time here, never in the real-time trials.
  for(let i=0;i<500&&r.phase!=='RESULTS';i++)r.tick(Date.now()+100*i);
  await phase(h,'RESULTS');await h.send('rematch');await phase(h,'LOBBY');
  const closed=once(x.ws,'close');await h.send('close');assert.equal((await closed)[0],4002);
  assert.equal(game.rooms.size,1);assert.equal(s.runId,otherRun);
  assert.equal(p.inventory.tickets,amount);assert.equal(s.phase,'FORGE');
  assert.equal(p.inventory.slots[0].hiddenOffer.offerId,offer.offerId);
  assert.equal(s.bank.items[0].text,'second-bank');
});

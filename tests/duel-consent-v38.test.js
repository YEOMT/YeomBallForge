import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signatureQuote} from '../packages/content/signature-economy.js';
import {checkCompatibility,checkEnvelope,SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {RANKING_RULES} from '../apps/server/ranking.js';
import {INVITES} from '../apps/server/duel-invites.js';

function lesson(n=4,finalTournament=false){
  const room=new Room('380001',0,SIGNATURE_RULESET),host=room.teacher;
  const players=Array.from({length:n},(_,i)=>room.add('도전'+i));
  let now=0,serial=0;
  const send=(p,type,fields={},commandId='d'+(++serial))=>room.dispatch(p,{
    runId:room.runId,phaseRevision:room.phaseRevision,connectionEpoch:p.epoch,commandId,type,...fields
  },now);
  send(host,'settings',{mode:'ranking',sessionMinutes:5,finalTournament});send(host,'start');
  room.advance(0);room.advance(0);
  const r=room.ranking;
  const act=(p,type,extra={},id)=>send(p,type,{...signatureRef(p.inventory.slots[p.inventory.battleSlotId]),...extra},id);
  const invite=(a,b,id)=>act(a,'challenge',{targetId:b.id},id).inviteId;
  const reply=(p,inviteId,accept=true,id)=>send(p,'challengeRespond',{inviteId,accept},id);
  return {room,host,players,r,send,act,invite,reply,at:t=>room.tick(now=t),state:p=>room.state(p,now)};
}
const totals=p=>[p.wins,p.losses,p.rating,p.inventory.tickets,p.currentMatch,p.queue,p.inventory.slots[0].locked];
test('A1–A2 · only the recipient can commit the same two entries once, even with reordered commands',()=>{
  const {players:[a,b,c],invite,reply,room,r,host,state,at,send}=lesson();
  const initial=[a,b].map(totals),id=invite(a,b,'issue');
  assert.equal(r.active.size,0);assert.deepEqual([a,b].map(totals),initial);
  const summary=state(b).me.incomingChallenge;
  assert.equal(summary.inviteId,id);assert.equal(summary.expiresAtClockMs,15000);
  assert.deepEqual(Object.keys(summary.opponent).sort(),['ballName','classId','id','level','name']);
  assert.equal(state(a).me.outgoingChallenge.inviteId,id);
  assert.equal(state(host).room.ranking.pendingInvites,1);
  for(const p of [host,c])assert.ok(!JSON.stringify(state(p)).includes(id));
  assert.equal(invite(a,b,'issue'),id);
  for(const op of [()=>invite(c,b),()=>invite(b,a),()=>reply(c,id),()=>reply(a,id),()=>reply(b,id,'true'),
    ()=>reply(b,id+'x'),()=>send(b,'challengeCancel',{inviteId:id}),()=>send(b,'challengeRespond',{inviteId:id,accept:true,connectionEpoch:-1}),
    ()=>send(b,'challengeRespond',{inviteId:id,accept:true,runId:'previous'}),()=>send(b,'challengeRespond',{inviteId:id,accept:true,phaseRevision:-1})])
    assert.throws(op);
  at(14999);assert.equal(r.active.size,0);
  const ok=reply(b,id,true,'yes');
  assert.equal(ok.matchId,a.currentMatch);assert.ok(a.currentMatch);assert.equal(b.currentMatch,a.currentMatch);
  assert.deepEqual(reply(b,id,true,'yes'),ok);
  assert.equal(room.commandStatus(b,{runId:room.runId,targetType:'challengeRespond',targetId:'yes'}).result.matchId,ok.matchId);
  assert.throws(()=>reply(b,id,false));assert.throws(()=>reply(b,id));assert.throws(()=>send(a,'challengeCancel',{inviteId:id}));
  const m=r.active.get(ok.matchId);
  assert.equal(m.kind,'challenge');assert.equal(m.playAt,17999);
  at(17999);assert.equal(m.arena.tick,0);
  for(let time=18000;r.active.size&&time<61000;time+=100)at(time);
  assert.equal(r.completed.size,1);assert.equal(r.records.size,1);
  assert.equal(a.wins+b.wins,1);assert.equal(a.losses+b.losses,1);
  assert.equal(a.rating+b.rating,2000);assert.equal(r.invites.entries.size,0);
  assert.deepEqual(reply(b,id,true,'yes'),ok);assert.equal(r.completed.size,1);
  assert.throws(()=>invite(a,b),/연출/);
});

test('A3/4 · exact logical expiry, paused response, cancel, refusal cooldown and old run',()=>{
  const {players:[a,b],r,host,invite,reply,send,room,at,state}=lesson();
  const initial=[a,b].map(totals);
  const id=invite(a,b);at(4000);send(host,'pause');at(54000);
  assert.equal(r.clockMs,4000);assert.throws(()=>reply(b,id),/일시정지/);
  send(host,'resumeGame');at(64999);assert.ok(state(b).me.incomingChallenge);
  at(65000);assert.ok(!state(b).me.incomingChallenge);assert.throws(()=>reply(b,id));
  assert.match(state(a).me.challengeNotice,/시간/);
  const next=invite(a,b);reply(b,next,false);assert.throws(()=>reply(b,next));
  at(84999);assert.throws(()=>invite(a,b),/20초/);at(85000);
  send(a,'challengeCancel',{inviteId:invite(a,b)});assert.throws(()=>invite(a,b),/1분/);
  assert.deepEqual([a,b].map(totals),initial);
  at(110000);
  const final=invite(a,b),old=room.runId;
  send(host,'endSession',{confirm:true});assert.equal(r.invites.entries.size,0);
  assert.throws(()=>reply(b,final));at(110001);assert.equal(room.phase,'RESULTS');
  send(host,'rematch');assert.throws(()=>send(b,'challengeRespond',{accept:true,inviteId:final,runId:old}));
});

test('A3 · disconnect, new epoch, close and league finals all revoke consent and clear reservations',()=>{
  for(const event of ['sender','target','new-epoch','close','finals']){
    const {players:[a,b],host,r,room,invite,reply,send,at}=lesson(3,true);
    const id=invite(a,b);
    if(event==='sender')a.socket=null;
    if(event==='target')b.socket.readyState=3;
    if(event==='new-epoch')b.epoch++;
    if(event==='close')send(host,'close');
    if(event==='finals')send(host,'endSession',{confirm:true});
    at(10);assert.equal(r.invites.entries.size,0);assert.equal(r.active.size,0);
    if(event==='finals'){assert.equal(room.phase,'LOCKED');at(4010);assert.equal(room.phase,'BATTLE');}
    assert.throws(()=>reply(b,id));assert.equal(r.completed.size,0);
  }
});

test('A5/6 · changing builds, hidden or skill choices, other slots, queues and stale refs cannot replace an invite',()=>{
  for(const change of ['revision','generation','instanceId','slot','enhance','augment','hidden','receipt']){
    const {players:[a,b,c],invite,reply,act,send,r,at}=lesson();
    const id=invite(a,b),ball=b.inventory.slots[0];
    assert.throws(()=>act(a,'queue'));assert.throws(()=>act(b,'queue'));
    assert.throws(()=>send(b,'challengeRespond',{inviteId:'forged',accept:true}));
    if(change==='revision')ball.revision++;
    if(change==='generation')ball.generation++;
    if(change==='instanceId')ball.instanceId='replacement';
    if(change==='slot'){
      send(b,'createBall',{slotId:1,generation:b.inventory.generations[1]});
      send(b,'selectBattleSlot',signatureRef(b.inventory.slots[1]));
    }
    if(change==='enhance')act(b,'enhance',{protect:false,quote:signatureQuote(ball,false)});
    if(change==='augment')ball.pendingChoice='augment';
    if(change==='hidden')ball.hiddenOffer={expiresAt:8000};
    if(change==='receipt')ball.lastForge={acknowledged:false};
    at(10);assert.throws(()=>reply(b,id),change);assert.equal(r.active.size,0);
    assert.equal(r.invites.entries.size,0);assert.equal(a.queue,null);assert.equal(ball.locked,false);
    act(c,'queue');assert.throws(()=>invite(a,c));act(a,'queue');
    assert.equal(r.active.size,1);assert.equal(c.currentMatch,a.currentMatch);assert.equal(b.currentMatch,null);
  }
});

test('A7 · explicit pairs wait outside the quick pool, get priority, and have a hard timeout',()=>{
  // 30 seats cannot fit two extra people alongside 15 real duels. Exercise
  // exactly the same capacity predicate by occupying the 15 arena slots.
  for(const release of ['room','disconnect','timeout','end']){
    const {players:[a,b,c,d],send,invite,reply,r,host,at}=lesson();
    const id=invite(a,b);
    for(let i=0;i<RANKING_RULES.maxMatches;i++)r.active.set('held'+i,{id:'held'+i,startedAt:0});
    const accepted=reply(b,id);
    assert.equal(accepted.status,'accepted');assert.equal(r.invites.privateState(a).outgoingChallenge.status,'accepted');
    assert.throws(()=>reply(b,id));assert.equal(a.queue,null);assert.equal(b.queue,null);
    for(const p of [c,d]){const ball=p.inventory.slots[0];r.queue(p,0,ball.instanceId,ball.revision);}
    r.matchWaiting();assert.equal(c.currentMatch,null);
    if(release==='room'){
      r.active.delete('held0');r.matchWaiting();
      assert.ok(a.currentMatch&&a.currentMatch===b.currentMatch);assert.equal(c.currentMatch,null);
      r.active.delete('held1');r.matchWaiting();assert.ok(c.currentMatch===d.currentMatch&&d.currentMatch);
      assert.equal(r.active.size,15);
      for(let i=2;i<RANKING_RULES.maxMatches;i++)r.active.delete('held'+i);
      const direct=a.currentMatch,quick=c.currentMatch;
      for(let time=100;time<=45000&&r.active.size;time+=100)at(time);
      assert.equal(r.completed.size,2);
      assert.ok(r.completed.has(direct)&&r.completed.has(quick));
      assert.deepEqual([a,b,c,d].map(p=>p.wins+p.losses),[1,1,1,1]);
      assert.throws(()=>reply(b,id));
    }else{
      if(release!=='end')r.active.clear();
      if(release==='disconnect')a.socket=null;
      if(release==='timeout')r.clockMs+=INVITES.wait;
      if(release==='end'){send(host,'endSession',{confirm:true});r.active.clear();}
      r.matchWaiting();assert.equal(a.currentMatch,null);assert.equal(b.currentMatch,null);
    }
    assert.equal(r.invites.approved.size,0);
  }
});

test('A8 · 30 seats bound both directions, rate windows, public availability and private payload',()=>{
  const {players,invite,host,state,r,send}=lesson(30);
  for(let i=0;i<30;i+=2)invite(players[i],players[i+1]);
  assert.equal(r.invites.entries.size,15);assert.equal(r.invites.byPlayer.size,30);
  assert.equal(state(host).room.ranking.pendingInvites,15);
  for(const p of players){
    assert.ok(state(p).room.ranking.standings.every(x=>!x.challengeable));
    const own=r.invites.byPlayer.get(p.id),raw=JSON.stringify(state(p));
    for(const id of r.invites.entries.keys())assert.equal(raw.includes(id),own.id===id);
  }
  for(const inv of [...r.invites.entries.values()])send(inv.from,'challengeCancel',{inviteId:inv.id});
  for(let i=0;i<30;i++){
    const a=players[i],b=players[(i+1)%30];
    for(let count=i%2===0?1:0;count<3;count++)send(a,'challengeCancel',{inviteId:invite(a,b)});
    assert.throws(()=>invite(a,b),/1분/);
  }
  assert.equal(r.invites.sent.size,30);
  assert.ok([...r.invites.sent.values()].every(window=>window.length===3));
  assert.equal(r.invites.entries.size,0);
});

test('C · 3.12.0 keeps protocol and rejects old economy and client releases',()=>{
  assert.deepEqual([SIGNATURE_HANDSHAKE.version,SIGNATURE_HANDSHAKE.abilityRevision,SIGNATURE_HANDSHAKE.economyVersion],[6,17,'signature-economy-v3.11.0']);
  for(const key of ['buildVersion','combatVersion','contentVersion']){
    assert.equal(SIGNATURE_HANDSHAKE[key],key==='combatVersion'?'3.11.1':'3.12.0');
    assert.throws(()=>checkCompatibility({...SIGNATURE_HANDSHAKE,[key]:'3.7.0'},{}),e=>e.code==='VERSION_MISMATCH');
  }
  for(const type of ['challenge','challengeRespond','challengeCancel'])checkEnvelope({commandId:'m',type});
});

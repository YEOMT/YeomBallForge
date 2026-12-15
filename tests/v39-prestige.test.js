import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {createArena,arenaSnapshot} from '../packages/sim/arena.js';
import {SIGNATURE_RULESET,SIGNATURE_CLASSES,activeSignature} from '../packages/content/signature-v3.js';
import {signatureRef,signaturePreset,signatureReady} from '../packages/content/signature-build.js';
import {signatureQuote,signatureResetQuote} from '../packages/content/signature-economy.js';
import {effectiveDisplayLevel,MAX_LEVEL,tierOf} from '../packages/content/economy.js';
import {createBall} from '../packages/content/inventory.js';
import {unpackFrame} from '../apps/server/replay-record.js';

const prestige=(classId,extra)=>signaturePreset(classId,19,'abc','b',extra);
const near=(value,want)=>assert.ok(Math.abs(value-want)<1e-7,value+' expected '+want);

function lesson(mode='ranking') {
  const room=new Room('390021',0,SIGNATURE_RULESET);
  room.settings.mode=mode;
  const p=room.add('도약'), q=room.add('관전');
  let now=0, count=0;
  room.startQuiz(now);room.advance(now);
  const slot=(id=0,who=p)=>who.inventory.slots[id];
  const tick=ms=>room.tick(now+=ms);
  const send=(type,fields={},id=0,who=p,commandId='act'+(++count))=>{
    const b=slot(id,who);
    return room.dispatch(who,{type,commandId,runId:room.runId,phaseRevision:room.phaseRevision,
      connectionEpoch:who.epoch,...signatureRef(b),resultId:b.lastForge?.resultId,...(type==='resetBall'?{confirm:true,quote:signatureResetQuote(b)}:{}),...fields},now);
  };
  const enhance=(rng,protect=false,id=0)=>{
    const msg={quote:signatureQuote(slot(id),protect),protect};
    room.signatureDraw=()=>{assert.ok(rng.length,'unexpected roll');return rng.shift();};
    const r=send('enhance',msg,id);
    assert.equal(rng.length,0);
    tick(800);
    send('ackForge',{},id);
    return r;
  };
  return {p,q,room,slot,tick,send,enhance,advance:()=>room.advance(now),state:who=>room.state(who,now)};
}

test('Prestige in all 26 arenas affects HP and attack exactly once, never skills, image, mass, speed or radius',()=>{
  assert.equal(MAX_LEVEL,19);
  assert.equal(tierOf(19),1);
  for(const classId of Object.keys(SIGNATURE_CLASSES)) {
    function fixture(extra) {
      const hero={...prestige(classId,extra),id:'hero'};
      const arena=createArena([hero,{...signaturePreset('basic',0),id:'other'}],{seed:'prestige'});
      return {hero,b:arena.balls[0],wire:arenaSnapshot(arena).balls[0]};
    }
    const base=fixture(0);
    for(const [extra,hp,attack] of [[1,1.025,1.015],[2,1.05,1.03]]) {
      const {hero,b,wire}=fixture(extra);
      assert.equal(effectiveDisplayLevel(wire),20+extra);
      assert.equal(wire.tier,1);
      assert.equal(b.ballId,base.b.ballId);
      assert.equal(b.ballName,base.b.ballName);
      assert.deepEqual(activeSignature(hero),activeSignature(base.hero));
      near(b.hp,base.b.hp*hp);
      near(b.atk,base.b.atk*attack);
      near(b.sig.damageScale,base.b.sig.damageScale*attack);
      for(const key of ['r','vx','vy','angle'])near(b[key],base.b[key]);
      assert.deepEqual(b.cl,base.b.cl);
      assert.equal(b.sig.guard,0);
    }
  }
  for(const [level,extra] of [[18,1],[19,3],[19,-1],[19,'1']]) {
    assert.throws(()=>signaturePreset('mace',level,'abc','a',extra));
    assert.equal(signatureReady({...prestige('mace',0),level,prestige:extra}),false);
  }
});

test('Protected prestige holds and ordinary failures remove prestige and debit their slot exactly once',()=>{
  for(const extra of [0,1])for(const used of [false,true])for(const protect of [false,true]) {
    const {p,slot,send,enhance}=lesson();
    Object.assign(slot(),prestige('sig_rail',extra),{investedTickets:32,safeguardUsed:used});
    p.inventory.safeguardUsed=used;
    p.inventory.tickets=40;
    Object.assign(createBall(p.inventory,1),prestige('mace',1),{investedTickets:500});
    const price=protect?8:3;
    const q=signatureQuote(slot(),protect);
    const original=structuredClone(slot().augmentPicks);
    for(const fields of [{sourceDisplayLevel:2},{targetDisplayLevel:2},{generation:-1},{instanceId:'invalid'},{buildRevision:99}]) {
      assert.throws(()=>send('enhance',{protect,quote:{...q,...fields}}));
    }
    const r=enhance([extra?.02:.03],protect);
    assert.equal(r.success,false);
    assert.equal(r.displayLevel,protect?20+extra:10+extra);
    assert.equal(slot().prestige,protect?extra:0);
    assert.equal(r.ticketCost,price);
    assert.equal(r.refundedTickets,0);
    assert.equal(p.inventory.tickets,40-price+r.refundedTickets);
    assert.equal(slot().investedTickets,32+price);
    assert.deepEqual(slot().augmentPicks,original);
    assert.equal(p.inventory.safeguardUsed,used);
    assert.equal(slot(1).investedTickets,500);
    assert.equal(effectiveDisplayLevel(slot(1)),21);
    if (!protect) {
      send('resetBall');
      assert.equal(p.inventory.tickets,40-3+21);
    }
  }
});

test('A paid Lv.21 or Lv.22 offers one job. Acceptance starts an empty ledger, expiry and refusal keep the upgraded build',()=>{
  for(const extra of [0,1])for(const decision of ['accepted','declined','expired']) {
    const {p,slot,send,enhance,tick,state}=lesson();
    Object.assign(slot(),prestige('sig_pure_basic',extra),{investedTickets:37,safeguardUsed:true});
    Object.assign(p.inventory,{changePasses:1,safeguardUsed:true,tickets:80,highestBuild:structuredClone(slot())});
    const original=structuredClone(slot());
    const r=enhance([0,.029999,.999999],true);
    assert.equal(r.displayLevel,21+extra);
    const {offerId,classId}=slot().hiddenOffer;
    assert.equal(classId,'sig_vampire');
    assert.equal(p.inventory.tickets,72);
    assert.equal(slot().investedTickets,45);
    const decide=()=>send('hidden',{offerId,accept:decision==='accepted'},0,p,'choice');
    if (decision==='expired') {
      tick(30001);
      assert.throws(decide);
    }else{
      const result=decide();
      assert.deepEqual(decide(),result);
      assert.equal(result.ready,true);
    }
    assert.equal(slot().hiddenOffer,null);
    assert.equal(slot().pendingChoice,null);
    assert.equal(slot().lastForge.resolvedOffer.decision,decision);
    assert.equal(slot().lastForge.displayLevel,21+extra);
    assert.equal(p.inventory.tickets,72);
    assert.equal(p.inventory.changePasses,1);
    assert.equal(p.inventory.safeguardUsed,true);
    if (decision!=='accepted') {
      assert.equal(slot().classId,original.classId);
      assert.equal(effectiveDisplayLevel(slot()),21+extra);
      assert.deepEqual(activeSignature(slot()),activeSignature(original));
      assert.equal(slot().investedTickets,45);
      assert.equal(effectiveDisplayLevel(p.inventory.highestBuild),21+extra);
      continue;
    }
    assert.equal(slot().lastForge.resolvedOffer.previousInvestment,45);
    assert.equal(slot().lastForge.resolvedOffer.refundedTickets,0);
    assert.deepEqual(p.inventory.highestBuild,original);
    assert.equal(slot().classId,classId);
    assert.equal(slot().prestige,0);
    assert.equal(state(p).me.inventory.slots[0].displayLevel,2);
    assert.equal(slot().investedTickets,0);
    assert.equal(slot().awakeningPick,null);
    assert.deepEqual(slot().augmentPicks,{});
    assert.throws(()=>send('hidden',{offerId,accept:true}));
    for(let lv=3;lv<=6;lv++){
      assert.equal(enhance([0]).displayLevel,lv);
      if (lv===3||lv===6) send('chooseAugment',{pick:'b'});
    }
    assert.equal(slot().investedTickets,4);
    send('resetBall');
    assert.equal(p.inventory.tickets,70); // 72 - 4 + 2
    assert.throws(()=>send('resetBall'));
    assert.equal(p.inventory.tickets,70);
  }
});

test('An alternate-slot offer cannot replace a queued or playing entry and interrupts an unaccepted invitation',()=>{
  for(const phase of ['queued','playing','incoming','outgoing']) {
    const {p,q,slot,send,room,enhance,advance}=lesson();
    Object.assign(slot(),prestige('sig_brawler',2));
    Object.assign(createBall(p.inventory,1),prestige('mace',1));
    advance();
    if (phase==='queued'||phase==='playing') {
      send('queue');
      if (phase==='playing') send('queue',{},0,q);
    }else{
      const [from,to]=phase==='outgoing'?[p,q]:[q,p];
      send('challenge',{targetId:to.id},0,from);
      assert.equal(room.ranking.invites.pending,1);
    }
    enhance([0,.001,.65],false,1);
    const offerId=slot(1).hiddenOffer.offerId;
    const accept=()=>send('hidden',{offerId,accept:true},1);
    if (phase==='queued'||phase==='playing') {
      assert.throws(accept,/대결/);
      assert.equal(slot(1).classId,'mace');
      assert.equal(slot(1).hiddenOffer.offerId,offerId);
    }else{
      assert.equal(room.ranking.invites.pending,0);
      assert.equal(room.ranking.active.size,0);
      assert.equal(accept().ready,true);
    }
    assert.equal(effectiveDisplayLevel(slot()),22);
    assert.equal(slot().classId,'sig_brawler');
  }
});

test('Ranking seeding, challenge, frozen entrants, replay and tournament select the correct prestige',()=>{
  for (const mode of ['ranking','tournament']) {
    const {p,q,slot,room,send,advance,state,tick}=lesson(mode);
    Object.assign(slot(),prestige('sig_pure_basic',1));
    Object.assign(createBall(p.inventory,1),prestige('sig_balloon',2));
    advance();
    assert.equal(p.initialLevel,22);
    assert.equal(p.initialRating,1168);
    if (mode==='tournament') {
      assert.equal(p.build.prestige,2);
      assert.equal(p.tournamentSelection.slotId,1);
      assert.equal(p.tournamentSelection.preview.displayLevel,22);
      assert.equal(effectiveDisplayLevel(state(room.teacher).room.players.find(b=>b.id===p.id)),22);
      continue;
    }
    send('selectBattleSlot',{},1);
    const {inviteId}=send('challenge',{targetId:q.id},1);
    assert.equal(effectiveDisplayLevel(state(q).me.incomingChallenge.opponent),22);
    const {matchId}=send('challengeRespond',{inviteId,accept:true},0,q);
    for(let n=0;n<500 && room.ranking.active.size;n++) tick(100);
    const record=room.ranking.replay(p,matchId);
    assert.equal(record.summary.status,'complete');
    for (const builds of [record.summary.players,record.snapshot.frozenBuilds,unpackFrame(record.frames.at(-1)).balls]) {
      const mine=builds.find(b=>b.id===p.id);
      assert.equal(mine.classId,'sig_balloon');
      assert.equal(effectiveDisplayLevel(mine),22);
    }
  }
});

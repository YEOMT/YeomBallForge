import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {createArena,arenaSnapshot,stepArena} from '../packages/sim/arena.js';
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
    const r=enhance([extra?.06:.08],protect);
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

test('A paid Lv.21 or Lv.22 offers three jobs. Acceptance starts an empty ledger, expiry and refusal keep the upgraded build',()=>{
  for(const extra of [0,1])for(const decision of ['accepted','declined','expired']) {
    const {p,slot,send,enhance,tick,state}=lesson();
    Object.assign(slot(),prestige('sig_pure_basic',extra),{investedTickets:37,safeguardUsed:true});
    Object.assign(p.inventory,{changePasses:1,safeguardUsed:true,tickets:80,highestBuild:structuredClone(slot())});
    const original=structuredClone(slot());
    const r=enhance([0,.029999,9.5/10],true);
    assert.equal(r.displayLevel,21+extra);
    const {offerId,candidates:[classId]}=slot().hiddenOffer;
    assert.equal(slot().hiddenOffer.candidates.length,3);
    assert.equal(classId,'sig_golden');
    assert.equal(p.inventory.tickets,72);
    assert.equal(slot().investedTickets,45);
    const decide=()=>send('hidden',{offerId,accept:decision==='accepted',...(decision==='accepted'?{classId}:{})},0,p,'choice');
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
    const accept=()=>send('hidden',{offerId,accept:true,classId:slot(1).hiddenOffer.candidates[0]},1);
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
    assert.equal(p.initialRating,1105);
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

test('Lv.23 · 26 × 3 × both sides, physical bulk once and identical ability inputs',()=>{
  for(const id of Object.keys(SIGNATURE_CLASSES)){
    const forge=(n,pick)=>({...signaturePreset(id,19,'abc','b',n,pick),id:'one'});
    const opponent={...signaturePreset('sig_pure_basic',19),id:'two'};
    const base=createArena([forge(2),opponent],{seed:23}).balls[0];
    for(const [pick,hp,body,mass] of [['a',1.06,1,1.04],['b',1,1.06,1.04],['c',1.03,1.03,1.03]]){
      const ready=forge(3,pick);
      assert.ok(signatureReady(ready));
      for(const bad of [{finalBulkPick:'x'},{finalBulkPick:null},{prestige:1},{awakeningPick:null},{augmentPicks:{}}]){
        assert.throws(()=>createArena([{...ready,...bad},opponent]));
      }
      for(const side of [0,1]){
        const builds=[ready,opponent];if(side)builds.reverse();
        const a=createArena(builds,{seed:23}),b=a.balls[side];
        near(b.hp,base.maxHp*1.075/1.05*hp);
        near(b.atk,base.atk*1.045/1.03);
        near(b.cl.mass,base.cl.mass*mass);
        near(b.contactScale,body);
        near(b.cl.bodyPower,base.cl.bodyPower);
        near(b.sig.damageScale,base.sig.damageScale*1.045/1.03);
        assert.equal(b.sig.guard,0);
        assert.equal(b.r,base.r);
        assert.deepEqual(b.sig.public.picks,base.sig.public.picks);
        for(let t=0;t<90&&!a.done;t++)stepArena(a);
        const v=arenaSnapshot(a).balls[side];
        assert.equal(v.signature.finalBulkPick,pick);
        for(const val of [v.x,v.y,v.hp,v.maxHp,v.vx,v.vy])assert.ok(Number.isFinite(val));
        assert.ok(v.hp>=0&&v.hp<=v.maxHp+.05);
      }
    }
  }
});

test('Lv.23 · two slots, failed/paid retry, private offer, expired receipts, pending choice and immutable replay',()=>{
  for(const pick of ['a','b','c']){
    const {p,q,room,slot,tick,send,advance,state,enhance}=lesson();
    Object.assign(slot(),prestige('sig_brawler',2));
    Object.assign(createBall(p.inventory,1),prestige('sig_rail',2));
    const other=structuredClone(slot(1));
    p.inventory.tickets=32;
    const failed=enhance([.04],true);
    assert.equal(failed.displayLevel,22);
    const paid=enhance([.039999,0,0],true);
    assert.equal(paid.displayLevel,23);
    assert.equal(room.ranking.learning.reached[22],1);
    assert.equal(slot().pendingChoice,'hidden-offer');
    send('hidden',{offerId:slot().hiddenOffer.offerId,accept:false});
    assert.equal(state(p).me.inventory.slots[0].pendingChoice,'bulk');
    assert.equal(signatureReady(slot()),false);
    const ref=signatureRef(slot()),cmd={...ref,pick,resultId:paid.resultId};
    assert.throws(()=>send('chooseBulk',cmd,0,q));
    for(const stale of [{pick:'constructor'},{resultId:failed.resultId},{generation:99},{buildRevision:0},{finalBulkPick:'a'}]){
      assert.throws(()=>send('chooseBulk',{...cmd,...stale}));
    }
    assert.throws(()=>send('chooseAugment',{pick}));
    assert.throws(()=>send('enhance',{quote:signatureQuote(slot()),protect:false}));
    advance();
    assert.throws(()=>send('queue'));
    const ack=send('chooseBulk',cmd,0,p,'paid-bulk');
    assert.deepEqual(send('chooseBulk',cmd,0,p,'paid-bulk'),ack);
    assert.throws(()=>send('chooseBulk',{pick}));
    assert.equal(slot().finalBulkPick,pick);
    assert.equal(p.inventory.tickets,16);
    assert.deepEqual(slot(1),other);
    send('selectBattleSlot');
    send('queue');send('queue',{},0,q);
    const id=p.currentMatch;
    for(let i=0;i<500&&room.ranking.active.size;i++)tick(100);
    const r=room.ranking.replay(p,id);
    for(const list of [r.summary.players,r.snapshot.frozenBuilds,unpackFrame(r.frames.at(-1)).balls]){
      const b=list.find(v=>v.id===p.id);
      assert.equal(b.finalBulkPick,pick);assert.equal(effectiveDisplayLevel(b),23);
    }
    send('resetBall');
    assert.equal(slot().finalBulkPick,null);
    assert.equal(p.inventory.tickets,25);
  }
});

test('Lv.23 · a tournament cutoff cannot invent a final bulk pick',()=>{
  const {p,slot,advance,enhance,room,tick}=lesson('tournament');
  Object.assign(slot(),prestige('sig_rail',2));
  enhance([0,.8]);
  advance();
  if(room.choiceOnly)tick(61000);
  assert.notEqual(p.build.prestige,3);
  assert.equal(p.build.finalBulkPick??null,null);
  assert.equal(p.build.prestige,2);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {cupFields} from '../tools/cup-controls.mjs';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {signatureQuote,signatureResetQuote} from '../packages/content/signature-economy.js';
import {COMBAT} from '../packages/content/classes.js';

function session(mode='tournament',size=2) {
  const r=new Room('331010',0,SIGNATURE_RULESET),host=r.teacher;
  const players=Array.from({length:size},(_,i)=>r.add('시험'+i));
  const [p,q]=players;
  let time=0,id=0;
  const at=n=>{assert.ok(n>=time);r.tick(time=n);};
  const state=who=>r.state(who,time);
  const cmd=(who,type,fields={})=>r.dispatch(who,{type,commandId:'id'+(++id),runId:r.runId,...cupFields(r),...fields},time);
  const slot=(i=0,a=p)=>a.inventory.slots[i];
  const act=(type,fields={},i=0,a=p)=>cmd(a,type,{...signatureRef(slot(i,a)),resultId:slot(i,a).lastForge?.resultId,...fields});
  const set=(lv,i=0,a=p)=>{
    if(!slot(i,a))cmd(a,'createBall',{slotId:i,generation:a.inventory.generations[i]});
    Object.assign(slot(i,a),signaturePreset('blade',lv-1));
  };
  const attempt=(roll,protect=false,hidden=false,i=0)=>{
    const draws=[roll,hidden?0:.8,2.5/12];r.signatureDraw=()=>draws.shift();
    return act('enhance',{protect,quote:signatureQuote(slot(i),protect)},i);
  };
  cmd(host,'settings',{mode});cmd(host,'start');
  return {r,host,players,p,q,at,cmd,act,set,attempt,state,slot};
}

for(const manual of [false,true])test('T01 '+(manual?'manual':'clock')+' · cutoff uses actual levels, held choices and latest complete snapshots',()=>{
  for(const [lv,roll,guard,hidden,pick,expected,grace] of [
    [8,.99,true,false,false,8,false],[8,.99,false,false,false,7,false],
    [9,0,false,false,false,10,false],[9,0,false,true,false,10,true],
    [15,0,true,false,false,15,true],[15,0,true,false,true,16,true],
    [19,0,true,true,false,19,true],[19,0,true,true,true,2,true]
  ]){
    const {r,p,q,host,at,set,cmd,act,state,attempt,slot}=session();
    at(60000);set(lv);act('selectBattleSlot');
    const T=manual?100000:120000;
    at(T-100);const receipt=attempt(roll,guard,hidden);
    const before=state(p).me.entryPreview;
    assert.equal(before.displayLevel,pick?lv:expected);
    assert.deepEqual(before,state(host).room.players[0].entryPreview);
    assert.equal(state(q).room.players[0].entryPreview,undefined);
    if(hidden){
      const offer=slot().hiddenOffer;
      assert.ok(offer);
      for(const packet of [state(host),state(p),state(q),receipt])assert.ok(!JSON.stringify(packet).includes(offer.offerId));
    }
    at(T);if(manual)cmd(host,'advance',{confirm:true});
    if(grace){
      assert.equal(r.phase,'FORGE');assert.equal(state(p).room.choiceOnly,true);
      assert.equal(state(p).room.remainingMs,5000);
      assert.equal(state(host).room.pendingStudents,1);
      at(T+4999);assert.ok(!r.competition);
      if(pick){
        act('ackForge');
        if(hidden)act('hidden',{offerId:slot().hiddenOffer.offerId,accept:true,classId:slot().hiddenOffer.candidates[0]});
        else act(lv===15?'chooseAwakening':'chooseAugment',{pick:'b'});
      }else at(T+5000);
    }
    assert.equal(r.phase,'LOCKED');
    assert.equal(p.inventory.tickets,10-receipt.ticketCost);
    assert.equal(slot().level+1,hidden&&pick?2:receipt.displayLevel);
    if(hidden&&pick)assert.deepEqual(slot().augmentPicks,{});
    assert.equal(slot().lastForge.acknowledged,pick);
    const entry=r.competition.byId.get(p.id);
    assert.equal(entry.level+1,expected);
    assert.equal(entry.classId,hidden&&pick?'muhahan':'blade');
    assert.equal(entry.ballName,state(p).me.entryPreview.ballName);
    assert.ok(!slot().hiddenOffer);
    assert.ok(!('lastForge' in p.build));
    if(!pick)assert.throws(()=>act('ackForge'));
    const keep=structuredClone(entry.augmentPicks);slot().augmentPicks[3]='c';
    assert.deepEqual(entry.augmentPicks,keep);
  }
});

test('T02 · exact T boundaries and pause protect one grace period for both slots',()=>{
  const {r,p,host,at,set,cmd,act,state,attempt,slot}=session();
  at(60000);set(15);set(19,1);act('selectBattleSlot',{},1);
  at(119999);attempt(0);attempt(0,false,true,1);
  const revision=r.phaseRevision;
  at(120000);const balance=p.inventory.tickets;
  assert.deepEqual(state(p).me.choiceSlots,[1,0]);
  assert.throws(()=>cmd(host,'advance',{confirm:true,phaseRevision:revision}));
  assert.throws(()=>cmd(host,'advance',{confirm:true}));
  assert.throws(()=>cmd(host,'endSession',{confirm:true}));
  for(const type of ['createBall','resetBall','deleteBall','changeClass','selectBattleSlot','storageLock','enhance','selectSlot'])assert.throws(()=>act(type));
  assert.equal(p.inventory.tickets,balance);
  assert.equal(r.add('대기').waiting,true);
  at(121000);act('ackForge',{},1);const offer=slot(1).hiddenOffer;
  assert.equal(offer.expiresAt,125000);
  cmd(host,'pause');at(140000);
  assert.equal(state(p).room.remainingMs,4000);
  assert.throws(()=>act('hidden',{accept:true,classId:offer.candidates[0],offerId:offer.offerId},1));
  cmd(host,'resumeGame');p.epoch++;
  assert.equal(state(p).me.inventory.slots[1].hiddenOffer.offerId,offer.offerId);
  act('hidden',{accept:true,classId:offer.candidates[0],offerId:offer.offerId},1);
  assert.equal(slot(1).classId,'muhahan');
  at(143999);assert.equal(r.phase,'FORGE');
  at(144000);assert.throws(()=>act('chooseAugment',{pick:'a'},1));
  assert.equal(r.phase,'LOCKED');assert.equal(p.build.level,1);assert.equal(p.build.classId,'muhahan');
  assert.deepEqual(p.build.augmentPicks,{});assert.equal(p.build.awakeningPick,null);
  assert.equal(slot(1).classId,'muhahan');assert.ok(p.discoveredHidden.includes('muhahan'));
  const bracket=r.competition;at(149000);
  assert.equal(r.phase,'BATTLE');assert.equal(r.competition,bracket);
});

test('T02 · delayed tick consumes the original deadline and cannot reopen a decision',()=>{
  const {r,p,at,set,attempt}=session();
  at(119999);set(15);attempt(0);
  at(126000);assert.equal(r.phase,'LOCKED');assert.equal(r.deadline,129000);assert.equal(p.build.level,14);
  at(130000);assert.equal(r.phase,'BATTLE');
});

test('T03 · explicit generations win until reset or deletion and replacement',()=>{
  for(const op of ['auto','direct','reset','delete','tie','base','pendingClass','version','empty']){
    const {r,p,host,at,set,act,attempt,state,slot}=session();
    at(60000);set(op==='tie'?9:['base','pendingClass'].includes(op)?1:7);set(9,1);
    if(!['auto','tie'].includes(op))act('selectBattleSlot');
    if(op==='reset')act('resetBall',{confirm:true,quote:signatureResetQuote(slot())});
    if(op==='delete'){act('deleteBall');set(2);}
    if(op==='pendingClass')attempt(0);
    if(op==='version')slot().economyVersion='signature-economy-v3.3.0';
    if(op==='empty'){act('deleteBall');act('deleteBall',{},1);}
    const expected=op==='empty'?null:['direct','tie','base'].includes(op)?0:1;
    const preview=state(p).me.entryPreview;
    assert.equal(preview.slotId,expected,op);assert.deepEqual(preview,state(host).room.players[0].entryPreview);
    at(120000);if(r.phase==='FORGE')at(125000);
    assert.equal(p.tournamentSelection.slotId,expected,op);
    assert.equal(r.competition.byId.get(p.id).level+1,preview.displayLevel,op);
    if(op==='empty')assert.equal(slot(),null);
  }
});

test('T04 · cheer visibility, cooldown, broadcast status and replayed command',()=>{
  const {r,p,host,at,cmd,state,players}=session('tournament',5);
  at(125000);at(125001);
  const sender=players.find(s=>!r.competition.active.some(a=>a.balls.some(b=>b.id===s.id)));
  assert.ok(sender);
  const order={emoji:'🔥',commandId:'cheer1'};
  const seed=r.competition.tick;
  cmd(sender,'cheer',order);cmd(sender,'cheer',order);
  assert.equal(r.competition.tick,seed);
  for(const who of [host,...players])assert.deepEqual(state(who).room.cheers,r.cheers);
  assert.equal(r.cheers.length,1);
  assert.equal(state(sender).room.battle.arenas.length,0);
  cmd(host,'watchMode',{enabled:true});
  assert.equal(state(sender).room.battle.arenas.length,1);
  assert.equal(state(sender).room.battle.arenas[0].id,r.focus(host));
  assert.equal(state(sender).room.battle.broadcast.players.length,2);
  assert.throws(()=>cmd(sender,'cheer',{emoji:'?'}));
  at(127400);assert.throws(()=>cmd(sender,'cheer',{emoji:'🔥'}));
  at(127401);cmd(sender,'cheer',{emoji:'🔥'});
  cmd(host,'pause');assert.throws(()=>cmd(p,'cheer',{emoji:'🔥'}));
  assert.throws(()=>cmd(host,'watch',{matchId:null}));
  at(128501);assert.equal(state(host).room.cheers.length,1);
  at(130901);assert.equal(state(host).room.cheers.length,0);
});

for(const size of [25,30])test('T04 · '+size+' entrants play every wave through class awards',()=>{
  const {r,players,host,at,state,cmd,set}=session('tournament',size);
  at(60000);
  players.forEach(p=>set(9,0,p));
  at(120000);
  const c=r.competition;
  assert.equal(c.bracket.filter(m=>m.bye).length,32-size);
  let clock=125000,cheered=false,finalSeen=false,peak=0;
  at(clock);
  const waiting=players.find(p=>!c.active.some(a=>a.balls.some(b=>b.id===p.id)));
  assert.ok(waiting);
  assert.equal(state(waiting).room.battle.arenas.length,0);
  cmd(host,'watchMode',{enabled:true});
  assert.equal(state(waiting).room.battle.arenas.length,1);
  for(let i=0;i<2400&&!c.done;i++){
    peak=Math.max(peak,c.active.length);
    if(c.roundSize===2)finalSeen=true;
    if(!cheered&&c.round>=2&&r.cup.stage==='round-live'){
      const out=players.find(p=>c.totals.get(p.id).eliminatedBy);
      assert.ok(out);
      assert.equal(state(out).room.battle.arenas.length,0);
      cmd(host,'watch',{matchId:c.active[0].id});
      assert.equal(state(out).room.battle.arenas.length,1);
      const command={emoji:'🔥',commandId:'eliminated'};
      cmd(out,'cheer',command);cmd(out,'cheer',command);
      const cheers=state(host).room.cheers;
      assert.equal(cheers.length,1);
      for(const p of players)assert.deepEqual(state(p).room.cheers,cheers);
      cheered=true;
    }
    at(clock+=250);
    if(r.cup.stage==='round-results')cmd(host,'advance',{confirm:true});
  }
  assert.equal(peak,COMBAT.concurrentDuels);
  assert.ok(cheered&&finalSeen&&c.done);
  assert.equal(r.completedDuels.size,size-1);
  assert.equal(r.phase,'BATTLE');
  at(clock+4499);assert.equal(r.phase,'BATTLE');
  at(clock+4500);assert.equal(r.phase,'BATTLE');
  assert.equal(state(host).room.battle.cupPresentation.stage,'round-results');
  at(clock+8499);assert.equal(r.phase,'BATTLE');
  at(clock+8500);assert.equal(r.phase,'BATTLE');
  cmd(host,'advance',{confirm:true});assert.equal(r.phase,'RESULTS');
  const results=state(host).room.results.tournament;
  assert.equal(results.length,size);
  assert.equal(results.filter(p=>p.rank===1).length,1);
  assert.equal(results[0].id,c.bracket.at(-1).winnerId);
  for(const p of players){
    assert.deepEqual(state(p).room.results.tournament,results);
    assert.ok(!p.inventory.slots[0].locked);
  }
  cmd(host,'rematch');
  assert.equal(r.phase,'LOBBY');
  assert.equal(r.choiceOnly,false);
  assert.ok(players.every(p=>!p.completeEntries&&!p.tournamentSelection));
});

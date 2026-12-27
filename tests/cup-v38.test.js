import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {cupFields} from '../tools/cup-controls.mjs';
import {SIGNATURE_RULESET,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';


function setup(size,seeded){
  const room=new Room('383838',0,SIGNATURE_RULESET),host=room.teacher;
  const pupils=Array.from({length:size},(_,i)=>room.add('참가자'+(i+1)));
  let time=0,id=0;
  const command=(type,fields={},p=host)=>room.dispatch(p,{runId:room.runId,connectionEpoch:p.epoch,
    commandId:'cup'+(++id),phaseRevision:room.phaseRevision,...cupFields(room),type,...fields},time);
  const advance=ms=>room.tick(time+=ms);
  const snapshot=(p=host)=>room.state(p,time).room.battle;
  command('settings',{mode:seeded?'ranking':'tournament',finalTournament:seeded});
  command('start');command('advance',{confirm:true});
  const ids=Object.keys(SIGNATURE_CLASSES);
  pupils.forEach((p,i)=>Object.assign(p.inventory.slots[0],signaturePreset(ids[i%ids.length],19)));
  command('advance',{confirm:true});
  if(seeded){command('endSession',{confirm:true});advance(1);}
  return {host,pupils,command,advance,snapshot,room,c:room.competition,cup:room.cup};
}

for(const size of [1,2,3,4,6,15,20,25,30])test('B9–15 · full authoritative tree, all waves, presentations and awards with '+size+' students',()=>{
  const seeded=size===15||size===25;
  const {room,pupils,c,cup,command,snapshot,advance}=setup(size,seeded);
  const slots=2**Math.ceil(Math.log2(size));
  assert.equal(c.bracket.length,slots-1);assert.equal(c.bracket.filter(m=>m.bye).length,slots-size);
  assert.equal(!!c.seedOrder,seeded);
  assert.ok([...c.totals.values()].every(t=>t.wins===0&&t.damage===0));
  const visit=[];
  let peak=0,checkedWave=false;
  const pause=()=>{
    const previous=cup.snapshot(),tick=c.tick;
    command('pause');advance(30000);command('resumeGame');
    assert.deepEqual(cup.snapshot(),previous);assert.equal(c.tick,tick);
  };
  if(size===1){
    assert.equal(cup.stage,'round-intro');advance(4000);assert.equal(room.phase,'RESULTS');
    assert.equal(c.results.tournament[0].wins,0);return;
  }
  for(let stage=slots;stage>=2;stage/=2){
    visit.push(c.roundSize);
    assert.equal(c.roundSize,stage);assert.equal(cup.stage,'round-intro');
    const rows=c.bracket.filter(m=>m.round===c.round);
    assert.equal(rows.length,stage/2);
    assert.ok(c.active.every(a=>a.tick===0));assert.equal(snapshot().arenas.length,0);
    assert.equal(cup.mode,'bracket');assert.equal(cup.snapshot().selectedMatchId,null);
    const intro=cup.snapshot().stageId;
    if(stage===2)assert.deepEqual(cup.snapshot().finalists.map(p=>p.id),rows[0].ids);
    else assert.equal(cup.snapshot().finalists,undefined);
    pause();advance(3999);
    assert.ok(c.active.every(a=>a.tick===0));assert.equal(cup.stage,'round-intro');
    advance(1);assert.equal(cup.stage,'round-live');assert.equal(cup.stageId,intro+1);
    if(stage===2){
      assert.equal(snapshot().countdownRemainingMs,3000);
      pause();advance(2999);
      for(const p of [room.teacher,...pupils])assert.equal(snapshot(p).countdownRemainingMs,1);
      advance(1);assert.equal(snapshot().countdownRemainingMs,0);
      assert.equal(c.active[0].tick,0);
    }
    assert.throws(()=>command('watch',{stageId:intro,matchId:c.active[0].id}),/라운드/);
    const waves=new Set();
    for(let step=0;step<1100&&cup.stage==='round-live';step++){
      peak=Math.max(peak,c.active.length);waves.add(c.active[0].id);
      for(const a of c.active){
        for(const b of a.balls)if(!a.done||cup.holding(a.id))
          assert.equal(room.focus(room.students.get(b.id)),a.id);
      }
      if(stage===32&&c.active.every(a=>a.done)&&rows.some(m=>!m.done)){
        assert.equal(cup.stage,'round-live');checkedWave=true;
      }
      advance(250);
    }
    assert.equal(waves.size,Math.ceil(rows.filter(m=>!m.bye).length/4));
    assert.equal(cup.stage,'last-ko-hold');
    assert.ok(rows.every(m=>m.done&&m.ids.includes(m.winnerId)));
    assert.equal(room.phase,'BATTLE');
    const last=c.active.find(a=>cup.ended.get(a.id)===cup.clock);
    assert.ok(last);
    const finalist=room.students.get(last.balls[0].id);
    assert.equal(snapshot(finalist).arenas[0].id,last.id);
    pause();advance(4499);
    assert.equal(snapshot(finalist).arenas[0].outcome.winnerId,last.outcome.winnerId);
    assert.throws(()=>command('advance',{confirm:true}));
    advance(1);assert.equal(cup.stage,'round-results');
    assert.equal(snapshot().arenas.length,0);
    pause();advance(3999);assert.equal(cup.stage,'round-results');
    assert.equal(room.phase,'BATTLE');advance(1);
    // The announcement clock is cosmetic; even a disconnected host owns the next step.
    advance(60000);
    assert.equal(cup.stage,'round-results');
    command('advance',{confirm:true});
  }
  if(slots===32)assert.equal(checkedWave,size-16>4);
  assert.equal(peak,Math.min(4,Math.max(size-slots/2,Math.floor(slots/4))));
  if(size===30)assert.deepEqual(visit,[32,16,8,4,2]);
  if(size===15)assert.deepEqual(visit,[16,8,4,2]);
  assert.equal(room.phase,'RESULTS');assert.equal(cup.stage,'finished');
  assert.equal(room.duelReports.size,size-1);
  for(const m of c.bracket){
    if(m.bye){assert.ok(!room.duelReports.has(m.id));continue;}
    if(m.round>1)assert.deepEqual(m.ids,c.bracket.filter(prev=>prev.round===m.round-1&&Math.floor(prev.pair/2)===m.pair).map(prev=>prev.winnerId));
    assert.equal(room.duelReports.get(m.id).winnerId,m.winnerId);
  }
  assert.equal(c.results.tournament[0].id,c.bracket.at(-1).winnerId);
  for(const p of pupils){
    const wins=c.bracket.filter(m=>!m.bye&&m.winnerId===p.id).length;
    assert.equal(c.totals.get(p.id).wins,wins);
  }
  command('rematch');assert.equal(room.cup,null);assert.equal(room.teacher.focus,null);
});

test('v3.9.4 · independent timelines start from zero, ignore duplicates and retain a single settlement',()=>{
  const {room,host,c,cup,command,advance,snapshot}=setup(8,false);
  advance(4000);
  const [a,b]=c.active;
  const player=room.students.get(a.balls[0].id);
  assert.throws(()=>command('watch',{matchId:a.id,channelRevision:null}));
  assert.throws(()=>command('watch',{matchId:c.bracket.at(-1).id}));
  assert.throws(()=>command('advance',{confirm:true}));
  for(let i=0;i<8;i++)advance(250);
  const own=snapshot(player);
  assert.equal(own.cupPresentation.view,'own');
  const watch={matchId:a.id,restart:true,commandId:'select-1'};
  const ack=command('watch',watch);
  const start=snapshot();
  assert.equal(start.arenas[0].tick,0);
  assert.equal(start.countdownRemainingMs,3000);
  assert.equal(start.cupPresentation.view,'host');
  assert.notEqual(start.cupPresentation.playbackId,own.cupPresentation.playbackId);
  advance(250);
  assert.deepEqual(command('watch',watch),ack);
  assert.equal(snapshot().countdownRemainingMs,2750);
  assert.ok(snapshot(player).arenas[0].tick>own.arenas[0].tick);
  command('watch',{matchId:b.id});
  assert.equal(snapshot().arenas[0].tick,0);
  assert.throws(()=>command('watch',{matchId:a.id,channelRevision:ack.channelRevision}));
  command('watch',{matchId:a.id});
  assert.equal(snapshot().arenas[0].tick,0);
  for(let i=0;i<14;i++)advance(250);
  const prior=snapshot();
  assert.equal(prior.arenas[0].tick,30);
  command('pause');advance(60000);command('resumeGame');
  assert.equal(snapshot().arenas[0].tick,30);
  assert.equal(snapshot().cupPresentation.playbackId,prior.cupPresentation.playbackId);
  host.epoch++;
  assert.throws(()=>command('watch',{matchId:b.id,connectionEpoch:host.epoch-1}));
  command('watch',{matchId:a.id,restart:true});
  assert.equal(snapshot().arenas[0].tick,0);
  assert.notEqual(snapshot().cupPresentation.playbackId,prior.cupPresentation.playbackId);
  for(let i=0;i<200&&cup.stage==='round-live';i++)advance(250);
  assert.equal(cup.stage,'last-ko-hold');
  advance(4500);
  const settled=JSON.stringify([...room.duelReports]),tick=c.tick;
  command('watch',{matchId:b.id,restart:true});
  assert.equal(snapshot().arenas[0].tick,0);
  assert.equal(snapshot(player).cupPresentation.playbackId,snapshot().cupPresentation.playbackId);
  assert.equal(snapshot(player).cupPresentation.view,'host');
  const rec=cup.recordings.get(b.id);
  assert.throws(()=>{rec.read(0).balls[0].hp=0;},TypeError);
  assert.ok(Object.isFrozen(rec.builds[0]));
  assert.ok(rec.frames.every(Object.isFrozen));
  advance(3000+Math.ceil(b.tick*1000/60));
  assert.equal(snapshot().arenas[0].outcome.winnerId,b.outcome.winnerId);
  assert.equal(c.tick,tick);
  assert.equal(JSON.stringify([...room.duelReports]),settled);
  assert.equal(room.completedDuels.size,4);
  const fields=cupFields(room);
  command('advance',{confirm:true,commandId:'advance-once'});
  command('advance',{confirm:true,commandId:'advance-once'});
  assert.equal(c.round,2);
  assert.equal(cup.recordings.size,0);
  assert.throws(()=>command('advance',{confirm:true,...fields}));
  advance(4000);
  assert.throws(()=>command('watch',{matchId:b.id}));
});

test('B12/13 · broadcast #2 survives other KOs, pause and stale controls, then returns to bracket',()=>{
  const {room,cup,command,c,advance,snapshot,pupils}=setup(15,true);

  assert.throws(()=>command('watch',{matchId:c.active[1].id}));
  advance(1999);assert.throws(()=>command('advance',{confirm:true}),/2초/);
  advance(1);command('advance',{confirm:true,stageId:cup.stageId});
  const [first,second]=c.active,student=pupils.find(p=>first.balls.some(b=>b.id===p.id));
  const spectator=pupils.find(p=>!c.active.some(a=>a.balls.some(b=>b.id===p.id)));
  assert.equal(snapshot(spectator).arenas.length,0);
  command('watchMode',{enabled:true});assert.equal(room.focus(room.teacher),first.id);
  command('watch',{matchId:second.id});
  assert.equal(room.focus(student),first.id);assert.equal(room.focus(spectator),second.id);
  assert.equal(snapshot().cupPresentation.watchMode,'manual');
  command('pause');advance(20000);
  assert.throws(()=>command('watchMode',{enabled:true}));command('resumeGame');
  assert.throws(()=>command('watch',{matchId:first.id},spectator));
  for(let i=0;i<200&&!second.done;i++){
    room.cacheBroadcast();assert.equal(snapshot().arenas[0].id,second.id);advance(250);
  }
  assert.ok(second.done);
  const channel=cup.channelRevision;
  command('watch',{matchId:second.id});
  assert.equal(cup.channelRevision,channel,'same match is not an implicit restart');
  for(let i=0;i<200&&!snapshot().arenas[0]?.done;i++)advance(50);
  assert.equal(snapshot().arenas[0].outcome.winnerId,second.outcome.winnerId);
  advance(4400);assert.equal(snapshot().arenas[0].id,second.id);
  advance(100);assert.equal(snapshot().cupPresentation.selectedMatchId,null);
  assert.equal(snapshot().bracket.find(m=>m.id===second.id).viewState,'watched');
  assert.equal(snapshot().cupPresentation.watchMode,'bracket');
  assert.equal(snapshot().arenas.length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {duoBracket,advanceBracket,championshipPlan,cupPodium} from '../packages/content/championship316.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/index.js';
import {championship} from '../apps/server/championship.js';

const rows=count=>Array.from({length:count},(_,i)=>({id:'t'+i,rank:i+1,leagueRank:i+1,displayLevel:1}));
for(const count of [2,3,5,8,12,13,14,16])test('DUO seeded bracket, byes & round ties / '+count,()=>{
  const units=rows(count);
  const games=duoBracket(units),size=games.length+1;
  const byes=games.filter(m=>m.bye);
  assert.equal(byes.length,size-count);
  assert.equal(games.length-byes.length,count-1);
  assert.deepEqual(byes.map(m=>m.winnerId).sort(),units.slice(0,size-count).map(u=>u.id).sort());
  const order=games.filter(m=>m.roundSize===size).flatMap(m=>[m.blackId,m.whiteId]);
  assert.equal(order.indexOf('t1'),size/2);
  if(count>=4)assert.equal(new Set(units.slice(0,4).map(u=>Math.floor(order.indexOf(u.id)/(size/4)))).size,4);
  for(const m of games){
    if(m.bye)continue;
    assert.ok(m.blackId&&m.whiteId&&m.blackId!==m.whiteId);
    m.winnerId=m.blackId;
    advanceBracket(games,m);advanceBracket(games,m);
  }
  const podium=cupPodium(units,games);
  assert.equal(podium[0].id,'t0');
  assert.equal(podium[1].rank,2);
  assert.equal(podium.reduce((n,u)=>n+u.wins,0),count-1);
});

for(const [n,doubles,singles,total] of [[6,0,1,3],[8,1,0,3],[10,1,0,4],[12,1,1,5],[20,3,1,7],[21,3,1,7]]){
  test('individual black and white · regular pairings and officers / '+n,()=>{
    const ranked=rows(n);
    ranked[3].displayLevel=23;
    const {teams,matches}=championshipPlan(ranked);
    assert.equal(matches.length,total);
    assert.equal(matches.at(-1).blackId,'t3');
    const regular=matches.filter(m=>m.kind==='regular');
    assert.equal(regular.filter(m=>m.blackIds.length===2&&m.defaultPoints===2).length,doubles);
    assert.equal(regular.filter(m=>m.blackIds.length===1&&m.defaultPoints===1).length,singles);
    assert.equal(teams.flatMap(t=>t.members).filter(m=>m.reserve).length,n%2);
    const players=matches.flatMap(m=>m.blackIds.concat(m.whiteIds));
    assert.equal(players.length,n-n%2);
    assert.equal(new Set(players).size,players.length);
  });
}
test('Duo combined awards break ties by league placement and exclude idle teams',()=>{
  const r=rows(3).map((p,i)=>({...p,seats:[{id:i},{id:i+5}],officialLeagueMatches:i===2?0:1}));
  const awards=championship(r,r.map(p=>({...p,rank:4-p.rank})).reverse());
  assert.equal(awards.league.length,2);
  assert.equal(awards.combined[0].id,'t0');
  assert.deepEqual(awards.tournament[0].seats,r[2].seats);
});

function start(n,finalMode='individual_tournament',paired=true){
  let now=0,k=0;
  const r=new Room('316000',now,'signature-v3'),t=r.teacher;
  const ps=Array.from({length:n},(_,i)=>r.add('학생'+i));
  const cmd=(type,fields={},p=t)=>r.dispatch(p,{type,runId:r.runId,commandId:String(++k),
    formationRevision:r.duo.formationRevision,phaseRevision:r.phaseRevision,matchId:r.teamFinal?.currentMatchId,
    stageRevision:r.teamFinal?.stageRevision,...fields},now);
  const tick=ms=>r.tick(now+=ms);
  cmd('settings',{partyMode:paired?'duo':'solo',finalMode});
  if(paired){
    cmd('formation.start');cmd('formation.close');cmd('formation.confirm');
  }else cmd('start');
  tick(120000);assert.equal(r.phase,'ACTIVE');
  const consent=()=>{
    for(const p of ps){
      const inv=r.duo.view(p,now)?.invite;
      if(inv&&!inv.seats.find(x=>x.id===p.id)?.accepted)cmd('duo.consent',{inviteId:inv.id},p);
    }
  };
  const final=()=>{cmd('endSession',{confirm:true});tick(5000);return r.teamFinal;};
  return {r,ps,cmd,tick,consent,final};
}
function play(f){
  const {r,tick,cmd,consent}=f,tf=r.teamFinal,m=tf.current;
  cmd('teamStartMatch');
  const four=tf.lineup(m).length===4;
  assert.equal(tf.view(true).consent,null);
  assert.equal(r.duo.invites.finals.size,0);
  assert.throws(()=>cmd('teamStartMatch'));
  assert.throws(()=>cmd('teamForfeit',{confirm:true,side:'black'}));
  if(tf.tournament?m.roundSize===2:m.kind==='captain'){
    assert.equal(tf.stage,'intro');assert.equal(tf.arena,null);
    assert.equal(tf.view(false).matches.find(x=>x.matchId===m.matchId).sides.flat().length,four?4:2);
    tick(4000);
  }
  assert.equal(tf.stage,'countdown',tf.lastFailure);tick(3000);
  const epoch=tf.stageRevision;
  cmd('teamSkipResult');
  assert.throws(()=>cmd('teamSkipResult',{stageRevision:epoch}));
  for(let i=0;i<41&&tf.stage==='live';i++)tick(1000);
  assert.equal(tf.stage,'holding',tf.lastFailure);
  const totals=structuredClone(tf.score);
  assert.equal(tf.current.resultCommitted,true);
  assert.equal(tf.current.damageChart.length,four?4:2);
  tick(5000);assert.equal(tf.stage,'result');
  const rec=tf.replay(m.matchId);
  const last=unpackFrame(rec.frames.at(-1));
  assert.equal(last.tick,tf.arena.tick);
  assert.equal(rec.summary.finalHash,m.finalHash);
  if(four){
    assert.equal(last.outcome.winnerTeamId,m.winnerTeam==='black'?'A':'B');
    assert.equal(last.outcome.decisionTick,last.tick);
    assert.deepEqual(last.outcome.goals,rec.summary.goals);
    assert.equal(rec.snapshot.duoVersion,1);
    assert.equal(rec.snapshot.duoParty,tf.paired);
  }
  const stamp=tf.stageRevision;
  cmd('teamNext');
  assert.throws(()=>cmd('teamNext',{stageRevision:stamp}));
  assert.deepEqual(totals,tf.score);
}

test('league match freezes four builds, distributes one team settlement, and replays identically',()=>{
  const {r,ps,cmd,tick,consent}=start(4,'league_only');
  const [a,b]=[...r.duo.duos.values()];
  const challenger=r.students.get(a.ids[0]);
  const classes=['sig_slot','sig_daldong','sig_golden','sig_twin_shadow'];
  ps.forEach((p,i)=>Object.assign(p.inventory.slots[0],signaturePreset(classes[i],19,'abc','b',3,'a')));
  assert.throws(()=>cmd('queue',{},challenger));
  cmd('duo.challenge',{duoId:b.id},challenger);
  consent();
  const m=[...r.ranking.active.values()][0];
  assert.ok(m);assert.equal(m.builds.length,4);
  for(const p of ps)assert.equal(p.inventory.slots[0].locked,true);
  tick(3000);
  const detached=ps[0];detached.socket=null;r.duo.disconnect(detached);
  for(let i=0;i<165&&r.ranking.active.size;i++){
    tick(250);
    if(i===5){
      detached.socket={readyState:1};
      assert.equal(r.frame(detached).arenas[0].tick,m.arena.tick);
    }
  }
  assert.equal(r.ranking.active.size,0);
  assert.equal(m.status,'complete',r.ranking.metrics.lastInvalid?.tick);
  const report=r.ranking.replay(ps[3],m.id);
  const {frozenBuilds,seed}=report.snapshot;
  const again=createArena(frozenBuilds,{id:m.id,mode:'duo',seed,limitTicks:2400,outcomePolicy:'ranking'});
  const events=[];
  while(!again.done){stepArena(again);events.push(...again.tickEvents);}
  assert.deepEqual(JSON.parse(JSON.stringify(again.outcome)),report.summary.outcome);
  assert.deepEqual(JSON.parse(JSON.stringify(events)),report.events);
  assert.equal(unpackFrame(report.frames.at(-1)).tick,arenaSnapshot(again).tick);
  r.ranking.settle(m);
  assert.equal(a.activityPoints+b.activityPoints,6);
  assert.equal(a.officialMatches+b.officialMatches,2);
  assert.equal(r.ranking.state(ps[0]).me.recentMatches[0].damageChart.length,4);
  assert.equal(a.wins+b.wins,1);
  assert.equal(ps.filter(p=>r.ranking.state(p).me.recentMatches[0].result==='win').length,2);
  assert.ok(ps.every(p=>!p.inventory.slots[0].locked&&p.recentMatches.length===1));
  assert.ok(r.ranking.recordBytes<2097152);
});
for(const n of [4,5,6,8,9,10])test('duo cup: teacher starts every round without votes / '+n,()=>{
  const f=start(n),{cmd,r}=f,tf=f.final();
  cmd('teamReveal');cmd('teamReveal');
  const games=Math.ceil(n/2)-1;
  assert.throws(()=>cmd('teamStartMatch',{},f.ps[0]));
  assert.throws(()=>cmd('teamStartMatch',{matchId:'wrong'}));
  assert.throws(()=>cmd('teamForfeit',{side:'black'}));
  const human=tf.lineup(tf.current).find(b=>!b.ai);
  const p=r.students.get(human.id);
  p.waiting=true;
  assert.throws(()=>cmd('teamStartMatch'),/출전자/);
  p.waiting=false;p.socket=null;
  assert.deepEqual(tf.view(true).offline,[p.name]);
  assert.deepEqual(tf.view(false).offline,[]);
  for(let i=0;i<games;i++)play(f);
  assert.equal(r.phase,'RESULTS');
  assert.equal(r.awards.tournament[0].seats.length,2);
  assert.ok(r.state(p,0).room.results.battleAwards.some(x=>x.key==="dealt"));
  assert.equal(r.awards.league.length,0);
  assert.equal(r.awards.combined.length,0);
  assert.equal(r.ranking.records.size,0);
  assert.equal(tf.records.size,Math.min(2,games));
});
test('invalid duo roster cannot start, retry reuses the frozen seed without a second vote',()=>{
  const f=start(4),tf=f.final();
  f.cmd('teamReveal');f.cmd('teamReveal');
  const m=tf.current,side=f.r.duo.duos.get(m.blackId),original=side.ids[1];
  side.ids[1]=side.ids[0];
  assert.throws(()=>f.cmd('teamStartMatch'),/출전자/);
  side.ids[1]=original;
  const capture=f.r.ranking.recordFrame;
  f.r.ranking.recordFrame=()=>{throw Error('retry fixture');};
  f.cmd('teamStartMatch');
  f.tick(4000);
  assert.equal(tf.stage,'void');assert.equal(m.resultCommitted,false);
  f.r.ranking.recordFrame=capture;
  const seed=m.seed;
  play(f);
  assert.equal(m.seed,seed);assert.equal(m.attempts,2);
  assert.equal(tf.records.size,1);
});
test('black and white preserves captain duels in solo rooms after a mixed regular doubles game',()=>{
  const f=start(8,'black_white',false),{cmd,r}=f,tf=f.final();
  cmd('teamReveal');cmd('teamReveal');
  play(f);
  assert.equal(tf.score.black+tf.score.white,2);
  cmd('teamSetPoints',{points:4});play(f);play(f);
  assert.equal(tf.score.black+tf.score.white,9);
  assert.equal(r.phase,'RESULTS');
});
for(const count of [26,27])test('duo BW '+count+' preserves pairs, direct host start, reserves, points and captain tie',()=>{
  const f=start(count,'black_white'),{cmd,tick,r}=f,tf=f.final();
  assert.equal(tf.matches.length,count===26?6:7);
  assert.equal(tf.teams.flatMap(t=>t.members).filter(x=>x.reserve).length,count===26?1:0);
  cmd('teamReveal');cmd('teamReveal');
  while(r.phase!=='RESULTS'){
    const m=tf.current;
    assert.deepEqual(tf.lineup(m).map(b=>b.id),[m.blackId,m.whiteId].flatMap(id=>r.duo.duos.get(id).ids));
    play(f);
  }
  assert.ok(tf.matches.every(x=>x.resultCommitted&&!x.forfeit));
  assert.equal(tf.records.size,2);
});
test('odd number of duos can switch to the full bracket before reveal',()=>{
  const f=start(26,'black_white'),tf=f.final();
  f.cmd('teamChooseCup',{confirm:true});
  assert.equal(tf.tournament,true);
  assert.equal(tf.matches.filter(m=>m.bye).length,3);
  assert.equal(tf.matches.filter(m=>!m.bye).length,12);
  assert.throws(()=>f.cmd('teamChooseCup',{confirm:true}));
  f.cmd('teamReveal');f.cmd('teamReveal');play(f);
});

test('frozen duo seeds retain league order and show actual fallback balls for students and AI',()=>{
  const f=start(5);
  const before=f.r.duo.standings().map(row=>[row.id,row.leagueScore]);
  f.final();
  const snapshot=f.r.ranking.finalStandings;
  assert.deepEqual(snapshot.map(row=>[row.id,row.leagueScore]),before);
  assert.ok(snapshot.flatMap(row=>row.seats).some(s=>s.ai));
  for(const row of snapshot){
    assert.deepEqual(row.seats.map(s=>s.classId),f.r.duo.finalBuilds(row.id).map(b=>b.classId));
    assert.ok(row.seats.every(s=>s.ready&&s.displayLevel>0));
  }
});
test('new-class switch gates duo enrolment, preserves solo and does not interrupt accepted classes',()=>{
  const room=new Room('316002',0,'signature-v3');
  room.duoEnabled=false;
  const set=(partyMode,id)=>room.dispatch(room.teacher,{type:'settings',partyMode,runId:room.runId,
    phaseRevision:room.phaseRevision,commandId:id},0);
  assert.throws(()=>set('duo','off'),/듀오/);
  set('solo','solo');
  assert.equal(room.settings.partyMode,'solo');
  const f=start(4);
  f.r.duoEnabled=false;
  assert.ok(f.final().tournament);
});

test('first frame failure frees all four seats without settling or retrying on the next room tick',()=>{
  const {r,ps,cmd,tick,consent}=start(4,'league_only');
  const [a,b]=[...r.duo.duos.values()];
  for(const p of ps)Object.assign(p.inventory.slots[0],signaturePreset('sig_golden',19,'abc','b',3,'a'));
  let attempts=0;
  r.ranking.recordFrame=()=>{attempts++;throw Error('simulated codec failure');};
  cmd('duo.challenge',{duoId:b.id},r.students.get(a.ids[0]));
  consent();
  tick(1000);
  assert.equal(attempts,1);
  assert.equal(r.ranking.metrics.duoPreparationFailures,1);
  assert.equal(r.ranking.active.size,0);
  assert.equal(r.duo.invites.ready.size,0);
  assert.equal(r.duo.invites.bySeat.size,0);
  assert.ok(ps.every(p=>!p.currentMatch&&!p.inventory.slots[0].locked));
  assert.ok([a,b].every(d=>!d.officialMatches&&!d.activityPoints&&d.rating==null));
});

const hidden323=['sig_tagbomb','sig_stormcloud','sig_baseball','sig_blackfang'];
for(const [mode,paired,n] of [
  ['individual_tournament',true,4],['individual_tournament',true,3],
  ['black_white',true,4],['black_white',false,8]
])test('323 four hidden builds · host start, skip, recorded result, awards / '+[mode,paired,n].join('/'),()=>{
  const f=start(n,mode,paired),{r,cmd,ps}=f;
  ps.forEach((p,i)=>Object.assign(p.inventory.slots[0],signaturePreset(hidden323[i%4],19,'abcabca','ab'[i%2],3,'a')));
  const tf=f.final();cmd('teamReveal');cmd('teamReveal');
  const played=new Set();
  let games=0;
  while(r.phase!=='RESULTS'&&games++<6){
    const roster=tf.lineup(tf.current);
    if(n===3)assert.equal(roster.filter(b=>b.ai).length,1);
    for(const b of roster)if(!b.ai)played.add(b.classId);
    const matchId=tf.current.matchId;
    play(f);
    const replay=tf.replay(matchId);
    const end=unpackFrame(replay.frames.at(-1));
    assert(end.balls.filter(b=>hidden323.includes(b.classId)).every(b=>b.four?.[b.classId.slice(4)]));
    const again=createArena(replay.snapshot.frozenBuilds,{id:matchId,seed:replay.snapshot.seed,
      mode:roster.length===4?'duo':'duel',duoParty:roster.length===4&&paired,
      limitTicks:2400,outcomePolicy:'ranking'});
    while(!again.done)stepArena(again);
    assert.deepEqual(JSON.parse(JSON.stringify(again.outcome)),end.outcome);
    for(const b of again.balls){
      const final=end.balls.find(o=>o.id===b.id);
      assert.equal(final.cause,b.cause);
      assert.equal(final.killedById,b.killedById);
    }
  }
  assert.equal(r.phase,'RESULTS');
  assert.equal(played.size,Math.min(n,4));
  assert(r.state(ps[0],0).room.results.battleAwards.some(x=>x.key==='dealt'));
});

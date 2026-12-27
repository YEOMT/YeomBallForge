import assert from 'node:assert/strict';
import test from 'node:test';
import {Room} from '../tools/connected-room.js';
import {continueCup} from '../tools/cup-controls.mjs';
import {SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {championship} from '../apps/server/championship.js';

test('eligibility is distinct from seeds and cup medals, ties use frozen ranks then stable id',()=>{
  const league=[1,2,3,4].map(rank=>({id:'p'+rank,rank,name:'동명',officialLeagueMatches:1}));
  const cup=[4,3,1,2].map((rank,i)=>({id:league[i].id,rank})).sort((a,b)=>a.rank-b.rank);
  assert.equal(championship(league,cup).combined[0].id,'p3');
  cup[0].rank=2;
  assert.equal(championship(league,cup).combined[0].id,'p1');
  const [a,b]=league;
  assert.equal(championship([b,a].map(v=>({...v,rank:1})),[b,a].map(v=>({...v,rank:1}))).combined[0].id,a.id);
  assert.deepEqual(championship([],null),{league:[]});
  assert.deepEqual(championship(null,[]),{tournament:[]});
  league.forEach(v=>v.officialLeagueMatches=0);
  assert.equal(championship(league,cup).combined.length,0);
  league[2].officialLeagueMatches=1;
  assert.equal(championship(league,cup).league[0].leagueRank,3);
  assert.equal(championship(league,cup).combined[0].sum,5);
});

for(const n of [2,3,5,8,15,16,29,30])test(n+' entrants · drain, frozen seeds and wins through every round',()=>{
  const room=new Room('310000',0,SIGNATURE_RULESET);
  const people=Array.from({length:n},(_,i)=>room.add('선수'+i));
  const [a,b]=people;
  let at=0,seq=0;
  const send=(p,type,fields={})=>room.dispatch(p,{type,runId:room.runId,commandId:'c'+(++seq),...fields},at);
  send(room.teacher,'settings',{mode:'ranking',sessionMinutes:1,finalTournament:true});
  send(room.teacher,'start');room.advance(at);
  for(const [i,p] of people.entries()){
    Object.assign(p.inventory.slots[0],signaturePreset('mace',19,'abc','a',3,'abc'[i%3]));
  }
  room.advance(at);
  for(const p of [a,b])send(p,'queue',signatureRef(p.inventory.slots[0]));
  send(room.teacher,'endSession',{confirm:true});
  assert.equal(room.phase,'DRAINING');
  for(let i=0;i<400&&room.phase==='DRAINING';i++)room.tick(at+=250);
  const r=room.ranking,league=r.leagueStandings;
  assert.ok(Object.isFrozen(league));
  assert.equal(league.length,n);
  assert.equal(league.filter(p=>p.officialLeagueMatches).length,2);
  assert.deepEqual(room.competition.seedOrder,league.map(p=>p.id));
  assert.equal(league[0].leagueScore,1133);
  const before=structuredClone(league);
  for(let i=0;i<4000&&room.phase!=='RESULTS';i++){
    room.tick(at+=250);
    continueCup(room,at);
  }
  assert.equal(room.phase,'RESULTS');
  const awards=room.state(room.teacher,at).room.results.awards;
  assert.ok(Object.isFrozen(awards)&&Object.isFrozen(awards.combined[0]));
  const cast=room.state(room.teacher,at).room.results.awardEntrants;
  for(const kind of ['league','tournament','combined']){
    assert.equal(cast[kind][0].id,awards[kind][0].id);
    assert.equal(cast[kind][0].classId,'mace');
    assert.equal(cast[kind][0].displayLevel,23);
    assert.doesNotMatch(JSON.stringify(cast[kind]),/token|instanceId|wallet|augmentPicks|answers/);
  }
  assert.equal(awards.league.length,2);
  assert.equal(awards.combined.length,2);
  assert.equal(awards.tournament.filter(v=>v.rank===3).length,Math.min(2,n-2));
  assert.equal(room.completedDuels.size,n-1);
  assert.deepEqual(league,before);
  for(const p of people){
    const state=room.state(p,at);
    assert.deepEqual(state.room.results.awards,awards);
    assert.equal(state.me.activityPoints,[a,b].includes(p)?3:0);
  }
  const positions=new Map(room.competition.results.tournament.map(v=>[v.id,v.rank]));
  for(const v of awards.combined)assert.equal(v.sum,positions.get(v.id)+league.find(row=>row.id===v.id).rank);
  const saved=structuredClone(awards);
  r.replay(a,a.recentMatches[0]);a.epoch++;a.rating++;
  assert.deepEqual(room.state(a,at).room.results.awards,saved);
  send(room.teacher,'rematch');assert.equal(room.awards,null);
});

for(const mode of ['ranking','tournament'])test(mode+' standalone omits phantom titles',()=>{
  const room=new Room('310111',0,SIGNATURE_RULESET);
  const a=room.add('단독');
  room.settings.mode=mode;room.settings.finalTournament=false;
  room.startQuiz(0);room.advance(0);room.advance(0);
  if(mode==='ranking')room.ranking.end(0);
  for(let at=100;at<=25000&&room.phase!=='RESULTS';at+=100){
    room.tick(at);continueCup(room,at);
  }
  const {awards}=room.state(a,25000).room.results;
  if(mode==='ranking')assert.deepEqual(awards,{league:[]});
  else{
    assert.deepEqual(Object.keys(awards),['tournament']);
    assert.equal(awards.tournament[0].id,a.id);
  }
});

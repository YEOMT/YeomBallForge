import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {teamPlan,scoreResult,winnerForScore,validatePoints} from '../packages/content/team-finals.js';

const fixtures=JSON.parse(readFileSync(new URL('../spec/data/snake-v312.json',import.meta.url))).cases;
const rows=n=>Array.from({length:n},(_,i)=>({id:String(i+1),leagueRank:i+1,displayLevel:2}));
test('REV B · every class size from two to thirty matches the supplied snake fixtures',()=>{
  assert.deepEqual(fixtures.map(x=>x.totalParticipants),rows(29).map(x=>x.leagueRank+1));
  for(const f of fixtures){
    const {teams,matches}=teamPlan(rows(f.totalParticipants));
    for(const {id,members} of teams){
      assert.deepEqual(members.map(m=>m.leagueRank),f[id+'MembersByGlobalRank']);
      assert.deepEqual(members.filter(m=>m.reserve).map(m=>m.leagueRank),f.reserve?.team===id?[f.reserve.leagueRank]:[]);
      assert.deepEqual(matches.map(m=>m[id+'Id']),members.filter(m=>!m.reserve).reverse().map(p=>p.id));
      assert.equal(members.filter(p=>p.role.startsWith('vice')).length,f.roleCountsPerActiveTeam.vice);
    }
    assert.deepEqual(matches.map(m=>m.kind),f.matchTypesInOrder);
    assert.equal(new Set(matches.flatMap(m=>[m.blackId,m.whiteId])).size,f.allActiveMatches*2);
    assert.equal(matches.reduce((s,m)=>s+m.defaultPoints,0),f.defaultTotalPoints);
  }
});

test('captains use current Lv.23 then rank, vice captains use league order and reserves never start',()=>{
  const input=rows(11);
  for(const [i,l] of [[1,19],[4,23],[5,20],[8,23],[9,21],[2,22],[11,23]])input[i-1].displayLevel=l;
  input[0].best=23;
  const {matches}=teamPlan(input);
  assert.deepEqual(matches.map(m=>m.blackId),['9','8','5','1','4']);
  assert.equal(matches.at(-1).whiteId,'2');
  assert.throws(()=>teamPlan(input.slice(0,1)));
  assert.throws(()=>teamPlan([input[0],input[0]]));
});

test('points are per-match, exact and single-use, ties require the captain result',()=>{
  for(const kind of ['regular','vice2','vice1','captain']){
    for(const n of [0,1,2,3,4,5,6,2.5,'3',NaN,null]){
      const low=kind==='captain'?2:1;
      if(kind!=='regular'&&Number.isInteger(n)&&n>=low&&n<=low+3)validatePoints(kind,n);
      else assert.throws(()=>validatePoints(kind,n));
    }
  }
  const m={blackId:'a',whiteId:'b',lockedPoints:5},s={black:5,white:0};
  assert.throws(()=>scoreResult(s,m,'other'));
  const {score,winnerTeam}=scoreResult(s,m,'b');
  assert.deepEqual(score,{black:5,white:5});
  assert.throws(()=>winnerForScore(score,null));
  assert.equal(winnerForScore(score,winnerTeam).winnerTeam,'white');
  assert.equal(winnerForScore(s,winnerTeam).winnerTeam,'black');
  assert.throws(()=>scoreResult(score,{...m,resultCommitted:true},'b'));
});

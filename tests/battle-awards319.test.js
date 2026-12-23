import test from 'node:test';
import assert from 'node:assert/strict';
import {recordBattle,battleAwards} from '../apps/server/battle-awards.js';
import {registerHooks} from 'node:module';
const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {duoBracket}=await import('../public/team-finals.js');
const {damageBars,specialAwards}=await import('../public/battle-awards.js');
hooks.deregister();
const room=()=>({students:new Map(['a','b','c','d','idle'].map(id=>[id,{id}]))});
const game=()=>({done:true,duo:true,outcome:{winnerId:'b',winnerTeamId:'A'},balls:[
  {id:'a',name:'<공>',damage:40,receivedDamage:60,largestHit:40,teamId:'A',elimTick:12,killedById:'c'},
  {id:'b',name:'친구',damage:70,receivedDamage:10,largestHit:25,teamId:'A'},
  {id:'c',name:'상대',damage:65,receivedDamage:50,largestHit:60,teamId:'B',elimTick:60,killedById:'b'},
  {id:'d',name:'선수',damage:5,receivedDamage:60,largestHit:5,teamId:'B',elimTick:100,killedById:'b'}]});
test('319 · totals survive replay eviction, real eliminations, losing side only, ties and no idle students',()=>{
  const r=room(),a=game(),chart=recordBattle(r,a);
  assert.equal(chart.length,4);
  assert.equal(recordBattle(r,a),chart);
  const scores=Object.fromEntries(battleAwards(r).map(x=>[x.key,x]));
  assert.deepEqual(scores.taken.winners,['a','d']);
  assert.equal(scores.dealt.value,70);
  assert.deepEqual(scores.ko.winners,['c']);
  assert.equal(scores.loss.value,60);
  assert.deepEqual(scores.hit.winners,['c']);
  assert.deepEqual(scores.peace.winners,['d']);
  recordBattle(r,game());
  assert.equal(battleAwards(r)[0].value,140);
  const ui=damageBars(chart,'a');
  assert.match(ui,/&lt;공&gt; · 나/);assert.doesNotMatch(ui,/<공>/);
  const cards=specialAwards({players:a.balls,results:{battleAwards:battleAwards(r)}},'a');
  assert.match(cards,/0.20초/);assert.match(cards,/1.00초/);assert.match(cards,/평화상/);
});
test('319 · AI, incomplete matches and timeout decisions do not invent awards',()=>{
  const r=room(),a=game();r.students.delete('c');
  assert.equal(recordBattle(r,{...a,done:false}),undefined);
  assert.deepEqual(battleAwards(r),[]);
  a.balls.forEach(b=>{b.elimTick=null;b.killedById=null;});
  recordBattle(r,a);
  assert.ok(battleAwards(r).every(x=>!x.winners.includes('c')&&!['ko','loss'].includes(x.key)));
  recordBattle(r,{done:true,outcome:{winnerId:'b',reason:'golden_goal'},tick:120,balls:a.balls.slice(0,2)});
  assert.equal(battleAwards(r).find(x=>x.key==='ko').value,120);
});
test('319 · bracket keeps rounds, bye, current match, winner and paired names',()=>{
  const m={matchId:'now',roundSize:4,order:1,blackIds:['a','b'],sides:[[{name:'학생1'},{name:'학생2'}],[]],winnerTeam:'black',bye:true};
  const html=duoBracket({me:{id:'a'}},{currentMatchId:'now',matches:[m,{...m,matchId:'final',order:3,roundSize:2,bye:false,from:[1,2]}]});
  for(const text of ['준결승','결승','우리 팀','부전승','학생1 × 학생2','aria-current="step"','2경기 승자'])assert.ok(html.includes(text));
});

test('319 · every award title is plain text with and without a winner',()=>{
  const titles=['최강 화력상','강철 맷집상','한 방의 제왕','전광석화상','급사상','평화상'];
  const r=room();recordBattle(r,game());
  const full=battleAwards(r);
  for(const rows of [full,full.slice(0,1)]){
    const html=specialAwards({results:{battleAwards:rows}},'a');
    assert.deepEqual([...html.matchAll(/<header>(.*?)<\/header>/g)].map(m=>m[1]),titles);
  }
});

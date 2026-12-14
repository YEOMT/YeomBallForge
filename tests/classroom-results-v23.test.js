import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {rankChangeText} from '../public/classroom-flow.js';

function fixture(){
  const room=new Room('230023',0);
  const players=Array.from({length:4},(_,i)=>room.add('학생'+i)).sort((a,b)=>a.id.localeCompare(b.id));
  room.startQuiz(0);room.advance(0);room.advance(0);
  players.sort((a,b)=>a.initialRank-b.initialRank);
  const ranking=room.ranking;
  ranking.queue(players[3],0,players[3].inventory.slots[0].instanceId,players[3].inventory.slots[0].revision);ranking.queue(players[0],0,players[0].inventory.slots[0].instanceId,players[0].inventory.slots[0].revision);ranking.matchWaiting();
  return {room,ranking,players,match:[...ranking.active.values()][0]};
}
// A completed outcome is a settlement fixture, not evidence of combat balance.
function complete(match,winnerId,draw=false){match.arena.done=true;match.arena.outcome={winnerId:draw?null:winnerId,draw};match.arena.draw=draw;match.arena.reason=draw?'draw fixture':'winner fixture';}

test('settlement freezes actual before/after ranks, including intervening standings and fixed initial tie order',()=>{
  const {room,ranking,players:p,match}=fixture();
  p[1].rating=1010; // Another completed match may change the board while this one runs.
  complete(match,p[3].id);ranking.settle(match);
  const winner=match.summary.players.find(x=>x.id===p[3].id),loser=match.summary.players.find(x=>x.id===p[0].id);
  assert.deepEqual([winner.rankBefore,winner.rankAfter,winner.rankDelta],[4,1,3]);
  assert.deepEqual([loser.rankBefore,loser.rankAfter,loser.rankDelta],[2,4,-2]);
  assert.deepEqual(ranking.standings().map(x=>x.id),[p[3].id,p[1].id,p[2].id,p[0].id]);
  assert.equal(rankChangeText(winner),'이번 경기 순위 4위 → 1위 · 3계단 상승');
  const frozen=structuredClone(match.summary.players);
  p[3].rating=500;room.add('늦은 학생');ranking.settle(match);
  assert.deepEqual(ranking.replay(p[3],match.id).summary.players,frozen);
  assert.deepEqual(room.state(p[3],0).me.recentMatches[0].summary,winner);
  assert.equal(p[3].rating,500,'duplicate settlement cannot apply Elo twice');
});

test('invalid old draw outcomes become technical void and preserve tied rank order and never invent upward movement',()=>{
  for(const voided of [false,true]){
    const {ranking,players,match}=fixture();complete(match,null,true);ranking.settle(match,voided,'fixture');
    assert.deepEqual(ranking.standings().map(x=>x.id),players.map(p=>p.id));
    for(const row of match.summary.players){assert.equal(row.rankBefore,row.rankAfter);assert.equal(row.rankDelta,0);assert.ok(row.delta===0);assert.ok(rankChangeText(row).endsWith('유지'));}
    assert.deepEqual(ranking.replay(players[0],match.id).summary.players,JSON.parse(JSON.stringify(match.summary.players)));
  }
});

test('legacy records without frozen ranks do not fabricate a historical change',()=>{
  assert.equal(rankChangeText({ratingBefore:1000,ratingAfter:1016}), '');
  assert.equal(rankChangeText({rankBefore:null,rankAfter:2}), '');
  assert.equal(rankChangeText({rankBefore:0,rankAfter:1}), '');
  const {room,ranking,players,match}=fixture();
  ranking.records.set(match.id,{summary:{matchId:match.id,status:'complete'}});players[0].recentMatches=[match.id];
  const old=room.state(players[0],0).me.recentMatches[0];
  assert.equal(old.replayAvailable,false);
  assert.equal(old.result,'unknown');assert.equal(old.opponent,null);assert.equal(old.ratingDelta,null);assert.equal(old.summary,null);
});

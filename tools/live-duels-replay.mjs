// Exercise the real ranking codec and settlement, preserving the submitted duel inputs.
import assert from 'node:assert/strict';
import {RankingSession,RANKING_RULES} from '../apps/server/ranking.js';

export function track(arena,builds,seed,versions){
  const players=builds.map(({id,name})=>({id,name}));
  const room={rulesetId:versions.rulesetId,versions,settings:{mode:'ranking',packId:'qa'},
    active:()=>players,students:new Map(players.map(p=>[p.id,p])),teacher:{},bank:{items:[]}};
  const ranking=new RankingSession(room,0);
  const match={id:arena.id,arena,seed,builds,slotIds:[0,0],ratings:[1000,1000],startedAt:0,
    frames:[],events:[],lastSeq:0,status:'playing',rawBytes:8192,storageBytes:8192,maxDecodedFrameBytes:0,recordLimited:false};
  ranking.active.set(match.id,match);
  ranking.recordFrame(match);
  return {
    tick(){
      ranking.recordEvents(match);
      if(arena.tick%RANKING_RULES.frameEveryTicks===0)ranking.recordFrame(match);
      assert.ok(!match.recordLimited,match.recordFailure||'record budget');
    },
    finish(){
      ranking.settle(match);
      assert.equal(match.status,'complete',match.summary?.reason);
      assert.equal(match.summary.winnerId,arena.outcome.winnerId);
      assert.equal(match.summary.durationTicks,arena.tick);
      assert.equal(match.frames.at(-1).tick,arena.tick);
      assert.ok(match.recordMetrics.workingSerializedBytes<=RANKING_RULES.maxRecordBytes);
      return match.recordMetrics.workingSerializedBytes;
    }
  };
}

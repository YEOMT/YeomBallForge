// Codec and simulation are checked independently, including a backward seek.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {arenaSnapshot,createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {six311} from '../packages/content/signature-new311.js';
import {packFrame,unpackFrame} from '../apps/server/replay-record.js';
import {createReplayFrameReader,REPLAY_FRAME_ENCODING,REPLAY_CODEC_LIMITS} from '../packages/replay/frame-codec.js';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const trials=[], opponents=['sig_pendulum','sig_sporearmor','sig_mason','sig_current','sig_bomb_reborn','sig_dice'];
let largest=0,maxFrame=0,decoded=0;
async function replay(builds,seed,check){
  const a=createArena(builds,{seed,id:'record-'+seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  let previous=-1;
  const events=[],frames=[],digests=[];
  while(true){
    events.push(...a.tickEvents);
    if(a.done||a.tick%6===0){
      const frame=arenaSnapshot(a,{sinceTick:previous});
      frame.events=[];
      digests.push(hash(frame));
      if(check){
        const bytes=Buffer.byteLength(JSON.stringify(frame));
        maxFrame=Math.max(maxFrame,bytes);
        assert.ok(bytes<128*1024);
        const raw=packFrame(frame);
        assert.equal(hash(unpackFrame(raw)),digests.at(-1));
        frames.push(raw);
      }
      previous=a.tick;
    }
    if(a.done)break;
    stepArena(a);
    assert.ok(!a.eventOverflow&&a.tick<=2400);
    for(const b of a.balls){
      assert.ok(Number.isFinite(b.x+b.y+b.hp+b.vx+b.vy));
      const edge=b.r-1e-6;
      assert.ok(b.x>=edge&&b.y>=edge&&b.x<=a.width-edge&&b.y<=a.height-edge,
        [seed,b.id,a.tick,b.x,b.y,b.r].join('/'));
    }
  }
  assert.equal(a.seq,events.length);
  if(check){
    const payload=JSON.stringify({frames,events,frameEncoding:REPLAY_FRAME_ENCODING});
    largest=Math.max(largest,Buffer.byteLength(payload));
    assert.ok(largest<=REPLAY_CODEC_LIMITS.recordBytes);
    const reader=createReplayFrameReader(JSON.parse(payload));
    try{
      assert.equal(hash(await reader.get(reader.length-1)),digests.at(-1));
      for(let i=0;i<frames.length;i++){
        assert.equal(hash(await reader.get(i)),digests[i]);decoded++;
        assert.ok(reader.cachedFrames<=2);
      }
    }finally{reader.close();}
  }
  return hash([digests,events,a.results,a.outcome]);
}
for(const [i,c] of six311.entries())for(const level of [2,10,16,20,21,22,23]){
  for(const area of level>=16?'ab':'a')for(const ult of level>=20?'abc':'a')for(const bulk of level===23?'abc':[null]){
    const build=(id,name,picks)=>({...signaturePreset(id,Math.min(19,level-1),picks+ult,area,Math.max(0,level-20),bulk),id:name,name});
    const players=[build(c.id,'p','accbab'),build(opponents[i],'q','babcac')];
    if(trials.length%2)players.reverse();
    const seed=3110230+trials.length;
    const digest=await replay(players,seed,true);
    assert.equal(digest,await replay(players,seed,false));
    trials.push({classId:c.id,level,area,ult,bulk,seed,digest});
  }
}
assert.equal(trials.length,240);
const report={duels:trials.length,repeated:trials.length,hash:hash(trials),largest,maxFrame,decoded};
console.log(report);
writeFileSync(process.argv[2]??'docs/evidence-v3.11.0/codec.json',JSON.stringify({...report,trials},null,2)+'\n');

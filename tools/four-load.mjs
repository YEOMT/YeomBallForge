// Run locally with node --max-old-space-size=768 tools/four-load.mjs.
// Time actual scheduled steps and final archive validation separately.
import assert from 'node:assert/strict';
import {setImmediate as yieldLoop} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';
import {Room} from './connected-room.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {REPLAY_CODEC_LIMITS} from '../packages/replay/frame-codec.js';

const rows=[],samples=[],elapsed=[],finishing=[];
const rss=()=>samples.push(process.memoryUsage.rss()/1048576);
const cpu=process.cpuUsage(),begin=performance.now();
for(const job of ['sig_daldong','sig_shooter','sig_rebound','sig_twin_shadow']){
  for(let i=0;i<6;i++){
    const room=new Room('313100',0,'signature-v3');
    const players=[room.add('흑'),room.add('백')];
    let time=0,n=0;
    function send(type,data={}){
      return room.dispatch(room.teacher,{type,...data,commandId:'cmd'+ ++n,runId:room.runId,
        phaseRevision:room.phaseRevision,stageRevision:room.teamFinal?.stageRevision,
        matchId:room.teamFinal?.currentMatchId},time);
    }
    const tick=ms=>room.tick(time+=ms);
    send('settings',{finalMode:'black_white'});send('start');tick(120000);
    const lane='abc'[i%3],area='ab'[i%2];
    for(const p of players)Object.assign(p.inventory.slots[0],signaturePreset(job,19,lane.repeat(7),area,3,lane));
    send('endSession',{confirm:true});tick(0);send('teamReveal');tick(3000);
    const t=room.teamFinal,m=t.current;
    m.seed=31300+i;
    send('teamStartMatch');tick(4000);tick(3000);
    const {arena:a,record}=t;
    const row={job,area,lane,seed:m.seed,items:0,circles:0,maxSteps:0,slices:0};
    const observe=()=>{
      for(const key of ['items','circles']){
        const count=a.balls.reduce((n,b)=>n+((b.sig.state.pantry??b.sig.state.scope)?.[key]?.length??0),0);
        row[key]=Math.max(row[key],count);
      }
    };
    observe();rss();
    // Observe the first cast window at single-step resolution, including both cross-scopes.
    if(job==='sig_shooter'&&lane==='c')for(let j=0;j<600&&t.stage==='live';j++){tick(17);observe();}
    assert.equal(t.stage,'live');
    send('teamSkipResult');
    while(t.stage==='live'&&row.slices++<2400){
      const last=a.tick,start=performance.now();tick(17);
      (t.stage==='live'?elapsed:finishing).push(performance.now()-start);
      row.maxSteps=Math.max(row.maxSteps,a.tick-last);rss();observe();
      await yieldLoop();
    }
    assert.equal(t.stage,'holding');assert.ok(row.maxSteps<=122);
    const bytes=t.records.get(m.matchId).length;
    assert.ok(bytes<=REPLAY_CODEC_LIMITS.recordBytes);
    Object.assign(row,{ticks:a.tick,frames:record.frames.length,events:record.events.length,bytes,
      framePeak:record.maxDecodedFrameBytes});
    rows.push(row);
  }
}
assert.ok(rows.some(r=>r.items===28));assert.ok(rows.some(r=>r.circles===4));
const used=process.cpuUsage(cpu);
const stats={node:process.version,elapsedMs:performance.now()-begin,cpuMs:(used.user+used.system)/1000,
  sampledPeakRssMiB:Math.max(...samples),meanRssMiB:samples.reduce((a,b)=>a+b)/samples.length,
  liveP95Ms:elapsed.sort((a,b)=>a-b)[Math.floor(elapsed.length*.95)],maxLiveMs:Math.max(...elapsed),
  maxWithSettlementMs:Math.max(...finishing),maxRecordBytes:Math.max(...rows.map(r=>r.bytes))};
console.log(stats);
writeFileSync('docs/evidence-v3.13.0/load.json',JSON.stringify({stats,rows},null,2)+'\n');

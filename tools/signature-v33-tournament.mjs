// Complete real tournaments for every supported seat count. Outcome checks
// consume the live arena and bracket, not a prediction of future winners.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createCompetition,stepCompetition,competitionSnapshot} from '../packages/sim/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_META,SIGNATURE_CLASSES,signatureName} from '../packages/content/signature-v3.js';

const jobs=Object.keys(SIGNATURE_CLASSES);
const out='docs/evidence-v3.3/';
const rows=[];
for(let seats=1;seats<=30;seats++){
  const seed=33000+seats;
  const builds=Array.from({length:seats},(_,i)=>({
    ...signaturePreset(jobs[i%jobs.length],[19,15,18,19][i%4],['abc','bca','cab'][i%3],i%2?'a':'b'),
    id:'s'+i,name:'학생'+(i+1)
  }));
  const c=createCompetition(builds,'tournament',seed);
  const size=2**Math.ceil(Math.log2(seats));
  const byes=c.bracket.filter(x=>x.bye);
  assert.equal(byes.length,size-seats);
  assert.ok(byes.every(m=>m.ids.length===1&&m.round===1&&m.ids[0]===m.winnerId));
  if(seats>1)assert.deepEqual(c.bracket.filter(x=>x.round===1).flatMap(x=>x.ids).sort(),builds.map(p=>p.id).sort());
  const starts=new Set(),wins=new Map();
  let peak=0,waves=0,ko=0,previous;
  while(!c.done){
    assert.ok(c.tick<100000);
    if(c.active!==previous){
      waves++;previous=c.active;
      peak=Math.max(peak,c.active.length);
      assert.ok(c.active.length>=1&&c.active.length<=4);
      const entrants=new Set();
      for(const arena of c.active){
        const match=c.bracket.find(m=>m.id===arena.id);
        assert.equal(match.state,'playing');
        assert.ok(!starts.has(match.id));starts.add(match.id);
        assert.deepEqual(match.ids,arena.balls.map(p=>p.id));
        const frame=competitionSnapshot(c,arena.id);
        assert.deepEqual(frame.arenas.map(a=>a.id),[arena.id]);
        for(const b of frame.arenas[0].balls){
          assert.ok(!entrants.has(b.id));entrants.add(b.id);
          assert.equal(b.ballName,signatureName(b.classId,b.level));
        }
      }
    }
    const running=c.active.filter(a=>!a.done);
    stepCompetition(c);
    for(const a of running){
      if(!a.done)continue;
      const m=c.bracket.find(m=>m.id===a.id);
      assert.equal(m.winnerId,a.outcome.winnerId);
      assert.equal(m.state,'done');
      assert.ok(!wins.has(a.id));wins.set(a.id,m.winnerId);
      if(a.outcome.reason==='ko')ko++;
    }
  }
  assert.equal(starts.size,seats-1);assert.equal(wins.size,seats-1);
  for(const m of c.bracket.filter(m=>m.round>1)){
    const sources=c.bracket.filter(x=>x.round===m.round-1&&Math.floor(x.pair/2)===m.pair);
    assert.deepEqual(m.ids,sources.map(x=>x.winnerId));
  }
  const awards=c.results.tournament;
  assert.equal(awards.length,seats);
  assert.equal(awards.filter(x=>x.rank===1).length,1);
  assert.equal(awards[0].id,c.bracket.at(-1)?.winnerId??builds[0].id);
  for(const p of awards)assert.equal(p.wins,[...wins.values()].filter(id=>id===p.id).length);
  const completed=JSON.stringify(awards);
  stepCompetition(c);
  assert.equal(JSON.stringify(c.results.tournament),completed);
  rows.push({seats,seed,byes:byes.length,peak,waves,played:wins.size,ko,champion:awards[0].id,ticks:c.tick});
}
const total=field=>rows.reduce((sum,row)=>sum+row[field],0);
const report={...SIGNATURE_META,played:total('played'),byes:total('byes'),ko:total('ko'),ticks:total('ticks'),rows};
await mkdir(out,{recursive:true});
await writeFile(out+'tournament.json',JSON.stringify(report,null,2)+'\n');
console.log('PASS seats 1–30, matches',report.played,'byes',report.byes,'KOs',report.ko,'ticks',report.ticks);

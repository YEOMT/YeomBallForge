// Run from the repository root: node tools/settlement324.mjs
// Measure only the league highlight search, not simulation, packing or Elo.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {buildHighlights} from '../packages/sim/highlights.js';
import {recordedFrames,packLeagueFrame,healthSamples} from '../apps/server/replay-record.js';

const pairs=[
  ['sig_pure_basic','sig_one_punch'],
  ['sig_baseball','sig_daldong'],
  ['sig_stormcloud','sig_tagbomb'],
  ['sig_blackfang','sig_iai'],
  ['sig_pendulum','sig_rail'],
  ['sig_brawler','sig_brawler']
];
const repeats=6;
const median=values=>{
  const sorted=[...values].sort((a,b)=>a-b),i=sorted.length/2;
  return (sorted[i-1]+sorted[i])/2;
};

function record(lineup,seed){
  const id='settlement-'+seed;
  const builds=lineup.map((job,i)=>({
    ...signaturePreset(job,19,'abcabc','b',3,'b'),id:'p'+i,name:'P'+i
  }));
  const arena=createArena(builds,{id,mode:'duel',seed,outcomePolicy:'ranking',limitTicks:2400});
  const packed=[],events=[];
  function capture(){
    const snapshot=arenaSnapshot(arena,{sinceTick:packed.at(-1)?.tick});
    snapshot.events=[];
    packed.push(packLeagueFrame(snapshot));
  }
  capture();
  while(!arena.done){
    stepArena(arena);
    for(const event of arena.tickEvents)events.push(structuredClone(event));
    if(arena.done||arena.tick%6===0)capture();
  }
  assert.ok(!arena.eventOverflow&&arena.outcome?.winnerId);
  return {id,packed,events,ticks:arena.tick};
}

function compare(lineup,seed){
  const {id,packed,events,ticks}=record(lineup,seed);
  const original=JSON.stringify({packed,events});
  const paths={
    before:()=>buildHighlights(id,recordedFrames(packed),events),
    after:()=>buildHighlights(id,recordedFrames(packed),events,healthSamples(packed))
  };
  // Count forward reads in a separate untimed pass. A comeback ends the
  // scan early. The two paths below always use the exact same archive.
  const frames=recordedFrames(packed);
  let scanned=0;
  const expected=buildHighlights(id,{
    at:i=>frames.at(i),
    *[Symbol.iterator](){for(const frame of frames){scanned++;yield frame;}}
  },events);
  const samples={before:[],after:[]};
  for(const run of Object.values(paths))assert.deepEqual(run(),expected);
  for(let i=0;i<repeats;i++){
    for(const key of i%2?['after','before']:['before','after']){
      const start=performance.now();
      const result=paths[key]();
      samples[key].push(+(performance.now()-start).toFixed(3));
      assert.deepEqual(result,expected);
    }
  }
  assert.equal(JSON.stringify({packed,events}),original);
  return {seed,lineup,ticks,frames:packed.length,scanned,events:events.length,
    fullScan:scanned===packed.length,highlights:expected.map(x=>x.kind),
    medianMs:{before:median(samples.before),after:median(samples.after)},samplesMs:samples};
}

const matches=[];
for(let i=0;i<pairs.length*2;i++){
  matches.push(compare(pairs[i%pairs.length],324000+i));
  if(matches.length>=3&&matches.some(m=>m.fullScan)&&matches.some(m=>m.highlights.includes('comeback')))break;
}
const report={node:process.version,scope:'buildHighlights only, alternating paired runs',repeats,
  pairsChecked:matches.length*repeats,fullScans:matches.filter(m=>m.fullScan).length,
  comebacks:matches.filter(m=>m.highlights.includes('comeback')).length,
  equalHighlights:true,unmodifiedArchive:true,matches};
await mkdir('artifacts',{recursive:true});
await writeFile('artifacts/settlement324.json',JSON.stringify(report,null,2)+'\n');
console.table(matches.map(({seed,frames,scanned,highlights,medianMs})=>({
  seed,frames,scanned,comeback:highlights.includes('comeback'),...medianMs
})));
console.log('Equal highlights in',report.pairsChecked,'timed pairs. See artifacts/settlement324.json');

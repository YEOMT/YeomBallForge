import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

// Replay the *committed* v2.7 visual fixtures through this revision of the
// server. Keep the archived digests independent of the new signature engine.
const fixture='docs/evidence-v2.7/after/report.json';
const {matches}=JSON.parse(await readFile(fixture,'utf8'));
const sha=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const result={fixture,frames:0,events:0,rows:[]};
for(const {seed,builds,frameHash,eventHash,outcomeHash} of matches){
  const a=createArena(builds,{id:'visual-'+seed,seed,mode:'duel',limitTicks:2400,outcomePolicy:'ranking'});
  const frames=[arenaSnapshot(a)],events=[];
  while(!a.done){
    stepArena(a);
    events.push(...a.tickEvents);
    if(!(a.tick%6)||a.done)frames.push(arenaSnapshot(a));
  }
  assert.ok(!a.sig);
  assert.equal(sha(events),eventHash,'legacy events '+seed);
  assert.equal(sha(frames.at(-1).outcome),outcomeHash,'legacy verdict '+seed);
  assert.equal(sha(frames),frameHash,'legacy frames '+seed);
  result.frames+=frames.length;
  result.events+=events.length;
  result.rows.push({seed,frameHash,eventHash,outcomeHash});
}
assert.equal(result.rows.length,17);
await mkdir('docs/evidence-v3.1',{recursive:true});
await writeFile('docs/evidence-v3.1/legacy.json',JSON.stringify(result,null,2)+'\n');
console.log('PASS',result.rows.length,'v2.7 matches',result.frames,'frames',result.events,'events');

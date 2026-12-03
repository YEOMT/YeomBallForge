import fs from 'node:fs/promises';
import {createDemoArena} from '../packages/sim/demo.js';
import {prepareDomainDemo} from '../packages/sim/domains.js';
import {stepArena} from '../packages/sim/arena.js';
import {setupDomainProfileFixture} from './domain-v24-fixtures.mjs';
import {sourceFingerprint} from './source-fingerprint.mjs';

// This grid locates a visible prepared example, never an estimated win/trigger
// rate. Every predeclared position and every zero-effect result is retained.
const positions=[[30,70],[60,100],[90,130],[120,160],[150,190],[180,220],[195,235],[210,250],[225,265],[235,275]],rows=[];
const source=await sourceFingerprint('.',{directories:['packages','tools']});
for(const level of [18,19,20])for(const [x,y]of positions){
  const make=on=>{const a=createDemoArena('trickster',{awakening:true,signatureFixture:true,level,seed:24077});a.limitTicks=600;setupDomainProfileFixture(a,'trickster',level);a.balls[0].x=a.balls[0].px=x;a.balls[1].x=a.balls[1].px=y;prepareDomainDemo(a,{both:false});if(!on)a.balls[0].domainState.status='locked';return a;};
  const a=make(true),off=make(false);let difference=false;
  for(let tick=0;tick<600&&!a.done&&!off.done;tick++){stepArena(a);stepArena(off);difference||=JSON.stringify(a.balls.map(b=>[b.x,b.y,b.hp]))!==JSON.stringify(off.balls.map(b=>[b.x,b.y,b.hp]));}
  rows.push({level,x,y,difference,positive:a.events.filter(e=>e.sourceId==='demo'&&e.domainId&&e.damage>0).length,actions:a.balls[0].domainState.actions});
}
const after=await sourceFingerprint('.',{directories:['packages','tools']}),selected=positions.find(([x,y])=>rows.filter(r=>r.x===x&&r.y===y).every(r=>r.difference&&r.positive>0))??null;
const out=process.env.DOMAIN_GRID_OUT??'docs/evidence-v2.4/trickster-fixture-grid.json';
await fs.mkdir('docs/evidence-v2.4',{recursive:true});await fs.writeFile(out,JSON.stringify({kind:'predeclared prepared geometry grid; not natural activation, outcome or balance evidence',source,sourceAfter:after,sourceStable:source.sha256===after.sha256,positions,rows,selected},null,2)+'\n');
console.log(JSON.stringify({out,sourceStable:source.sha256===after.sha256,rows:rows.length,positive:rows.filter(r=>r.positive>0).length,selected}));

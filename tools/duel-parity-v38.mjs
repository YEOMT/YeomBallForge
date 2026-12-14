// node tools/duel-parity-v38.mjs <clean 3.7 tree> <report.json>
// Compare actual combat ticks. Exclude round announcements and release labels.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

async function engine(root){
  const load=f=>import(pathToFileURL(resolve(root,'packages',f+'.js')).href);
  return {...await load('sim/index'),...await load('content/signature-v3'),...await load('content/signature-build')};
}
const previous=await engine(process.argv[2]),current=await engine('.');
const ids=Object.keys(previous.SIGNATURE_CLASSES);
assert.deepEqual(ids,Object.keys(current.SIGNATURE_CLASSES));assert.equal(ids.length,17);
assert.equal(previous.SIGNATURE_META.buildVersion,'3.7.0');assert.equal(current.SIGNATURE_META.buildVersion,'3.8.0');
const strip=(k,v)=>['buildVersion','combatVersion','contentVersion'].includes(k)?undefined:v;

function record(e){
  const digest=createHash('sha256');
  const report={version:e.SIGNATURE_META.buildVersion,classes:ids,ranking:0,cups:[],matches:0,ticks:0,events:0,outcomes:{}};
  const sequences=new WeakMap();
  const add=data=>digest.update(JSON.stringify(data,strip)+'\n');
  function capture(a){
    const last=sequences.get(a)??0;
    const events=[];
    for(let i=a.events.length-1;i>=0&&a.events[i].seq>last;i--)events.push(a.events[i]);
    events.reverse();
    if(events.length){
      assert.equal(events[0].seq,last+1,'missing event in '+a.id);
      sequences.set(a,events.at(-1).seq);
    }
    report.events+=events.length;
    add([a.id,a.tick,a.balls.map(b=>[b.id,b.hp,b.x,b.y,b.vx,b.vy]),events]);
    if(a.tick)report.ticks++;
    if(a.done){
      assert.ok(a.outcome?.winnerId);
      report.matches++;
      report.outcomes[a.outcome.reason]=(report.outcomes[a.outcome.reason]??0)+1;
      add([a.outcome,a.results]);
    }
  }
  const build=(i,k,level=19)=>({id:'p'+k,name:'학생'+k,...e.signaturePreset(ids[i%ids.length],level,
    ['abc','bca','cab'][i%3],i%2?'b':'a')});
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)for(let swapped=0;swapped<2;swapped++){
    const pair=swapped?[build(j,1),build(i,2)]:[build(i,1),build(j,2)];
    const seed=380000+i*100+j*2+swapped;
    add(pair);
    const a=e.createArena(pair,{id:'paired-'+seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400,seed});
    capture(a);
    while(!a.done){e.stepArena(a);capture(a);}
    report.ranking++;
  }
  for(const n of [15,30]){
    const roster=Array.from({length:n},(_,i)=>build(i,i,19-i%8));
    const c=e.createCompetition(roster,'tournament',3800+n,'cup'+n,n===15?{seedOrder:roster.map(b=>b.id)}:{});
    const visited=new Set();
    while(!c.done){
      if(e.openFollowingRound&&c.waitTicks&&c.bracket.every(m=>m.round!==c.round||m.done))e.openFollowingRound(c);
      const live=c.active.filter(a=>!a.done);
      for(const a of live)if(!visited.has(a.id)){visited.add(a.id);capture(a);}
      e.stepCompetition(c);
      for(const a of live)capture(a);
    }
    assert.equal(visited.size,n-1);
    const winner=c.results.tournament[0].id;
    add([c.bracket,c.results.tournament]);
    report.cups.push({size:n,seeded:!!c.seedOrder,played:visited.size,winner});
  }
  report.sha256=digest.digest('hex');
  return report;
}
const baseline=record(previous),candidate=record(current);
assert.deepEqual({...baseline,version:candidate.version},candidate);
const result={baseline,candidate,identical:true};
console.log(JSON.stringify(candidate));
if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(result,null,2)+'\n');

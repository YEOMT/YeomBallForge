import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {inside,LIMITS} from '../packages/sim/signature-primitives.js';
import {DOMAIN_TIMING} from '../packages/sim/signature-domains.js';

const ids=Object.keys(SIGNATURE_CLASSES);
const build=(id,cls,lv,pattern,zone)=>({...signaturePreset(cls,lv-1,pattern,zone),id,name:id});
const result={pairs:[],everyTick:0,firstMismatch:null,peakSnapshot:0,domains:{},finishers:{},maxProc:0,maxSumRoundedDamagePerRoot:0};
function run(p,q,seed,record){
  const a=createArena([p,q],{id:'verify',seed,outcomePolicy:'ranking'});
  const hash=createHash('sha256'),roots=new Map();
  let split=0,peak=0,activeTicks=0;
  const eventById={};
  while(!a.done){
    stepArena(a);
    const f=arenaSnapshot(a);
    // Hash *every* frame and the untrimmed per-tick event list, including order.
    const packet=JSON.stringify({...f,events:a.tickEvents});
    hash.update(packet);
    peak=Math.max(peak,Buffer.byteLength(packet));
    assert.ok(!a.eventOverflow&&a.tick<=2400);
    assert.ok(f.balls.every(b=>Number.isFinite(b.hp+b.x+b.y+b.vx+b.vy)));
    if(!record)continue;
    const active=a.balls.filter(b=>b.sig.zone);
    if(active.length===2){
      const [l,r]=active.map(b=>b.sig.zone).sort((x,y)=>x.left-y.left);
      assert.deepEqual([l.left,l.right,r.left,r.right],[0,a.width/2,a.width/2,a.width]);
      assert.equal([l,r].filter(z=>inside(z,{x:a.width/2,y:0})).length,1);
      split++;
    }
    if(active.length)activeTicks++;
    for(const b of a.balls){
      const priv=[...a.objects,...a.sig.objects].filter(o=>o.owner===b);
      assert.ok(priv.length<=LIMITS.maxActiveObjectsPerOwner);
      assert.ok(priv.filter(o=>o.field).length<=3&&priv.filter(o=>!o.field).length<=6,
        seed+' '+a.tick+' '+priv.map(o=>o.kind+'/'+o.field));
      if(b.sig.domain&&a.tick===DOMAIN_TIMING.start)assert.ok(b.sig.zone);
      if(b.sig.zone)assert.ok(a.tick<b.sig.zone.until);
    }
    for(const e of a.tickEvents){
      if(!e.abilityId)continue;
      assert.ok(e.rootAttackId&&e.sourceId&&e.procDepth<=LIMITS.maxProcDepth);
      result.maxProc=Math.max(result.maxProc,e.procDepth);
      const row=eventById[e.abilityId]??={kinds:new Set(),damage:0};
      if(e.type==='signature-spawn'){
        assert.ok(e.objectId&&e.expires>e.from);
        row.kinds.add(e.kind);
      }
      if(e.type==='signature-warning')row.warning??=e.tick;
      if(e.type==='domain-warning')row.warning=e.tick;
      if(e.type==='domain-start')row.start=e.tick;
      if(e.type==='domain-end')row.end=e.tick;
      if(e.type==='hit'){
        row.damage+=e.damage;
        const sum=(roots.get(e.rootAttackId)??0)+e.damage;
        roots.set(e.rootAttackId,sum);result.maxSumRoundedDamagePerRoot=Math.max(result.maxSumRoundedDamagePerRoot,sum);
        const budget=e.abilityId.includes(':20:')?LIMITS.finisherDamage:e.domainId?LIMITS.domainDamage:LIMITS.maxDamagePerRoot;
        assert.ok(sum<=budget*a.index.get(e.sourceId).sig.damageScale+1);
      }
    }
  }
  const hashValue=hash.digest('hex');
  if(record){
    result.peakSnapshot=Math.max(result.peakSnapshot,peak);result.everyTick+=a.tick;
    assert.ok(peak<128*1024);
    result.pairs.push({p:p.classId,q:q.classId,seed,lv:p.level+1,side:p.awakeningPick,pattern:Object.values(p.augmentPicks).join(''),
      ticks:a.tick,winner:a.outcome.winnerId,reason:a.outcome.reason,activeTicks,split,peak,hash:hashValue});
    for(const [id,entry] of Object.entries(eventById)){
      const domain=id.includes(':domain:');
      if(!domain&&!id.includes(':20:'))continue;
      const dest=domain?result.domains:result.finishers;
      if(!dest[id]||dest[id].damage<entry.damage||(!dest[id].kinds.length&&entry.kinds.size))
        dest[id]={...entry,damage:+entry.damage.toFixed(1),kinds:[...entry.kinds],seed};
    }
  }
  return hashValue;
}
function paired(p,q,seed){
  const one=run(p,q,seed,true),two=run(p,q,seed,false);
  assert.equal(one,two);
}
for(const [i,id] of ids.entries()){
  paired(build('A',id,16,'abc','a'),build('B',id,16,'bca','b'),30000+i);
  for(const [j,pattern] of ['a','b','c'].entries()){
    const other=ids[(i+5+j)%ids.length];
    paired(build('A',id,20,pattern,j%2?'a':'b'),build('B',other,20,'bca',j%2?'b':'a'),31000+10*i+j);
  }
}
for(const id of Object.keys(result.domains)){
  if(result.domains[id].kinds.length)continue;
  const [,cls,,side]=id.split(':');
  for(let n=0;n<8&&!result.domains[id].kinds.length;n++)
    paired(build('A',cls,16,'bac',side),build('B','mace',12,'cab','a'),32000+10*ids.indexOf(cls)+n);
}
for(const id of Object.keys(result.finishers)){
  if(result.finishers[id].damage)continue;
  const [,cls,,side]=id.split(':');
  for(let n=0;n<8&&!result.finishers[id].damage;n++)
    paired(build('A',cls,20,side,'a'),build('B','mace',19,'cab','b'),34000+10*ids.indexOf(cls)+n);
}
result.missingDomains=Object.entries(result.domains).filter(([,v])=>!v.kinds.length||!v.end||!v.start||!v.warning);
result.missingFinishers=Object.entries(result.finishers).filter(([,v])=>!v.kinds.length||!v.damage||!(v.warning<=90));
console.log('matches',result.pairs.length,'ticks',result.everyTick,'peak',result.peakSnapshot,'missing',result.missingDomains,result.missingFinishers);
await mkdir('docs/evidence-v3.3',{recursive:true});
await writeFile('docs/evidence-v3.3/determinism.json',JSON.stringify(result,null,2)+'\n');
assert.deepEqual(result.missingDomains,[]);
assert.deepEqual(result.missingFinishers,[]);
assert.equal(Object.keys(result.domains).length,34);
assert.equal(Object.keys(result.finishers).length,51);

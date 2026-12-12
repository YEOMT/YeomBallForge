// Compare the merged v3.2 source archive with this tree. Same players,
// domains, input order and physical seeds for each pair of executions.
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const out='docs/evidence-v3.3/';
const levels=[5,9,15,16,19,20],patterns=['a','b','c','abc','bca','cab'];
const pct=(a,b)=>b?Math.round(10000*a/b)/100:null;
const round=x=>Math.round(100*x)/100;
const input=(id,job,level,d,z)=>({id,job,level,d,z});
const base=process.env.V33_BASE||'artifacts/v33-base';
async function engine(root){
  const load=f=>import(pathToFileURL(resolve(root,'packages/'+f+'.js')).href);
  const {createArena,stepArena,arenaSnapshot}=await load('sim/arena');
  const {SIGNATURE_CLASSES,SIGNATURE_META}=await load('content/signature-v3');
  const {signaturePreset}=await load('content/signature-build');
  return {createArena,stepArena,arenaSnapshot,roster:Object.keys(SIGNATURE_CLASSES),meta:SIGNATURE_META,signaturePreset};
}
function legacy(engine){
  return [['mace','crystal'],['crimson','seed'],['cue_master','scrap_mech'],['frost','bolt']].map(([p,q],i)=>{
    const seed=33400+i;
    const a=engine.createArena([p,q].map((classId,n)=>({classId,id:String(n),name:classId,level:n?18:19})),{seed,id:'v2'});
    const frames=createHash('sha256'),events=createHash('sha256');
    assert.ok(!a.sig);
    while(!a.done){
      engine.stepArena(a);
      events.update(JSON.stringify(a.tickEvents));
      frames.update(JSON.stringify(engine.arenaSnapshot(a)));
    }
    return {p,q,seed,tick:a.tick,winner:a.outcome.winnerId,events:events.digest('hex'),frames:frames.digest('hex')};
  });
}
function play(engine,{seed,first,p,q}){
  const build=({id,job,level,d,z})=>({...engine.signaturePreset(job,level-1,d,z),id,name:id});
  const a=engine.createArena((first==='p'?[p,q]:[q,p]).map(build),{id:'comparison',seed,outcomePolicy:'ranking'});
  const b=a.index.get('p');
  const casts=new Set();
  let body=0,signature=0,activated=0,domain=0,finisher=0,damage=0,positiveHits=0;
  while(!a.done){
    engine.stepArena(a);
    assert.ok(!a.eventOverflow&&a.tick<=2400);
    for(const e of a.tickEvents){
      if(e.sourceId!=='p')continue;
      if(e.type==='signature'&&e.kind==='augment'){activated++;casts.add(e.abilityId);}
      if(e.type==='signature'&&e.kind==='transcend')finisher++;
      if(e.type==='domain-start')domain++;
      if(e.type==='hit'&&e.damage>0){
        damage+=e.damage;positiveHits++;
        if(e.kind==='body')body+=e.damage;
        if(e.abilityId)signature+=e.damage;
      }
    }
  }
  assert.ok(a.outcome.winnerId&&a.balls.every(x=>Number.isFinite(x.hp+x.damage)));
  return {won:a.outcome.winnerId==='p',reason:a.outcome.reason,ticks:a.tick,activated,domain,finisher,
    distinct:casts.size,equipped:b.sig.picks.length,damage:round(damage),hits:positiveHits,body:round(body),signature:round(signature),
    maxHp:b.initialMaxHp,attack:round(b.atk),rawBody:round(b.atk*b.cl.bodyPower)};
}
function aggregate(rows){
  const n=rows.length;
  const sum=f=>rows.reduce((s,x)=>s+f(x),0);
  const wins=sum(x=>Number(x.won)),ko=sum(x=>Number(x.reason==='ko'));
  return {n,wins,winPct:pct(wins,n),ko,koPct:pct(ko,n),seconds:round(sum(x=>x.ticks)/n/60),
    augmentActivationPct:pct(sum(x=>x.distinct),sum(x=>x.equipped)),
    meanActivations:round(sum(x=>x.activated)/n),domains:sum(x=>Number(x.domain>0)),
    finishers:sum(x=>Number(x.finisher>0)),meanBodyDamage:round(sum(x=>x.body)/n),
    meanSignatureDamage:round(sum(x=>x.signature)/n)};
}
const before=await engine(base),after=await engine('.');
assert.equal(before.meta.combatVersion,'3.2.0');
assert.equal(after.meta.combatVersion,'3.3.0');
assert.deepEqual(before.roster,after.roster);
const ids=before.roster;
assert.equal(ids.length,17);
const report={scope:'For each group p is the tracked build. Display levels. Directions repeat over equipped slots. Damage is the sum of one-decimal hit events. Activation counts unique fired ordinary augment IDs divided by equipped IDs. No forced hits or adjusted winners.',
  base:'09906d5b4215c9a270e06344c36d4d91d1fa3168',before:before.meta,after:after.meta,
  legacy:{before:legacy(before),after:legacy(after)},groups:{},matches:[]};
assert.deepEqual(report.legacy.before,report.legacy.after);
for(const [left,right] of [...levels.map(level=>[level,level]),[20,19]]){
  const group=left+'v'+right,rows=[];
  // Six direction patterns per class, balanced starting sides. Add two
  // further opponent rotations for the separately tracked cross-level goal.
  for(let k=0;k<(left===right?1:3);k++)for(const [i,job] of ids.entries())for(const [j,d] of patterns.entries()){
    const first=(i+j+k)%2?'q':'p',seed=3300000+left*10000+right*1000+k*300+i*6+j;
    const p=input('p',job,left,d,first==='p'?'a':'b');
    const q=input('q',ids[(i+1+(j*3+k*5)%16)%17],right,patterns[(i+j+k)%6],first==='p'?'b':'a');
    const setup={seed,first,p,q};
    rows.push({...setup,before:play(before,setup),after:play(after,setup)});
  }
  const entries=(keys,select)=>Object.fromEntries(keys.map(key=>[key,summary(rows.filter(r=>select(r)===key))]));
  function summary(records){return {before:aggregate(records.map(r=>r.before)),after:aggregate(records.map(r=>r.after))};}
  report.groups[group]={...summary(rows),byClass:entries(ids,r=>r.p.job),byDirection:entries(patterns,r=>r.p.d)};
  report.matches.push(...rows);
  const g=report.groups[group];
  console.log(group,g.before.wins,g.after.wins,'of',g.after.n,'KO',g.before.ko,g.after.ko,'seconds',g.before.seconds,g.after.seconds);
}
assert.equal(report.matches.length,918);
assert.equal(new Set(report.matches.map(r=>r.seed)).size,report.matches.length);
await mkdir(out,{recursive:true});
await writeFile(out+'balance.json',JSON.stringify(report)+'\n');

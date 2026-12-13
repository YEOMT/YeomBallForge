// Reproduce the submitted schedule with the engine from a named, isolated source tree.
// node tools/clarity-duels.mjs <checkout> <label> [fixed|fresh|20|20fresh|20hold|20v19|15v19|mace|csv] [workers]
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {setPriority,constants} from 'node:os';

const [tree='.',label='final',mode='fixed',workers='4']=process.argv.slice(2);
const src=pathToFileURL(resolve(tree,'packages')+'/');
const load=file=>import(new URL(file+'.js',src));
const {SIGNATURE_CLASSES:classes,SIGNATURE_META}=await load('content/signature-v3');
const ids=Object.keys(classes);
const {interactionAllowed}=await load('sim/hero-contracts');
assert.equal(ids.length,17);
const out=process.env.DUEL_OUT||'artifacts/v34-results';
const subset=process.env.DUEL_JOB;
const data='docs/evidence-v3.4';
function series(mode){
 if(mode==='csv'){
   const [header,...rows]=readFileSync(process.env.DUEL_CSV,'utf8').trim().split(/\r?\n/);
   assert.equal(header,'lv,lv2,a,b,rep,swap,seed,p,q,d,e');
   return rows.map(line=>{
     const [lv,lv2,a,b,rep,swap,seed,p,q,d,e]=line.split(',');
     return {lv:+lv,lv2:+lv2,a,b,rep:+rep,swap:+swap,seed:+seed,p,q,d,e};
   });
 }
 const list=[];
 const versus=mode.includes('v');
 const levels=versus?[[+mode.split('v')[0],+mode.split('v')[1]]]:
   (mode==='20'||mode==='20fresh'||mode==='20hold')?[[20,20]]:mode==='mace'?[[15,15]]:[9,15,16,19].map(l=>[l,l]);
 const offsets={fixed:0,fresh:92783011,'20':52030000,'20fresh':183410080,'20hold':319091430,'20v19':13300000,'15v19':93000000,mace:1900322};
 assert.ok(Object.hasOwn(offsets,mode));
 for(const [lv,lv2] of levels)for(let rep=0;rep<(versus||mode==='mace'?1:4);rep++){
  for(let i=0;i<17;i++)for(let j=versus?0:i+1;j<17;j++){
   const a=ids[i],b=ids[j];
   if(mode==='mace'&&a!=='mace'&&b!=='mace')continue;
   let x=1234567+rep*153589+lv*509+17*i+j+offsets[mode];
   function random(){x=Math.imul(x^x>>>16,0x21f0aaad);x=Math.imul(x^x>>>15,0x735a2d97);x=x^x>>>15;return (x>>>0)/4294967296;}
   const pattern=()=>Array.from({length:lv===20?7:6},()=>'abc'[Math.floor(random()*3)]).join('');
   let p=pattern(),q=pattern();
   if(mode==='mace'){const fix=s=>s.slice(0,4)+'b'+s.slice(5);if(a==='mace')p=fix(p);else q=fix(q);}
   const d='ab'[(rep+((i+2*j)%2))%2],e='ab'[(Math.floor(rep/2)+((j+2*i)%2))%2];
   const seed=Math.floor(random()*4294967296);
   for(const swap of [0,1])list.push({lv,lv2,a,b,rep,swap,seed,p,q,d,e});
  }
 }
 return subset ? list.filter(({a,b})=>a===subset||b===subset) : list;
}
if(isMainThread){
 if(process.env.DUEL_REPLAY==='1')setPriority(0,constants.priority.PRIORITY_BELOW_NORMAL);
 mkdirSync(out,{recursive:true});mkdirSync(data,{recursive:true});
 const list=series(mode),start=performance.now(),results=new Array(list.length);
 if(mode==='20fresh'&&!subset){
  const previous=new Set(['fixed','fresh','20','20v19','15v19','mace'].flatMap(s=>series(s).map(m=>m.seed)));
  assert.equal(new Set(list.map(m=>m.seed)).size,544);
  assert.ok(list.every(m=>!previous.has(m.seed)),'fresh Lv.20 seed overlap');
 }
 const n=+workers;
 const job=async index=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:index,argv:[tree,label,mode,workers]});
  let cursor=index;
  worker.on('message',rec=>{results[cursor]=rec;cursor+=n;});
  await new Promise((ok,no)=>{worker.on('error',no);worker.on('exit',code=>code?no(Error('worker '+code)):ok());});
 };
 await Promise.all(Array.from({length:n},(_,i)=>job(i)));
 assert.equal(results.filter(Boolean).length,list.length);
 const hash=createHash('sha256');
 const csv=['lv,lv2,a,b,rep,swap,seed,p,q,d,e,winner,ko,ticks,gap,first,hits,body,wall,events'];
 for(const [i,r] of results.entries()){
  const m=list[i];csv.push([...Object.values(m),r.winner,r.ko,r.ticks,r.gap,r.first,r.hits,r.body,r.wall,r.events].join(','));
  hash.update(r.digest);
 }
 const digest=hash.digest('hex');
 const target=out+'/'+(label==='aux'?'orbit':label);
 writeFileSync(target+'.csv',csv.join('\n')+'\n');
 writeFileSync(target+'.json',JSON.stringify({info:{label,mode,digest,...SIGNATURE_META},results}));
 console.log(label,mode,results.length,'KO',results.reduce((a,b)=>a+b.ko,0),'seconds',Math.round((performance.now()-start)/1000),digest);
} else {
 const {signaturePreset}=await load('content/signature-build');
 const {attackName}=await load('sim/attack-names');
 const {createArena,stepArena}=await load('sim/arena');
 const replay=process.env.DUEL_REPLAY==='1'?await import('./live-duels-replay.mjs'):null;
 const list=series(mode);
 for(let i=workerData;i<list.length;i+=Number(workers)){
  const {a,b,p,q,d,e,lv,lv2,seed,swap}=list[i];
  const builds=[{id:'p',name:'p',...signaturePreset(a,lv-1,p,d)},{id:'q',name:'q',...signaturePreset(b,lv2-1,q,e)}];
  if(swap)builds.reverse();
  const arena=createArena(builds,{id:'augQA',seed,outcomePolicy:'ranking'});
  const record=replay?.track(arena,builds,seed,SIGNATURE_META);
  const expectedSide=label==='base232'?232:SIGNATURE_META.abilityRevision>=7?244:240;
   assert.equal(arena.width,expectedSide);assert.equal(arena.height,arena.width);
  const stat=Object.fromEntries(builds.map(b=>[b.id,{job:b.classId,level:b.level+1,picks:b.augmentPicks,domain:b.awakeningPick,opened:0,hp:b.maxHp,attacks:{},fired:{},absorb:{},heal:{},chains:{},contacts:0,gate:0,after:0,groups:{}}]));
  const log=createHash('sha256');
  let last=0,gap=0,first=0,hits=0,wall=0,body=0,events=0;
  const plus=(o,k,v=1)=>o[k]=(o[k]||0)+v;
  const gate=new Map(),armed=new Set(),noMark=new Set();
  const warnings=new Map(),previews=new Map();
  let ultimateHits=0,unwarned=0;
  arena.sig.monitor=(who,key,metric,n)=>{
    const x=stat[who];
    if(metric==='blocked')plus(x.absorb,key,n);
    if(['effectiveDistance','velocityChange','control','knockback'].includes(metric))plus(x.movement??={},key,n);
  };
  while(!arena.done){
   stepArena(arena);
   record?.tick();
   if(arena.eventOverflow||arena.tick>2400)throw Error('arena budget '+i);
   // Live legacy objects store the owner, unlike snapshot objects (ownerId).
   // Count also a shot that spawned and reflected within the same tick.
   for(const o of arena.objects)if(!o.field&&interactionAllowed('reflect',o)&&stat[o.owner?.id])stat[o.owner.id].reflectable=true;
   for(const h of arena.tickEvents){
    events++;
    const k=h.abilityId||h.domainId||h.kind,owner=stat[h.sourceId],t=h.tick;
    if(h.abilityId?.includes(':20:')){
      const root=h.rootAttackId;
      if(h.type==='signature-warning')warnings.set(root,h.from);
      if(h.type==='signature-spawn'&&h.from>t){
        const key=root+'|signature-'+h.kind;
        if(!previews.has(key))previews.set(key,h.from);
      }
      if(h.type==='hit'&&h.damage>0){
        ultimateHits++;
        if(!(warnings.get(root)<=t&&previews.get(root+'|'+h.kind)<=t))unwarned++;
      }
    }
    if(h.type==='hit'&&h.damage>0){
     first||=t;gap=Math.max(gap,t-last);last=t;hits++;
     log.update([t,h.sourceId,h.targetId,h.kind,h.damage].join('/')+';');
     if(owner&&h.sourceId!==h.targetId&&attackName(h,builds)==='기타 피해'){
       plus(owner.unknown??={},(h.abilityId||h.domainId||'')+'/'+h.kind);
     }
     if(h.kind==='body')body++;
     if(h.kind==='wallslam')wall+=h.damage;
    }
    if(!owner)continue;
    if(h.type==='domain-start')owner.opened=1;
    if(h.type==='domain-end')owner.close=h.reason;
    if(h.type==='skill'&&h.kind==='dash')plus(owner.fired,'dash');
    if(h.type==='hit'&&h.damage>0&&h.kind==='wallslam'&&!h.abilityId)owner.slamTick??=t;
    if(h.type==='hit'&&h.damage>0&&h.abilityId?.includes(':20:')){
      const wave=(owner.waves??={})[h.kind]??={n:0,sum:0};
      wave.n++;wave.sum+=h.damage;
    }
    if(h.type==='signature'&&(h.kind==='augment'||h.kind==='transcend')){
      plus(owner.fired,k);
      if(h.chain?.length||h.chain===true||h.chain>1)plus(owner.chains,k);
      if(k==='v3:summoner:15:b'){
        if(!arena.sig.objects.some(o=>o.ownerId===h.sourceId&&o.kind==='scent'&&!o.retired)){
          noMark.add(h.rootAttackId);owner.unmarked=(owner.unmarked||0)+1;
        }
      }
    }
    // Count only the assigned, damaging exit follow-up, excluding entry traps and movement.
    if(h.type==='signature-spawn'&&['exit','breach','aftergate','reentry'].includes(h.kind)&&owner.job==='portal'){
      if(!gate.has(h.rootAttackId)){owner.gate++;gate.set(h.rootAttackId,{t,hit:false});}
    }
    if(owner.job==='crimson'&&h.type==='wall'&&!armed.has(h.sourceId)){
      armed.add(h.sourceId);owner.charges=(owner.charges||0)+1;
    }
    if(h.type==='heal')plus(owner.heal,k,h.healing||h.amount||0);
    if(h.type!=='hit'||!(h.damage>0))continue;
    const rec=owner.attacks[k]??={n:0,sum:0};
    rec.n++;rec.sum+=h.damage;
    if(h.kind==='mace')owner.contacts++;
    if(h.kind==='blaze'&&armed.delete(h.sourceId))owner.chargedHits=(owner.chargedHits||0)+1;
    if(h.reflected){
      owner.reflectDamage=(owner.reflectDamage||0)+h.damage;
      if(stat[h.creatorId])stat[h.creatorId].reflectable=true;
    }
    if(noMark.has(h.rootAttackId))owner.unmarkedDamage=(owner.unmarkedDamage||0)+h.damage;
    const exit=gate.get(h.rootAttackId);
    if(exit&&!exit.hit&&t-exit.t<=15){owner.after++;exit.hit=true;}
    if(h.rootAttackId)plus(owner.groups,k+'|'+h.rootAttackId);
   }
  }
  const winner=arena.outcome.winnerId;
  assert.ok(!arena.outcome.draw&&['p','q'].includes(winner));
  for(const x of Object.values(stat)){
    const repeated={};
    for(const [key,count] of Object.entries(x.groups))if(count>1)plus(repeated,key.split('|')[0],count-1);
    x.groups=repeated;
  }
  log.update([winner,arena.outcome.reason,arena.tick].join('/'));
  parentPort.postMessage({winner:winner==='p'?a:b,side:winner,ko:+(arena.outcome.reason==='ko'),ticks:arena.tick,
    gap:Math.max(gap,arena.tick-last),first,hits,body,wall,events,stat,digest:log.digest('hex'),
    reason:arena.outcome.reason,ultimateHits,unwarned,replayBytes:record?.finish()});
 }
}

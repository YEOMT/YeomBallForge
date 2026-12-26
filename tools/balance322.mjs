// node tools/balance322.mjs <directory> [workers] [smoke|golden|focus] [class-ids]
// Compare the shipped damage path with one variable removed. No game code or
// player inputs are modified on disk. Ctrl and live share seed, build and seat.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {Worker, isMainThread, parentPort} from 'node:worker_threads';
import {mkdirSync,writeFileSync} from 'node:fs';

let disabled=false;
const path=new URL('../packages/content/classes.js',import.meta.url).href;
const hook=registerHooks({load(url,context,next){
  const result=next(url,context);
  if(url!==path)return result;
  const src=String(result.source),pattern=/export function advantage\([^)]*\)\s*\{/;
  assert.match(src,pattern);
  return {...result,source:src.replace(pattern,'$& if(arguments[2] && globalThis.__elementStudyOff()) return 1;')};
}});
globalThis.__elementStudyOff=()=>disabled;
const {createArena,stepArena}=await import('../packages/sim/arena.js');
const {signaturePreset}=await import('../packages/content/signature-build.js');
const {SIGNATURE_CLASSES,SIGNATURE_VERSION}=await import('../packages/content/signature-v3.js');
const {advantage}=await import('../packages/content/classes.js');
const {signatureElement,signatureBonus}=await import('../packages/content/signature-elements.js');
hook.deregister();
assert.equal(SIGNATURE_VERSION,'3.22.0');
const ids=Object.keys(SIGNATURE_CLASSES), levels=[20,10,16,23];
assert.equal(ids.length,50);
const patterns=['aaaaaaa','bbbbbbb','ccccccc','abcabca','cbabacb','bcaabcc'];
const e=id=>signatureElement(id);
const prior={sig_slot:'machine',gomu_pirate:'wind',sig_rail:'lightning',sig_rebound:'fire',sig_judge:'light'};
const proposed=id=>prior[id]??e(id);
const boost=(a,b)=>signatureBonus(e(a),e(b))===1.06;
disabled=true;
assert.equal(advantage('fire','nature',true),1);
disabled=false;
for(const id of ids)for(const foe of ids)assert.equal(advantage(e(id),e(foe),true),boost(id,foe)?1.06:1);
assert.equal(e('sig_slot'),'neutral');assert.equal(e('gomu_pirate'),'neutral');

function duels(){
  const pairs=ids.flatMap(x=>ids.filter(y=>signatureBonus(proposed(x),proposed(y))>1).map(y=>[x,y]));
  assert.equal(pairs.length,194);
  for(const x of ids)for(const y of ids)if(boost(x,y)&&signatureBonus(proposed(x),proposed(y))===1)pairs.push([x,y]);
  assert.equal(pairs.filter(([x,y])=>boost(x,y)).length,159);
  return levels.flatMap(l=>pairs.flatMap(([x,y],i)=>patterns.map((_,k)=>({
    seed:32200000+l*10000+10*i+k,l,kind:!boost(x,y)?'excluded':signatureBonus(proposed(x),proposed(y))>1?'kept':'added',team:[x,y],lane:(i+k)%6
  }))));
}

// Six cohorts with 60 distinct pairs of teams each. Alternate ordinary DUO
// and black/white matches inside each cohort. Team mirrors are separate runs.
function duos(){
  let s=132273;
  const pick=xs=>xs[Math.floor(((s=(Math.imul(1664525,s)+1013904223)>>>0)/4294967296)*xs.length)];
  const seen=new Set(),jobs=[];
  const neutral=ids.filter(x=>e(x)==='neutral');
  for(const group of ['sweep','one','offset','neutral','twins','varied']){
    for(let i=0,attempts=0;i<60;){
      if(++attempts>200000)throw Error(group);
      const member=()=>pick(group==='neutral'?neutral:ids);
      let a=member(),b=member(),c=member(),d=member();
      if(group==='twins')b=a;
      if(group==='sweep'){
        if(e(a)==='neutral')continue;
        b=pick(ids.filter(x=>e(x)===e(a)));
        c=pick(ids.filter(x=>boost(a,x)));
        d=pick(ids.filter(x=>boost(a,x)));
      }
      if(new Set([a,b,c,d]).size!==(group==='twins'?3:4))continue;
      const key=[[a,b].sort().join('+'),[c,d].sort().join('+')].sort().join('/');
      if(seen.has(key))continue;
      const edges=(x,y,u,v)=>Number(boost(x,u))+boost(x,v)+boost(y,u)+boost(y,v);
      const ab=edges(a,b,c,d),ba=edges(c,d,a,b);
      if(group==='one'&&(ab!==1||ba!==0))continue;
      if(group==='offset'&&(ab===0||ab!==ba))continue;
      seen.add(key);
      jobs.push({seed:32300000+jobs.length,l:20,kind:group,team:[a,b,c,d],lane:i%6,bw:i%2});
      i++;
    }
  }
  return jobs;
}
// No ordinary favored match can contain the neutral football. Exercise its
// special win separately, without diluting the favored win denominator.
function golden(){
  return ids.filter(id=>id!=='sig_golden').flatMap((id,i)=>[0,1].map(k=>({
    seed:32600000+i*2+k,l:20,kind:'golden',team:['sig_golden',id],lane:(i+3*k)%6
  })));
}
function trial({seed,l,kind,team,lane,bw},flip,off){
  disabled=off;
  const duo=team.length===4;
  const players=team.map((id,i)=>{
    const k=(lane+i)%6;
    const p=signaturePreset(id,Math.min(l-1,19),patterns[k],'ab'[k%2],Math.max(l-20,0),l===23?'abc'[k%3]:null);
    if(p.element!==e(id))throw Error('element '+id);
    return {...p,id:'p'+i,name:'공'};
  });
  if(flip)players.push(...players.splice(0,players.length/2));
  const a=createArena(players,{id:'study',seed,mode:duo?'duo':'duel',duoParty:duo&&!bw,outcomePolicy:'ranking',limitTicks:2400});
  const measure={body:0,skill:0,skillHits:0};
  a.traceHit317=(h,amount)=>{
    const b=h.source;
    if(!b||b===h.target||amount<=0)return;
    if(duo&&b.teamId===h.target.teamId)throw Error('Friendly fire '+seed);
    if(duo||b.id!=='p0')return;
    const fraction=h.signatureBody?Math.min(1,(h.signatureDirect??0)/(b.atk*h.power||1)):h.channel==='body'||h.kind==='body'?0:1;
    measure.skill+=fraction*amount;
    measure.body+=(1-fraction)*amount;
    if(fraction>0)measure.skillHits++;
  };
  let short=0;
  while(!a.done){
    stepArena(a);
    if(duo&&!short&&a.balls.filter(b=>b.alive).length===3)short=a.tick;
    if(a.tick>2400||a.eventOverflow)throw Error('overflow '+seed);
  }
  if(!a.outcome.winnerId||!a.balls.every(b=>[b.hp,b.x,b.y,b.vx,b.vy].every(Number.isFinite)&&b.element===e(b.classId)))
    throw Error('invalid '+seed);
  const p=a.balls.find(b=>b.id==='p0'),win=+(duo?p.teamId===a.outcome.winnerTeamId:p.id===a.outcome.winnerId);
  return {win,tick:a.tick,reason:a.outcome.reason,short,comeback:Number(!!a.outcome.comeback),
    out:duo?a.balls.reduce((n,b)=>n+(b.goalEliminations||0),0):0,...measure};
}
function compare(job){
  return [0,1].map(flip=>{
    const off=trial(job,flip,true),on=trial(job,flip,false);
    if(['neutral','excluded','golden'].includes(job.kind))assert.deepEqual(off,on);
    return {...job,flip,off,on};
  });
}
if(!isMainThread){
  parentPort.on('message',batch=>parentPort.postMessage(batch.flatMap(compare)));
}else{
  const [out='docs/evidence-v3.22.0/balance',workers='8',mode='all',filter='']=process.argv.slice(2);
  const count=Number(workers);
  assert.ok(Number.isInteger(count)&&count>=1&&count<=16);
  assert.ok(['all','smoke','golden','focus'].includes(mode));
  const jobs=[...duels(),...duos()];
  const wanted=filter.split(',');
  if(mode==='focus')assert.ok(wanted.every(id=>ids.includes(id)));
  const list=mode==='focus'?[...jobs,...golden()].filter(j=>j.team.some(id=>wanted.includes(id))):
    mode==='golden'?golden():mode==='all'?jobs:jobs.filter((v,i)=>i%105===0||v.team.length===4&&i%60===1);
  const rows=[];
  mkdirSync(out,{recursive:true});
  let cursor=0,last=0;
  const start=Date.now();
  console.log(list.length*4,'matches',count,'workers');
  await Promise.all(Array.from({length:count},()=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url));
    function next(){
      if(cursor>=list.length){w.terminate().then(resolve,reject);return;}
      const batch=list.slice(cursor,cursor+4);
      cursor+=batch.length;
      w.postMessage(batch);
    }
    w.on('error',reject);
    w.on('message',result=>{
      rows.push(...result);
      if(rows.length-last>=200){
        last=rows.length;
        console.log(rows.length*2,'matches in',Math.round((Date.now()-start)/1000),'seconds');
      }
      next();
    });
    next();
  })));
  assert.equal(rows.length,2*list.length);
  rows.sort((a,b)=>a.seed-b.seed||a.flip-b.flip);
  const csv=(file,data)=>writeFileSync(out+'/'+file,data.map(row=>row.join(',')).join('\n')+'\n');
  const fields=Object.keys(rows[0].on);
  csv(mode==='focus'?'focus.csv':mode==='golden'?'golden.csv':'results.csv',[
    ['level','seed','flip','lane','cohort','black_white','a','b','c','d',...['off','on'].flatMap(k=>fields.map(f=>k+'_'+f))],
    ...rows.map(r=>[r.l,r.seed,r.flip,r.lane,r.kind,r.bw||0,...r.team,...(r.team.length===2?['','']:[]),
      ...[r.off,r.on].flatMap(x=>fields.map(f=>Math.round(x[f])===x[f]||typeof x[f]==='string'?x[f]:x[f].toFixed(3)))])
  ]);
  console.log(rows.length*2,'finished in',Math.round((Date.now()-start)/1000),'seconds');
}

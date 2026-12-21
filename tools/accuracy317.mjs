// Additional event-level audit. A defence or transformation may have no attack id.
// In those cases separately count games where its follow-up actually landed.
import {strict as assert} from 'node:assert';
import {readFileSync,writeFileSync} from 'node:fs';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {resolveCast} from '../packages/sim/attack-names.js';
import {ids,builds,swap} from './fixtures317.mjs';

// key = skill event, value = actual attack kind(s). null means use general casts.
// Some effects modify the body itself. Use a confirmed success cue in that case.
const specific={
  17:['brawler-start','brawler-fist'],18:['taichi-release','taichi-counter'],
  19:['rail-launch','rail-ram',true],20:['start','body',true],
  21:['punch-ready','punch-contact',true],22:['balloon-contact','balloon-contact'],
  23:['grab-start','grab-release'],24:['steelball-release','steelball-impact'],
  25:['fang-warning','fang-impact'],26:['bomb311-attach','bomb311-blast'],
  27:['current311-launch','current311-back'],28:['dice311-release','dice311-flurry dice311-shock dice311-slam'],
  29:['mason311-installed','mason311-impact'],30:['pendulum-max','pendulum-smash',true],
  31:['spore311-cloud','spore311-dot'],32:['shadow-fuse','fusion',true],
  33:['pantry-complete','pantry-smash',true],34:['scope-preview','scope-shot'],35:['heat-bounce','heat-release',true],
  36:['fencing-miss fencing-touch','fencing-thrust',true],37:['eclosion-open','large',true],
  38:['polarity-switch','polarity-cross',true],39:['paint-install','paint-print',true],
  40:['potential-warning','potential-discharge',true],41:['meteor-start','meteor-front',true],
  42:['heavyAt','daesong-heavy',true],43:['slot-paid','slot-flare slot-reward',true],
  44:['golden-shot golden-touch','golden-goal']
};
const success=new Set(['pantry-smash','heat-release','pendulum-smash']);
function inspect(job,flip,stats){
  const team=builds(job),a=createArena(flip?swap(team):team,{seed:job.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const track=new Map(a.balls.map(b=>{
    const i=ids.indexOf(b.classId),[open,paid,separate]=specific[i]??[];
    const v={i,b,casts:new Set(),hits:new Set(),open:open?.split(' '),paid:paid?.split(' '),separate};
    if(open==='start')v.casts.add('entry');
    return [b.id,v];
  }));
  a.traceHit317=(h,n)=>{
    const v=track.get(h.source?.id);
    if(n>0&&v?.i===32&&h.kind==='body'&&v.b.sig.state.shadow?.state==='fusion')v.hits.add(a.tick);
  };
  while(!a.done){
    stepArena(a);
    for(const v of track.values())if(v.i===42&&v.b.sig.state.v315.heavyAt===a.tick)v.casts.add(a.tick);
    for(const e of a.tickEvents){
      const v=track.get(e.sourceId);
      if(!v)continue;
      const key=v.separate?a.tick:e.rootAttackId;
      if(key==null)continue;
      if(!v.open){
        if(e.type==='hit'){
          if(e.damage>0&&e.kind!=='body')v.hits.add(key);
        }else if(resolveCast(e,team)||['shot','field'].includes(e.type))v.casts.add(key);
      }else if(e.type==='skill'){
        if(v.open.includes(e.kind))v.casts.add(key);
        if(v.i===44&&e.kind==='golden-goal')v.hits.add(key);
        if((success.has(e.kind)&&v.paid.includes(e.kind))||
           (v.i===37&&e.kind==='eclosion-graze'&&e.large))v.hits.add(a.tick);
      }else if(v.i!==44&&e.type==='hit'&&e.damage>0&&v.paid.includes(e.kind)&&(!v.separate||v.casts.size))v.hits.add(key);
    }
  }
  assert.ok(a.outcome?.winnerId&&!a.eventOverflow);
  for(const v of track.values()){
    const s=stats[v.i],n=v.casts.size;
    const h=v.separate?v.hits.size:[...v.casts].filter(k=>v.hits.has(k)).length;
    s[0]++;s[1]+=n>0;s[2]+=n>0&&h>0;s[3]+=n;s[4]+=h;
  }
}
if(!isMainThread){
  const stats=ids.map(()=>[0,0,0,0,0]);
  for(let i=workerData;i<45;i+=7)for(let l=0;l<4;l++)for(let k=0;k<6;k++){
    const y=(i+1+((6*l+k)*7)%44)%45;
    const job={L:[10,16,20,23][l],seed:331700000+i*1000+l*10+k,p:[[i,k],[y,(k+1+l)%6]]};
    for(const flip of [false,true])inspect(job,flip,stats);
  }
  parentPort.postMessage(stats);
}else{
  const names=new Map(readFileSync(new URL('../docs/evidence-v3.17.0/Ball_Matrix_45.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(l=>l.split(',').slice(1,3).reverse()));
  const jobs=Array.from({length:7},(_,i)=>new Promise((ok,fail)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:i});
    w.once('message',ok);w.on('error',fail);
  }));
  const result=await Promise.all(jobs);
  const pct=(a,b)=>b?(100*a/b).toFixed(2):'';
  const data=['공,관찰 시작,적중·성공 지표,경기 수,발동 경기,발동 경기 %,성공 경기,발동 경기 중 성공 %,공격 ID,적중 ID,동일 공격 ID 적중 %'];
  for(const [i,id] of ids.entries()){
    const [n,casts,hits,total,hit]=[0,1,2,3,4].map(j=>result.reduce((s,m)=>s+m[i][j],0));
    const [cue='공개 기술',paid='몸통 외 피해',indirect]=specific[i]??[];
    assert.equal(n,96);
    const row=[names.get(id),cue,paid,n,casts,pct(casts,n),hits,pct(hits,casts),...(indirect?['','','']:[total,hit,pct(hit,total)])];
    data.push(row.join(','));
    assert.ok(hit&&total&&(!indirect?hit<=total:true),row.join(','));
  }
  writeFileSync(process.argv[2]??'docs/evidence-v3.17.0/accuracy.csv','\ufeff'+data.join('\n')+'\n');
  console.log('2160 games, 96 appearances per class');
}

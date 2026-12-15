// Paired probes. Every row uses both seats, identical enemy order, builds
// and seeds. Run against isolated source directories, never a live room.
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
const base='artifacts/v393/',dir='docs/evidence-v3.9.3/';
const patterns=['a','b','c','abc','bca','cab','acb','bac'];
const enemies=Object.keys(SIGNATURE_CLASSES);
const tasks=[],cols=['variant','job','lv','lane','games','winPct','koPct','seconds','dmg','skill','body','incoming',
  'ults','ultRoots','ultLoss','windows','secondsArmored','pushDenied','pushAccepted','headingDelta','touches','walls',
  'oneSecKo','starts','shots','returns','strikes','budgetD','ultBudgetD','peakD','hp','maxEvents'];
if(isMainThread){
  const cfg=JSON.parse(readFileSync(dir+process.argv[2]+'.json'));
  cfg.snapshot=process.argv[2];
  for(const v of cfg.versions)for(const [job,levels] of Object.entries(cfg.jobs))
    for(const lv of levels)tasks.push({job,lv,v});
  const cursor=new SharedArrayBuffer(4),out=[];
  await Promise.all(Array.from({length:Math.min(cfg.workers??7,tasks.length)},()=>new Promise((res,rej)=>{
    const th=new Worker(new URL(import.meta.url),{workerData:{cfg,cursor,tasks}});
    th.on('message',rows=>out.push(...rows)).on('error',rej).on('exit',code=>code?rej(Error('worker '+code)):res());
  })));
  out.sort((a,b)=>a.job.localeCompare(b.job)||a.lv-b.lv||a.variant.localeCompare(b.variant)||a.lane.localeCompare(b.lane));
  writeFileSync(dir+process.argv[2]+'.csv',[cols.join(','),...out.map(row=>cols.map(k=>row[k]).join(','))].join('\n')+'\n');
  for(const r of out.filter(r=>r.lane==='all'))console.log(r.job,r.lv,r.variant,r.winPct,r.skill,r.ultLoss,r.secondsArmored);
}else{
  const {cfg,cursor,tasks}=workerData;
  for(;;){
    const task=tasks[Atomics.add(new Int32Array(cursor),0,1)];
    if(!task)break;
    const {job,lv,v}=task;
    const target=cfg.snapshot;
    const version=v!=='current'?v:target==='S2-selected'?'S2':v;
    const root=pathToFileURL(resolve(version==='current'?'.':base+version)).href;
    const {signaturePreset}=await import(root+'/packages/content/signature-build.js');
    const {createArena,stepArena}=await import(root+'/packages/sim/arena.js');
    const by={};
    const arm=(job,p,seat)=>({...signaturePreset(job,Math.min(lv-1,19),patterns[p%8],p%2?'a':'b',Math.max(0,lv-20)),id:String(seat),name:job});
    for(const opp of cfg.opponents??enemies)if(opp!==job)for(let i=0;i<cfg.seeds;i++)for(const side of [0,1]){
      const first=cfg.matrixOrder&&enemies.indexOf(job)<enemies.indexOf(opp);
      const team=[arm(opp,first?i+3:i,side),arm(job,first?i:i+3,1-side)];
      const a=createArena(side?team.reverse():team,{seed:cfg.start+i});
      const b=a.index.get(String(1-side)),lane=lv>=20?b.sig.public.augmentPicks[20]:'-';
      const t=Object.fromEntries(cols.map(k=>[k,0]));
      const D=b.atk*b.cl.bodyPower,paid=new Set(),roots=new Set();
      t.hp=b.maxHp;
      a.traceArmor=(o,k,d)=>{
        if(o!==b)return;
        if(k==='incoming')t.incoming+=d.damage;
        if(k==='rejectedEnemyKick')t.pushDenied++;
        if(k==='acceptedEnemyKick')t.pushAccepted++;
        if(k==='motorHeadingDeltaByEnemy')t.headingDelta+=d.delta;
        if(k==='start')t.windows++;
        if(k==='collision')t.touches++;
        if(k==='wall')t.walls++;
      };
      a.traceContactDamage=d=>{
        if(d.source!==b.id||!d.skillAllocated)return;
        const boost=d.abilityId?.includes(':20:');
        if(!roots.has(d.id)){
          roots.add(d.id);t.budgetD+=d.skillAllocated/D;t.peakD=Math.max(t.peakD,d.skillAllocated/D);
          if(boost)t.ultBudgetD+=d.skillAllocated/D;
        }
        assert.ok(d.skillSpent<=d.skillAllocated+.00001&&d.used<=d.limit+.00001);
      };
      while(!a.done){
        stepArena(a);
        if(b.armor)t.secondsArmored+=1/60;
        assert.ok(!a.eventOverflow&&a.tick<=2400&&Number.isFinite(b.x+b.y+b.hp+b.vx+b.vy));
        t.maxEvents=Math.max(t.maxEvents,a.tickEvents.length);
        for(const e of a.tickEvents){
          if(e.sourceId!==b.id)continue;
          if(e.type==='signature'&&e.kind==='transcend')t.ults++;
          if(e.type==='skill'&&['brawler-start','rail-slide','punch-contact','taichi-store'].includes(e.kind))t.starts++;
          if(e.kind==='rail-launch')t.shots++;
          if(e.kind==='taichi-release')t.returns++;
          if(e.type!=='hit'||e.damage<=0)continue;
          t.dmg+=e.damage;
          if(e.kind==='body')t.body+=e.damage;
          else{
            t.skill+=e.damage;t.strikes++;
            if(e.abilityId?.includes(':20:')){t.ultLoss+=e.damage;paid.add(e.rootAttackId);}
          }
        }
      }
      t.games=1;t.ultRoots=paid.size;t.seconds=a.tick/60;
      t.winPct=a.outcome.winnerId===b.id?100:0;
      t.koPct=a.balls.some(x=>x.hp<=0)?100:0;
      t.oneSecKo=+(a.tick<=60&&t.koPct===100);
      for(const k of new Set(['all',lane])){
        if(k==='-')continue;
        const dest=by[k]??=Object.fromEntries(cols.map(k=>[k,0]));
        for(const key of cols)dest[key]=['peakD','maxEvents'].includes(key)?Math.max(dest[key],t[key]):dest[key]+t[key];
      }
    }
    for(const [lane,row] of Object.entries(by)){
      for(const k of ['winPct','koPct','seconds','hp','secondsArmored','dmg','skill','body','incoming','ultLoss','ultBudgetD','budgetD'])
        row[k]=+(row[k]/row.games).toFixed(4);
      row.peakD=+row.peakD.toFixed(4);
      Object.assign(row,{job,lv,variant:v,lane});
    }
    parentPort.postMessage(Object.values(by));
  }
}

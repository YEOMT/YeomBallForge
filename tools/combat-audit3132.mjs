// Offline mirror of replay3132. Instrument the imported simulator only in these workers.
import {registerHooks} from 'node:module';
import {Worker,isMainThread,workerData} from 'node:worker_threads';
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const mode=process.argv[2]||workerData?.mode||'after', trial=mode.startsWith('trial');
const independent=mode==='independent'||mode==='trialAlt',before=mode==='before';
const prefix=before?'../artifacts/v3132/base/':'../';
const path=trial?'artifacts/v3132':'docs/evidence-v3.13.2';
const head='level,x,y,i,seed,reverse,winner,ticks';
const metrics='hp contactCount opportunities releases paid body skill wall dot reflect blocked healing capLoss punch speed distance samples reached slam combo rail launched full ram fullRam apex precise phi charges six guard saved fusion fusionHits summoned summonHits infinity'.split(' ');
const row=()=>Object.fromEntries(metrics.map(k=>[k,0]));
if(isMainThread){
  mkdirSync(path,{recursive:true});
  const blocks=await Promise.all(Array.from({length:6},(_,k)=>new Promise((ok,fail)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{mode,k},argv:[mode]});
    w.on('message',ok);w.on('error',fail);
    w.on('exit',n=>{if(n)fail(new Error(String(n)))});
  })));
  const raw=blocks.flat();
  const csv=[head,...raw.map(r=>r.slice(0,8).join(','))].join('\n')+'\n';
  if(before)assert.ok(csv.trim()===readFileSync(path+'/before.csv','utf8').replaceAll('\r','').trim(),'baseline drift');
  else writeFileSync(path+'/'+mode+'.csv',csv);
  const fields='buildX,buildY,ms,snapshot,'+metrics.map(m=>'x_'+m)+','+metrics.map(m=>'y_'+m);
  writeFileSync(path+'/'+mode+'.metrics.csv.gz',gzipSync(fields+'\n'+raw.map(r=>r.slice(8).join(',')).join('\n')+'\n',{level:9}));
  let p=raw.map(r=>r[10]).sort((a,b)=>a-b);
  console.log(mode,raw.length,'ms p50/p95',p[p.length>>1],p[Math.floor(p.length*.95)]);
}else{
  registerHooks({load(url,context,next){
    const result=next(url,context);
    if(!url.endsWith('/packages/sim/arena.js'))return result;
    const s=result.source.toString()
      .replace('if(h.signatureRoot&&!split){','const preLimit=raw; if(h.signatureRoot&&!split){')
      .replace('const guarded=a.sig?', 'a.balance?.(h,Math.max(0,requested-basis)+Math.max(0,preLimit-raw),basis);const guarded=a.sig?')
      .replace('const heavy=HEAVY_HITS.has(h.kind);','a.paid?.(h,amount); const heavy=HEAVY_HITS.has(h.kind);');
    assert.ok(s.includes('a.balance?.')&&s.includes('a.paid?.'));
    return {...result,source:s};
  }});
  const {SIGNATURE_CLASSES}=await import(prefix+'packages/content/signature-v3.js');
  const {signaturePreset}=await import(prefix+'packages/content/signature-build.js');
  const {createArena,stepArena,arenaSnapshot}=await import(prefix+'packages/sim/arena.js');
  const ids=Object.keys(SIGNATURE_CLASSES),raw=[];
  const patterns=['abcabc','bcabca','cabcab','aaaaaa','bbbbbb','cccccc'];
  function match(p,seed){
    const a=createArena(p,{id:'audit',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
    let pending,bytes=0,totalSamples=0;
    const m={},byId={};
    for(const b of a.balls){
      byId[b.id]=b;
      const d=m[b.id]=row();
      d.hp=b.maxHp;
    }
    a.balance=(h,loss,basis)=>{
      if(!h.source)return;
      m[h.source.id].capLoss+=loss;
      h.bodyRatio=h.signatureBody&&basis?Math.max(0,1-(h.signatureDirect??0)/basis):Number(h.kind==='body');
    };
    a.paid=(h,amount)=>{
      if(!h.source)return;
      const d=m[h.source.id],k=h.kind;
      d.opportunities++;
      m[h.target.id].blocked+=h.blocked||0;
      if(!amount)return;
      d.paid++;
      if(k==='wallslam'||h.wallContact)d.wall+=amount;
      else if(['burn','poison','residualheat','spore311-dot'].includes(k))d.dot+=amount;
      else if(h.projectile?.reflected||/reflect/.test(k))d.reflect+=amount;
      else {d.body+=amount*h.bodyRatio;d.skill+=amount*(1-h.bodyRatio)}
      if(h.projectile?.summon)d.summonHits++;
      if(k==='body'&&h.source.sig.state.shadow?.state==='fusion')d.fusionHits++;
      if(k==='brawler-fist'&&h.final){
        const f=h.source.sig.state.finishing;
        if(f&&f.hits+1===f.count)d.combo++;
      }
      if(k==='rail-ram'){d.ram++;if(h.fullRide)d.fullRam++}
      if(k==='pendulum311-apex'){d.apex++;if(Math.abs(h.source.sig.state.pendulum?.theta??h.apexAngle??10)<=Math.PI/36)d.precise++}
      if(k==='punch-contact'){
        d.punch++;const t=h.target;
        pending={d,t,x:t.x,y:t.y,at:a.tick,id:h.attackId};
      }
      if(k==='wallslam'&&pending&&pending.id===h.attackId)d.slam++;
    };
    const start=performance.now();
    while(!a.done){
      stepArena(a);
      for(const b of a.balls){
        if(!(b.hp>=0&&Number.isFinite(b.hp+b.x+b.y+b.vx+b.vy+b.kx+b.ky)))throw Error('invalid state '+seed);
        if(b.sig.state.shadow?.state==='fusion')m[b.id].fusion++;
      }
      for(const e of a.tickEvents){
        const d=m[e.sourceId];if(!d)continue;
        if(e.type==='skill'||e.type==='shot'||e.type==='field'||e.type==='signature'&&e.phase==='release')d.releases++;
        if(e.type==='heal')d.healing+=e.healing??e.amount??e.gain??0;
        if(e.type==='hit'&&e.bodyContact)d.contactCount++;
        if(e.type==='wall'&&pending?.t.id===e.sourceId&&!pending.touched){pending.touched=true;pending.d.reached++}
        if(e.type==='hit')continue;
        switch(e.kind){
          case 'rail-slide':d.rail++;break;
          case 'rail-launch':d.launched++;if(e.fullRide)d.full++;break;
          case 'shadow-guard':d.guard++;d.saved+=e.blocked;break;
          case 'phi-complete':d.phi++;break;
          case 'phi-impact':d.charges++;break;
          case 'double-six':d.six++;break;
        }
        if(e.type==='shot'&&e.summon)d.summoned++;
        if(e.kind==='gap-crack')d.infinity++;
      }
      if(pending){
        const {t,x,y,at,d}=pending,age=a.tick-at;
        if(age===0)d.speed+=Math.hypot(t.vx+t.kx,t.vy+t.ky);
        if(age===12){d.distance+=Math.hypot(t.x-x,t.y-y);d.samples++}
        if(age>=51)pending=null;
      }
      if(a.tick%120===0||a.done){bytes+=Buffer.byteLength(JSON.stringify(arenaSnapshot(a)));totalSamples++}
    }
    assert.ok(!a.eventOverflow&&p.some(b=>b.id===a.outcome.winnerId));
    return [a.outcome.winnerId,a.tick,+((performance.now()-start).toFixed(3)),Math.round(bytes/totalSamples),m];
  }
  for(let x=0;x<36;x++)for(let y=x+1;y<36;y++)for(let i=workerData.k;i<12;i+=6){
    const level=i<6?20:16;
    const seed=(independent?1780000:780000)+x*1000+y*15+i;
    const ts=[x,y].map((z,j)=>independent?(5*i+(j?x+1:2*y+3))%6:(i+(j?x:y))%6);
    const p=[x,y].map((z,j)=>{
      const t=ts[j];
      return {...signaturePreset(ids[z],level-1,patterns[t]+'abc'[t%3],'ab'[t%2]),id:String(z),name:ids[z]};
    });
    for(let side=0;side<2;side++){
      const [winner,tick,ms,bytes,m]=match(side?p.slice().reverse():p,seed);
      raw.push([level,x,y,i,seed,side,winner,tick,...ts,ms,bytes,...[x,y].flatMap(z=>metrics.map(k=>+m[z][k].toFixed(3)))]);
    }
  }
  const {parentPort}=await import('node:worker_threads');
  parentPort.postMessage(raw);
}

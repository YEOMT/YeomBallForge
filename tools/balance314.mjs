// Offline mirror of replay3132. Instrument the imported simulator only in these workers.
import {registerHooks} from 'node:module';
import {Worker,isMainThread,workerData} from 'node:worker_threads';
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
const mode=process.argv[2]||workerData.mode, trial=mode.startsWith('trial');
const independent=mode.endsWith('Alt')||mode==='independent';
const path='docs/evidence-v3.14.0',prefix='../';
const head='level,x,y,i,seed,reverse,winner,ticks';
const metrics='hp contactCount opportunities releases paid body skill wall dot reflect blocked healing capLoss touch precise miss missStreak assist spent cocoon hatch broken wing uses0 uses1 uses2 graze enter cancel cut guardF guardS seenF seenS auto pair wave block attackTicks installed stamp burst perfect replica repeat blank'.split(' ');
const row=()=>Object.fromEntries(metrics.map(k=>[k,0]));
if(isMainThread){
  mkdirSync(path,{recursive:true});
  const started=process.cpuUsage(),mark=performance.now(),rss=[process.memoryUsage.rss()];
  const timer=setInterval(()=>rss.push(process.memoryUsage.rss()),500);timer.unref();
  const blocks=await Promise.all(Array.from({length:6},(_,k)=>new Promise((ok,fail)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:{mode,k},argv:[mode]});
    w.on('message',ok);w.on('error',fail);
    w.on('exit',n=>{if(n)fail(new Error(String(n)))});
  })));
  clearInterval(timer);
  const raw=blocks.flat(),cpu=process.cpuUsage(started);
  rss.sort((a,b)=>a-b);
  if(!trial){
    const version=independent?'independent':'after';
    const key=r=>r.slice(0,6).join(',');
    const ref=readFileSync('docs/evidence-v3.13.2/'+version+'.csv','utf8').trim().split('\n').slice(1);
    const actual=new Map(raw.map(r=>[key(r),r]));
    const hashes=gunzipSync(readFileSync(path+'/legacy-events.csv.gz')).toString().trim().split('\n').slice(1);
    let checks=0;
    for(const line of hashes){
      const [run,j,w,t,hash]=line.split(',');
      if(run!==version)continue;
      const row=actual.get(key(ref[+j].split(',')));
      assert.equal(row.pop(),hash,ref[+j]);assert.equal(String(row[6]),w);assert.equal(String(row[7]),t);checks++;
    }
    assert.equal(checks,15120);assert.equal(actual.size,18720);
    writeFileSync(path+'/'+mode+'.runtime.json',JSON.stringify({checks,matches:raw.length,node:process.version,
      workers:6,cpuMs:(cpu.user+cpu.system)/1000,elapsedMs:Math.round(performance.now()-mark),
      rssMedian:rss[rss.length>>1],rssP95:rss[Math.floor(rss.length*.95)],peakRss:rss.at(-1)},null,2)+'\n');
  }
  const csv=[head,...raw.map(r=>r.slice(0,8).join(','))].join('\n')+'\n';
  writeFileSync(path+'/'+mode+'.csv',csv);
  const fields='buildX,buildY,ms,snapshot,'+metrics.map(m=>'x_'+m)+','+metrics.map(m=>'y_'+m);
  writeFileSync(path+'/'+mode+'.metrics.csv.gz',gzipSync(fields+'\n'+raw.map(r=>r.slice(8).join(',')).join('\n')+'\n',{level:9}));
  for(let z=36;z<40;z++){
    const f=raw.filter(r=>r[1]===z||r[2]===z);
    console.log(z,(mode.includes('Early')?[2,10]:[16,20]).map(l=>{
      const g=f.filter(r=>r[0]===l), avg=k=>g.reduce((s,r)=>s+r[12+(r[1]===z?0:metrics.length)+metrics.indexOf(k)],0)/g.length;
      return [(100*g.filter(r=>+r[6]===z).length/g.length).toFixed(1),...['touch','hatch','pair','blank','block','skill','body'].map(k=>+avg(k).toFixed(2))];
    }));
  }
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
  const kinds={'fencing-touch':'touch','fencing-miss':'miss','eclosion-cocoon':'cocoon','eclosion-open':'hatch','eclosion-rupture':'broken','graze-enter':'enter','graze-cancel':'cancel','eclosion-graze':'graze','polarity-auto':'auto','polarity-wave':'wave','paint-install':'installed','paint-stamp':'stamp','paint-pop':'burst'};
  function match(p,seed,hash){
    const a=createArena(p,{id:'audit',seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
    let bytes=0,totalSamples=0;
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
      if(h.share314>0)m[h.target.id].seenF++;
      if(h.share314!=null&&h.share314<1)m[h.target.id].seenS++;
      m[h.target.id].blocked+=h.blocked||0;
      if(!amount)return;
      d.paid++;
      if(k==='wallslam'||h.wallContact)d.wall+=amount;
      else if(['burn','poison','residualheat','spore311-dot'].includes(k))d.dot+=amount;
      else if(h.projectile?.reflected||/reflect/.test(k))d.reflect+=amount;
      else {d.body+=amount*h.bodyRatio;d.skill+=amount*(1-h.bodyRatio)}
      if(k==='eclosion-cut')d.cut+=amount;
    };
    const start=performance.now();
    while(!a.done){
      stepArena(a);
      if(hash&&a.tickEvents.length)hash.update(JSON.stringify(a.tickEvents));
      for(const b of a.balls){
        if(!(b.hp>=0&&Number.isFinite(b.hp+b.x+b.y+b.vx+b.vy+b.kx+b.ky)))throw Error('invalid state '+seed);
        if(b.sig.state.v314?.until>=a.tick)m[b.id].attackTicks++;
      }
      for(const e of a.tickEvents){
        const d=m[e.sourceId];if(!d)continue;
        if(e.type==='skill'||e.type==='shot'||e.type==='field'||e.type==='signature'&&e.phase==='release')d.releases++;
        if(e.type==='heal')d.healing+=e.healing??e.amount??e.gain??0;
        if(e.type==='hit'&&e.bodyContact)d.contactCount++;
        if(e.type==='signature'&&e.kind==='transcend')d.spent++;
        if(e.type!=='skill')continue;
        const k=kinds[e.kind];if(k)d[k]++;
        if(e.kind==='fencing-touch'){if(e.precise)d.precise++;if(e.outer>60)d.assist++;d.missStreak+=e.misses}
        if(e.kind==='eclosion-graze'&&e.large)d.wing++;
        if(e.kind==='polarity-switch'){d[e.guard==='fist'?'guardF':'guardS']++;d.block+=e.absorbed;if(e.paired)d.pair++}
        if(e.kind==='paint-pop'){if(e.perfect)d.perfect++;if(e.replica==='repeat')d.repeat++;else if(e.replica!=='original')d.replica++}
      }
      if(a.tick%120===0||a.done){bytes+=Buffer.byteLength(JSON.stringify(arenaSnapshot(a)));totalSamples++}
    }
    for(const d of Object.values(m)){
      if(d.hatch)d['uses'+d.wing]++;
      if(!d.burst)d.blank++;
    }
    assert.ok(!a.eventOverflow&&p.some(b=>b.id===a.outcome.winnerId));
    return [a.outcome.winnerId,a.tick,+((performance.now()-start).toFixed(3)),Math.round(bytes/totalSamples),m];
  }
  for(let x=0;x<40;x++)for(let y=trial?Math.max(x+1,36):x+1;y<40;y++)for(let i=workerData.k;i<12;i+=6){
    if(mode.startsWith('trialInk')&&y!==39)continue;
    const level=mode.includes('Early')?i<6?10:2:i<6?20:16;
    const seed=(independent?1780000:780000)+x*1000+y*15+i;
    const ts=[x,y].map((z,j)=>independent?(5*i+(j?x+1:2*y+3))%6:(i+(j?x:y))%6);
    const p=[x,y].map((z,j)=>{
      const t=ts[j];
      return {...signaturePreset(ids[z],level-1,patterns[t]+'abc'[t%3],'ab'[t%2]),id:String(z),name:ids[z]};
    });
    for(let side=0;side<2;side++){
      const hash=!trial&&y<36?createHash('sha256'):null;
      const [winner,tick,ms,bytes,m]=match(side?p.slice().reverse():p,seed,hash);
      const entry=[level,x,y,i,seed,side,winner,tick,...ts,ms,bytes,...[x,y].flatMap(z=>metrics.map(k=>+m[z][k].toFixed(3)))];
      if(hash)entry.push(hash.digest('hex'));
      raw.push(entry);
    }
  }
  const {parentPort}=await import('node:worker_threads');
  parentPort.postMessage(raw);
}

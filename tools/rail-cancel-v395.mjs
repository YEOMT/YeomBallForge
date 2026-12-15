// Candidate engines live only in worker memory. Production always uses the committed module.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';

const dir='docs/evidence-v3.9.4/';
const {roster,patterns}=JSON.parse(readFileSync(dir+'balance/holdout/matrix.json'));
const seeds=[592201,592202,694601,694602,814401,814402],id='sig_rail';
const full=process.argv.includes('--full'),out=process.argv[2],baseline=process.argv[3]||'../v395-S0';
if(isMainThread){
 const names=full?['old','ship']:process.argv.includes('--corners')?['corner','carry','fast','glide']:process.argv.includes('--routes')?['wide','reverse','long','recover']:['S1','refund','tangent','reserve'];
 const rows=(await Promise.all(names.flatMap(engine=>(full?[0,1,2,3]:[0,1]).map(part=>new Promise((ok,fail)=>{
   const w=new Worker(new URL(import.meta.url),{workerData:{engine,root:engine==='old'?baseline:full?'.':process.argv[4]||'.',full,part}});
   w.once('message',ok).once('error',fail);
 }))))).flat();
 const fields=[...new Set(rows.flatMap(r=>Object.keys(r)))];writeFileSync(out+'.csv',[fields.join(','),...rows.map(r=>fields.map(k=>r[k]).join(','))].join('\n')+'\n');
 for(const engine of names)for(const level of full?[16,20,22]:[20]){
   const batch=rows.filter(r=>r.engine===engine&&r.level===level);
   for(const cohort of ['holdout','fresh','main']){
     const group=batch.filter(r=>r.cohort===cohort);if(!group.length)continue;
     const sum=k=>group.reduce((a,r)=>a+(+r[k]||0),0),avg=k=>+(sum(k)/group.length).toFixed(3);
     console.log(engine,level,cohort,group.length,avg('won'),sum('firstCancel'),sum('rams'),sum('launches'),avg('gap'),sum('noLaunch'),sum('missPairs'));
   }
 }
}else{
 const {engine,root,full,part}=workerData;
 if(!full&&engine!=='S1')registerHooks({load(url,context,next){
   const m=next(url,context);
   if(!url.endsWith('signature-normal39.js'))return m;
   const source=Buffer.from(m.source).toString();
   assert.ok(!source.includes('railTried'),'Candidate comparisons must use the S1 engine');
   const geometry={corner:"Math.abs(tangent)>Math.abs(nx*e.incomingX+ny*e.incomingY)",carry:"true",fast:"Math.abs(tangent)>1.5*Math.abs(nx*e.incomingX+ny*e.incomingY)",glide:"Math.abs(tangent)>Math.abs(nx*e.incomingX+ny*e.incomingY)"}[engine];
   const route={wide:"Math.abs(nx?b.y-c.a.height/2:b.x-c.a.width/2)<38",reverse:"Math.abs(tangent)>30&&spin!==Math.sign(tangent)",long:"true"}[engine];
   const src=source.replace('const ride=s.rail39={sliding:true,',
   'const ride=s.rail39={sliding:true,first:!s.railTried,').replace('next(s,tick,198-', 's.railTried=true;next(s,tick,198-')
   .replace('if(!previous)spin=',"if(!previous&&!( !s.railTried&&'"+engine+"'==='tangent'&&Math.abs(tangent)>75))spin=")
   .replace("const available=nx?", route?"if(!s.railTried&&"+route+")spin*=-1;const available=nx?":"const available=nx?")
   .replace("if(zone!=='b'||runway>length*.4)", "const corner=!s.railTried&&runway<length*.35&&("+(geometry||'false')+");if(!corner&&(zone!=='b'||runway>length*.4))")
   .replace("sliding:true,first","sliding:true,corner,first").replace("r.zone==='b'&&c.zone(e)==='b'","(r.corner||r.zone==='b'&&c.zone(e)==='b')")
   .replace("if(r.sliding){c.note('rail-cancel'", "if(r.sliding){if(r.first){"+(engine==='refund'?'refund(s,59,198);':engine==='recover'?'s.ready=tick+24;':geometry||route||engine==='reserve'?engine==='glide'?'s.ready=tick+48;s.railMiss=r.origin;':'s.ready=tick+48;':'')+"}c.note('rail-cancel'");
   return {...m,source:src};
 }});
 const refs=JSON.parse(readFileSync(dir+'balance/final/matrix.json'));
  const load=file=>import(pathToFileURL(resolve(root,'packages/'+file+'.js')));
  const {signaturePreset}=await load('content/signature-build');
  const {createArena,stepArena}=await load('sim/arena');
  let pairIndex=0;
  const out=[];
  for(const [i,x] of roster.entries())for(const y of roster.slice(i)){
    pairIndex++;
    if(x===y||x!==id&&y!==id)continue;
    if(pairIndex%(full?4:2)!==part)continue;
    for(const level of full?[16,20,22]:[20])for(const [index,seed] of [...seeds,...refs.seeds].entries())for(const seat of [0,1]){
      const main=index>=6,cohort=main?'main':index>=2?'fresh':'holdout';
      const side=x===id?seat:1-seat;
      const builds=(side?[y,x]:[x,y]).map((k,j)=>{
        const p=(main?index-6:index%2+pairIndex)+3*(side^j);
        const pool=main?refs.patterns:patterns;
        const build=pool[p%pool.length],domain=(p%2===1)===main?'a':'b';
        return {build,domain,params:{...signaturePreset(k,Math.min(19,level-1),build,domain,Math.max(0,level-20)),id:String(j),name:k}};
      });
      const {build,domain}=builds[seat],opp=builds[1-seat];
      const a=createArena(builds.map(k=>k.params),{seed}),b=a.balls[seat];
      const r={engine,level,seed,seat,other:opp.params.classId,build,domain,opponentBuild:opp.build,opponentDomain:opp.domain,
        slides:0,launches:0,rams:0,contact:-1,hpDamage:0,firstLaunch:-1,cornerTurns:0,missPairs:0};
      let wall;
      const rides=[];
      Object.assign(r,{cohort,firstCancel:0,noLaunch:0,cancels:0,wallTicks:0,armor:0,contacts:0,gap:0,spentEarly:0});
      let last=0;const seen=new Set(),launched=new Set(),cues=new Map();
      while(!a.done){
        const sliding=b.sig.state.rail39?.sliding;
        stepArena(a);
        const contact=a.tickEvents.some(e=>e.bodyContact)||a.impact?.contacts.at(-1)?.tick===a.tick;
        if(contact){r.gap=Math.max(r.gap,a.tick-last);last=a.tick;r.contacts++;}
        if(sliding)r.wallTicks++;
        if(sliding&&b.sig.spentAt===a.tick&&!a.tickEvents.some(e=>e.kind==='rail-launch'&&e.sourceId===b.id))r.spentEarly++;
        for(const e of a.tickEvents)if(e.sourceId===b.id){
          const key=e.rootAttackId;
          if(e.kind==='armor-start')r.armor++;if(e.kind==='armor-end')r.armor--;
          if(e.kind==='rail-slide')seen.add(key);
          if(e.kind==='rail-warning')cues.set(key,e);
          if(e.kind==='rail-launch'){
            const warning=cues.get(key);
            assert.ok(seen.has(key)&&warning&&warning.tick+warning.durationTicks===a.tick&&warning.nx===e.nx&&warning.ny===e.ny);
            launched.add(key);
          }
          if(e.kind==='rail-ram'&&e.type==='hit')assert.ok(launched.delete(key));
          if(e.kind==='rail-cancel'){assert.ok(seen.has(key)&&!launched.has(key));r.cancels++;}
        }
        if(!r.firstEnd&&sliding&&!b.sig.state.rail39?.sliding){
          r.firstEnd=a.tick;
          r.firstReason=a.tickEvents.some(e=>e.kind==='rail-launch'&&e.sourceId===b.id)?'launch':contact?'interrupted-by-contact':'other';
        }
        if(r.contact<0&&(a.tickEvents.some(e=>e.bodyContact)||a.impact?.contacts.at(-1)?.tick===a.tick))r.contact=+(a.tick/60).toFixed(4);
        for(const e of a.tickEvents){
          if(e.sourceId!==b.id)continue;
          if(e.kind==='rail-slide'){r.firstSlide??=a.tick;r.slides++;wall=[e.nx,e.ny].join('/');}
          if(e.kind==='rail-turn')r.cornerTurns++;
          if(e.kind==='rail-launch'){
            r.launches++;
            if(r.firstLaunch<0)r.firstLaunch=+(a.tick/60).toFixed(4);
            rides.push({wall,paid:false});
          }
          if(e.kind==='rail-ram'&&e.type==='hit'&&e.damage>0){
            r.rams++;r.hpDamage+=e.damage;rides.at(-1).paid=true;
          }
        }
      }
      for(let j=1;j<rides.length;j++){
        const prev=rides[j-1],next=rides[j];
        if(prev.wall===next.wall&&!prev.paid&&!next.paid)r.missPairs++;
      }
      r.firstReason??=r.firstSlide?'unfinished':'no-slide';
      r.firstCancel=+(r.firstReason==='interrupted-by-contact');r.noLaunch=+!r.launches;
      r.gap=+(Math.max(r.gap,a.tick-last)/60).toFixed(3);assert.equal(r.armor+r.spentEarly,0);assert.equal(r.armor,0);
      r.won=Number(b.id===a.outcome.winnerId);
      r.duration=+(a.tick/60).toFixed(4);
      out.push(r);
    }
  }
  parentPort.postMessage(out);
}

// Reproducible CPU sampling of a fixed legacy roster. This is an accelerated
// component diagnostic, not the independent real-time socket performance gate.
import inspector from 'node:inspector';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {deflateSync} from 'node:zlib';
import os from 'node:os';
import {sourceFingerprint} from './source-fingerprint.mjs';
const root=path.resolve(process.env.V24_TARGET_ROOT??'.'),load=p=>import(pathToFileURL(path.join(root,p)));
const [{createArena,stepArena,arenaSnapshot},{BALL_CATALOG}]=await Promise.all([load('packages/sim/index.js'),load('packages/content/balls.js')]);
const out=process.env.PROFILE_OUT??'artifacts/v24-profile.json',session=new inspector.Session();session.connect();
const post=(method,params={})=>new Promise((resolve,reject)=>session.post(method,params,(e,r)=>e?reject(e):resolve(r)));
const pctl=(xs,p)=>[...xs].sort((a,b)=>a-b)[Math.floor((xs.length-1)*p)]??0;
const stats=xs=>({n:xs.length,mean:xs.reduce((a,b)=>a+b,0)/Math.max(1,xs.length),p50:pctl(xs,.5),p95:pctl(xs,.95),max:Math.max(0,...xs)});
const ids=['mace','blade','tide','cannon','crimson','frost','summoner','star','reactor','returner','mason','thermal','decoy','mycelium','fracture'];
const build=(id,i)=>{const f=BALL_CATALOG.find(x=>x.classId===id&&x.tier===5);if(!f)throw Error('No legal fixture '+id);return {id:'p'+i,name:'진단'+i,level:15,classId:f.classId,ballId:f.id,path:f.path,element:f.element,traitId:null};};
const scenarios=[{name:'legacy-15-duels',arenas:Array.from({length:15},(_,i)=>createArena([build(ids[i],i*2),build(ids[(i+5)%ids.length],i*2+1)],{id:'diagnostic'+i,seed:210126+i,outcomePolicy:'ranking'}))},{name:'legacy-30-rumble',arenas:[createArena(Array.from({length:30},(_,i)=>build(ids[i%15],i)),{id:'diagnostic-rumble',seed:210126,mode:'rumble'})]}];
const report={source:await sourceFingerprint(root,{includePublic:false}),environment:{node:process.version,platform:process.platform,cpu:os.cpus()[0].model},method:'Inspector CPU sampling 500us, deterministic accelerated legal T5 scenes. Separate snapshot/JSON/deflate timers; no injected production timer branches.',executionCondition:process.env.PROFILE_QUIET==='1'?'No parallel project CPU tests; background OS activity is not controlled.':'Parallel development activity was not excluded.',scenarios:[]};
report.recordingScope='Synthetic raw-snapshot retention and whole-scene deflate, identical diagnostic algorithm in both versions. It is not RankingSession recording and does not exercise the new per-frame transport codec, canonical event archive, settlement or replay response. Use real socket/soak for production recording bytes and end-to-end costs.';
for(const sc of scenarios){
 const samples={update:[],snapshot:[],serialize:[],archive:[]},records=sc.arenas.map(()=>[]);let peakHeap=process.memoryUsage().heapUsed,peakRss=process.memoryUsage().rss,maxPacket=0,maxObjects=0,maxProxies=0;
 await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:500});await post('Profiler.start');const start=performance.now(),cpu=process.cpuUsage();
 for(let tick=0;tick<2400;tick++){
   let began=performance.now();for(const a of sc.arenas)if(!a.done)stepArena(a);samples.update.push(performance.now()-began);
   if(tick%6===0)for(let i=0;i<sc.arenas.length;i++){const a=sc.arenas[i];began=performance.now();const frame=arenaSnapshot(a);samples.snapshot.push(performance.now()-began);began=performance.now();const raw=JSON.stringify(frame);samples.serialize.push(performance.now()-began);records[i].push(raw);maxPacket=Math.max(maxPacket,Buffer.byteLength(raw));maxObjects=Math.max(maxObjects,a.objects.length);maxProxies=Math.max(maxProxies,(a.heroProxies??[]).reduce((n,x)=>n+(x.volumes??1),0));}
   if(tick%60===0){const m=process.memoryUsage();peakHeap=Math.max(peakHeap,m.heapUsed);peakRss=Math.max(peakRss,m.rss);}
   if(sc.arenas.every(a=>a.done))break;
 }
 const archives=records.map(frames=>{const began=performance.now(),bytes=deflateSync('['+frames.join(',')+']').length;samples.archive.push(performance.now()-began);return bytes;});
 const elapsed=performance.now()-start,usage=process.cpuUsage(cpu),{profile}=await post('Profiler.stop');await post('Profiler.disable');
 const nodes=new Map(profile.nodes.map(n=>[n.id,n])),functions=new Map();for(let i=0;i<(profile.samples??[]).length;i++){const n=nodes.get(profile.samples[i]);if(!n)continue;const f=n.callFrame,key=f.functionName+' @ '+f.url.split('/').at(-1)+':'+(f.lineNumber+1);functions.set(key,(functions.get(key)??0)+(profile.timeDeltas[i]??0)/1000);}
 const rows=[...functions].sort((a,b)=>b[1]-a[1]).map(([fn,selfMs])=>({fn,selfMs}));
 report.scenarios.push({name:sc.name,seeds:sc.arenas.map(a=>a.id==='diagnostic-rumble'?210126:210126+Number(a.id.replace('diagnostic',''))),roster:sc.arenas.map(a=>a.balls.map(b=>b.ballId)),elapsedMs:elapsed,cpuMs:(usage.user+usage.system)/1000,components:Object.fromEntries(Object.entries(samples).map(([k,v])=>[k,stats(v)])),heapPeakMiB:peakHeap/2**20,rssPeakMiB:peakRss/2**20,maxSnapshotBytes:maxPacket,maxObjects,maxHeroProxies:maxProxies,compressedSceneBytes:archives,sampledFunctions:rows.slice(0,55),totalSampledMs:rows.reduce((n,r)=>n+r.selfMs,0)});
}
session.disconnect();report.sourceAfter=await sourceFingerprint(root,{includePublic:false});report.sourceStable=report.source.sha256===report.sourceAfter.sha256;await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(report,null,2));console.log(JSON.stringify({out,sourceStable:report.sourceStable,scenarios:report.scenarios.map(s=>({name:s.name,updateP95:s.components.update.p95,snapshotP95:s.components.snapshot.p95,serializeP95:s.components.serialize.p95,top:s.sampledFunctions.slice(0,8)}))},null,2));

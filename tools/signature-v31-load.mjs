import {fork} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Run the real listener in a child of the client harness. Only the authority
// reads rooms or process.resourceUsage(). No inspector port or test route.
const load=(root,file)=>import(pathToFileURL(resolve(root,file)).href);
const password=process.env.FIXTURE_KEY||randomUUID();
const round=n=>+n.toFixed(2);
async function server(root){
  const [{createGameServer},adapter,{createArena,stepArena}]=await Promise.all([
    load(root,'apps/server/index.js'),load(root,'tools/signature-load-adapter.mjs'),load(root,'packages/sim/arena.js')
  ]);
  const app=createGameServer({password,production:false,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  let room,started,cpu,sampler,maxRSS=0,maxHeap=0,peak=0,integral=0,last=0,active=0;
  const sample=()=>{
    const mem=process.memoryUsage(),now=performance.now();
    if(last)integral+=(now-last)*active;
    last=now;active=room.ranking.active.size;peak=Math.max(peak,active);
    maxRSS=Math.max(maxRSS,mem.rss);maxHeap=Math.max(maxHeap,mem.heapUsed);
  };
  process.on('message',async({type,code})=>{
    if(type==='stop'){clearInterval(sampler);await app.close();process.disconnect();return;}
    if(type==='prepare'){
      room=app.rooms.get(code);
      if(process.env.V31_WARM==='1'){
        // Separate warmed profile. No live match is queued yet. Keep the
        // same wall clock and socket timeout for the ensuing 30 requests.
        for(let i=0;i<15;i++){
          const builds=[0,1].map(j=>{
            const b={id:String(j),name:String(j)};adapter.assign(b,2*i+j);return b;
          });
          const a=createArena(builds,{id:'warm',seed:11000+i,outcomePolicy:'ranking'});
          while(!a.done)stepArena(a);
        }
      }
      const fields=[...room.students.values()].map((p,i)=>{
        const b=p.inventory.slots[0];adapter.assign(b,i);
        return {slotId:0,instanceId:b.instanceId,buildRevision:b.revision,generation:b.generation};
      });
      const startMatch=room.ranking.startMatch.bind(room.ranking);
      room.ranking.startMatch=(p,q)=>{
        const index=s=>Number(s.name.slice(1))-1;
        if(index(p)>index(q))[p,q]=[q,p];
        startMatch(p,q);
        const m=room.ranking.active.get(p.currentMatch);
        assert.equal(m.arena.tick,0);
        m.seed=210126+Math.floor(index(p)/2);
        m.builds.sort((x,y)=>index(x)-index(y));
        m.arena=createArena(m.builds,{id:m.id,seed:m.seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
        m.frames=[];m.rawBytes=m.maxDecodedFrameBytes=0;m.storageBytes=8192;
        m.rawBytes=8192;room.ranking.recordFrame(m);
      };
      process.send(fields);
    }else if(type==='start'){
      cpu=process.cpuUsage();started=performance.now();sample();sampler=setInterval(sample,80);process.send('started');
    }else if(type==='measure'){
      sample();
      if(room.ranking.active.size||room.ranking.completed.size!==15)return process.send('running');
      clearInterval(sampler);
      const usage=process.cpuUsage(cpu),ms=last-started,players=[...room.students.values()];
      process.send({elapsedMs:round(ms),peak,meanActive:round(integral/ms),completed:room.ranking.completed.size,
        CPUoneCorePct:round((usage.user+usage.system)/(ms*10)),cpuMs:round((usage.user+usage.system)/1000),
        maxRssMiB:round(maxRSS/2**20),maxHeapMiB:round(maxHeap/2**20),version:adapter.handshake.combatVersion,
        uniqueSettlements:players.filter(p=>p.recentMatches.length===1).length,
        passes:players.filter(p=>p.inventory.changePasses===1).length});
    }
  });
  process.send('ws://127.0.0.1:'+app.server.address().port+'/ws');
}
async function measure(root){
  const [{TestPeer},adapter]=await Promise.all([load(root,'tools/ws-client.js'),load(root,'tools/signature-load-adapter.mjs')]);
  const child=fork(fileURLToPath(import.meta.url),['serve',root],{windowsHide:true,env:{...process.env,FIXTURE_KEY:password,LOAD_LEVEL:'20'}});
  const receive=()=>new Promise((resolve,reject)=>{
    const exit=code=>{clearTimeout(timer);reject(Error('server exited '+code));};
    const timer=setTimeout(()=>reject(Error('child response timeout')),20000);
    child.once('exit',exit);child.once('message',msg=>{child.off('exit',exit);clearTimeout(timer);resolve(msg);});
  });
  const rpc=(type,extra={})=>{const response=receive();child.send({type,...extra});return response;};
  const peers=[],sizes=[],latencies=[];
  let peakPacket=0;
  try{
    const url=await receive();
    const connect=async()=>{
      const p=await TestPeer.connect(url);peers.push(p);
      p.ws.on('message',bytes=>{
        peakPacket=Math.max(peakPacket,bytes.length);
        if(bytes.subarray(0,20).toString().includes('"battle"'))sizes.push(bytes.length);
      });
      return p;
    };
    const host=await connect();
    const {code}=await host.send('create',{...adapter.handshake,password});
    await host.until(p=>p.state);
    for(let i=0;i<30;i++){
      const p=await connect();await p.send('join',{...adapter.handshake,code,name:'P'+(i+1)});
    }
    const phase=phase=>Promise.all(peers.map(p=>p.until(p=>p.state?.room.phase===phase)));
    await host.send('start');await phase('QUIZ');
    await host.send('advance',{confirm:true});await phase('FORGE');
    await host.send('advance',{confirm:true});await phase('ACTIVE');
    const refs=await rpc('prepare',{code});
    const enqueue=async i=>{const start=performance.now();await peers[i+1].send('queue',refs[i]);latencies.push(performance.now()-start);};
    // A simultaneous classroom launch is a separate profile from a
    // staggered queue. Keep the same live clock, ack limit and assertions.
    if(process.env.V31_BURST==='1')await Promise.all(refs.map((_,i)=>enqueue(i)));
    else for(let i=0;i<30;i+=2)await Promise.all([enqueue(i),enqueue(i+1)]);
    await host.send('pause');await rpc('start');await host.send('resumeGame');
    const start=performance.now();
    for(;;){
      await sleep(250);
      const result=await rpc('measure');
      if(result==='running'){assert.ok(performance.now()-start<65000,'15 matches did not settle');continue;}
      assert.equal(result.peak,15);assert.equal(result.uniqueSettlements,30);assert.equal(result.passes,30);
      assert.ok(peakPacket<128*1024&&sizes.length);
      return {...result,peakPacket,battlePackets:sizes.length,meanBattleBytes:Math.round(sizes.reduce((s,x)=>s+x,0)/sizes.length),
        queueAckP95:round(latencies.sort((a,b)=>a-b)[28])};
    }
  }finally{
    for(const peer of peers)peer.disconnect();
    if(child.connected){child.send({type:'stop'});await once(child,'exit');}
  }
}
if(process.argv[2]==='serve')await server(process.argv[3]);
else{
  const report={scope:'Loopback, separate server process. 1 teacher, 30 students, 15 seeded level 20 duels, accelerated preparation. Server samples from pause until settlement. No practice clients, telemetry inspector or browser in server RSS.'};
  report.queue=process.env.V31_BURST==='1'?'simultaneous':'staggered pairs';
  report.warmupDuels=process.env.V31_WARM==='1'?15:0;
  for(const [key,dir] of [['before',process.env.V31_BASE||'artifacts/v31-base'],['after','.']]){
    try{report[key]=await measure(dir);}
    catch(e){
      report[key]={failed:true,reason:e.message};
      process.exitCode=1;
    }
    console.log(key,report[key]);
  }
  await mkdir('docs/evidence-v3.1',{recursive:true});
  const file='isolated'+(report.warmupDuels?'-warm':'')+(process.env.V31_BURST==='1'?'-burst':'');
  await writeFile('docs/evidence-v3.1/'+file+'.json',JSON.stringify(report,null,2)+'\n');
}

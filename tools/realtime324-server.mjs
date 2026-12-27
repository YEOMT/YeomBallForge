// Test-only child. No time overrides, timer changes or network endpoints outside loopback.
import {once} from 'node:events';
import {channel} from 'node:diagnostics_channel';
import {monitorEventLoopDelay,performance} from 'node:perf_hooks';
import {createGameServer} from '../apps/server/index.js';
import {RankingSession} from '../apps/server/ranking.js';
import {Room} from '../apps/server/room.js';
import {usage} from '../apps/server/showreel324.js';

if(!process.send)throw Error('Use node tools/realtime324.mjs');
const app=createGameServer({production:false,origins:[]});
const clock=()=>performance.now();
const round=n=>Math.round(n*100)/100;
const stages={},transitions=[],start=clock(),network={connections:0,pings:0,pongs:0,closes:{},errors:[],terminations:[]};
let current='LOBBY',peak=0,official=0,credited=0,cup=0,maxClips=0;
const hist=monitorEventLoopDelay({resolution:10});
hist.enable();
const report=()=>stages[current]??={elapsedMs:0,loopMaxMs:0,rss:0,heap:0,socketMax:0,queuedMax:0,
  upToPongMs:0,sendMaxMs:0,compressQueue:0,deliveredBytes:0,skips:0,methods:{}};
function trace(proto,name){
  const fn=proto[name];
  proto[name]=function(...args){
    const start=clock();
    try{return fn.apply(this,args);}
    finally{
      const elapsed=clock()-start,m=report().methods[name]??={count:0,ms:0,maxMs:0};
      m.count++;m.ms+=elapsed;m.maxMs=Math.max(elapsed,m.maxMs);
    }
  };
}
for(const key of ['tick','state','battlePacket'])trace(Room.prototype,key);
for(const key of ['recordFrame','commitMatch'])trace(RankingSession.prototype,key);
channel('ballforge.delivery').subscribe(o=>{
  const x=report();
  if(o.kind==='skip')x.skips++;
  x.sendMaxMs=Math.max(x.sendMaxMs,round(o.ms??0));
  x.compressQueue=Math.max(x.compressQueue,o.backlog??0);
  x.deliveredBytes+=o.bytes??0;
});
app.wss.on('connection',ws=>{
  network.connections++;
  const ping=ws.ping,terminate=ws.terminate;
  let sent;
  ws.ping=function(...args){network.pings++;sent=clock();return ping.apply(this,args);};
  ws.on('pong',()=>{network.pongs++;if(sent)report().upToPongMs=Math.max(report().upToPongMs,round(clock()-sent));});
  ws.on('error',e=>network.errors.push({phase:current,code:e.code??'error'}));
  ws.on('close',code=>network.closes[code]=(network.closes[code]??0)+1);
  ws.terminate=function(...args){
    network.terminations.push({phase:current,alive:ws.alive,queued:ws.bufferedAmount,pingAgeMs:sent?round(clock()-sent):null});
    return terminate.apply(this,args);
  };
});
const room=()=>app.rooms.values().next().value;
let sampled=clock();
function sample(){
  const r=room(),now=clock(),delta=now-sampled;
  const x=report();
  sampled=now;
  x.elapsedMs+=delta;x.loopMaxMs=Math.max(x.loopMaxMs,round(Math.max(0,delta-50)));
  const mem=process.memoryUsage();
  x.rss=Math.max(x.rss,mem.rss);x.heap=Math.max(x.heap,mem.heapUsed);
  let total=0;
  for(const s of app.wss.clients){total+=s.bufferedAmount;x.socketMax=Math.max(x.socketMax,s.bufferedAmount);}
  x.queuedMax=Math.max(x.queuedMax,total);
  if(!r)return;
  maxClips=Math.max(maxClips,usage(r).room);
  peak=Math.max(peak,r.ranking?.active.size??0);
  official=Math.max(official,r.ranking?.completed.size??0);
  if(r.phase==='ACTIVE'||r.phase==='DRAINING'||r.phase==='LOCKED')
    credited=Math.max(credited,r.active().filter(p=>p.achievements?.matches===1).length);
  cup=Math.max(cup,r.duelReports?.size??0);
  const next=r.phase==='BATTLE'?'CUP-'+r.cup?.c.round:r.phase;
  if(next!==current){
    current=next;
    transitions.push({atMs:round(now-start),phase:next});
  }
}
const collect=setInterval(sample,50);
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
process.send({port:app.server.address().port});
process.on('message',msg=>{
  if(msg!=='report')return;
  sample();hist.disable();clearInterval(collect);
  for(const x of Object.values(stages)){
    x.elapsedMs=Math.round(x.elapsedMs);
    for(const m of Object.values(x.methods)){m.maxMs=round(m.maxMs);m.ms=round(m.ms);}
  }
  const r=room();
  process.send({stages,transitions,network,peak,official,credited,cup,maxClips,retained:usage().total,
    rooms:app.rooms.size,students:r?.students.size,loopP99:round(hist.percentile(99)/1e6),loopMax:round(hist.max/1e6)});
});
process.on('disconnect',async()=>{clearInterval(collect);await app.close();});

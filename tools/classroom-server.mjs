// Local observability child for classroom-live. No player actions are performed
// here. Observe completed dispatch/tick calls without replacing the game clock.
import {createServer} from 'node:https';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {freemem} from 'node:os';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import {createGameServer} from '../apps/server/index.js';
import {Room} from '../apps/server/room.js';

if (!process.send) throw new Error('Run tools/classroom-live.mjs');
process.once('disconnect',()=>process.exit(0));
const origin='https://127.0.0.1';
const game=createGameServer({production:true,password:process.env.CLASSROOM_PASSWORD,origins:[origin]});
delete process.env.CLASSROOM_PASSWORD;

// In-memory, single-process certificate. No changes to local or system trust.
const gitOpenSSL='C:/Program Files/Git/usr/bin/openssl.exe';
const ssl=process.platform==='win32'&&existsSync(gitOpenSSL)?gitOpenSSL:'openssl';
const {stdout:pem,status}=spawnSync(ssl,['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1',
  '-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','-','-out','-'],
  {encoding:'utf8',windowsHide:true});
if (status!==0) throw Error('OpenSSL required');
const [key,cert]=[...pem.matchAll(/-----BEGIN ([A-Z ]+)-----[\s\S]*?-----END \1-----/g)].map(m=>m[0]);
const tls=createServer({key,cert});
tls.on('upgrade',(req,socket,head)=>game.server.emit('upgrade',req,socket,head));
tls.listen(0,'127.0.0.1',()=>process.send({origin,cert,port:tls.address().port}));

const mb=bytes=>Math.round(bytes/1048576*10)/10;
const delay=monitorEventLoopDelay({resolution:10});
let server, last, cpu, timer, previous, starts, phase;
function begin(){
  server={phases:{},rssStart:mb(process.memoryUsage().rss),rssPeak:0,heapPeak:0,freeMin:Infinity,cpuPeak:0,
    backlogPeak:0,peersPeak:0,matchesPeak:0,storedPeak:0,recordBytesPeak:0,completed:0,voids:0,
    duplicateAssignments:0,byeRewards:0,minutes:[]};
  starts=new Map();phase=null;
  delay.reset(); delay.enable();
  previous=Date.now(); cpu=process.cpuUsage();last=previous;
  timer=setInterval(sample,250);
}
function sample(){
  const now=Date.now(), {rss,heapUsed}=process.memoryUsage(), free=mb(freemem());
  const {system,user}=process.cpuUsage(cpu);
  const usage=Math.round((system+user)/1000/Math.max(1,now-previous)*100);
  previous=now;cpu=process.cpuUsage();
  const backlog=[...game.wss.clients].reduce((n,s)=>n+s.bufferedAmount,0);
  server.cpuPeak=Math.max(server.cpuPeak,usage);
  server.backlogPeak=Math.max(server.backlogPeak,backlog);
  server.rssPeak=Math.max(server.rssPeak,mb(rss));
  server.heapPeak=Math.max(server.heapPeak,mb(heapUsed));
  server.freeMin=Math.min(server.freeMin,free);
  server.peersPeak=Math.max(server.peersPeak,game.wss.clients.size);
  if (free<128) process.send({fatal:'low-free-memory'});
  if (now-last>=60000) {
    last=now;
    server.minutes.push([mb(rss),mb(heapUsed),free,usage,server.completed,server.recordBytesPeak]);
  }
}
function observe(room) {
  if (!server||phase==='RESULTS') return;
  const r=room.ranking,c=room.competition,t=Date.now();
  if (phase!==room.phase) {
    phase=room.phase;
    server.phases[phase]=t;
    if (phase==='DRAINING') {
      server.drainMatches=r.active.size;
      server.sessionMs=room.settings.sessionMinutes*60000-r.endAt+r.clockMs;
    }
  }
  if (!r) return;
  const count=c?room.completedDuels.size:r.completed.size;
  if(count!==server.completed) {
    server.completed=count;
    server.settlement=t;
    server.storedPeak=Math.max(server.storedPeak,c?room.duelReports.size:r.records.size);
    server.recordBytesPeak=Math.max(server.recordBytesPeak,r.recordBytes);
    if(!c) for (const {summary} of r.records.values()) {
      if (summary.status==='void') {server.voids++;process.send({fatal:'void-match'});break;}
    }
  }
  const arenas=c?c.active:r.active;
  server.matchesPeak=Math.max(server.matchesPeak,c?arenas.length:arenas.size);
  const playing=new Set();
  for (const a of arenas.values()) {
    if ((!room.cup||room.cup.stage==='round-live')&&!starts.has(a.id)) starts.set(a.id,t);
    for (const b of a.balls??a.builds) {
      if (playing.has(b.id)) {server.duplicateAssignments++;process.send({fatal:'duplicate-assignment'});}
      playing.add(b.id);
    }
  }
  if (c&&c.round===1&&!server.byesChecked) {
    server.byesChecked=true;
    server.byes=c.bracket.filter(m=>m.bye).length;
    for(const p of room.students.values()) if (p.wins||p.inventory?.changePasses) server.byeRewards++;
  }
  if (phase==='RESULTS'&&r.drainAt!==null) {
    server.drainBudgetMs=45000+r.clockMs-r.drainAt;
    server.lastWinBudgetMs=45000+r.lastWinAt-r.drainAt;
  }
}
for (const method of ['tick','dispatch']) {
  const real=Room.prototype[method];
  Room.prototype[method]=function(...args) {
    const value=real.apply(this,args);
    observe(this);
    return value;
  };
}
process.on('message',message=>{
  if(message==='begin'){begin();process.send({ready:true});}
  if(message==='finish'){
    clearInterval(timer); sample(); delay.disable();
    Object.assign(server,{rssEnd:mb(process.memoryUsage().rss),loopP95:Math.ceil(delay.percentile(95)/1e6),
      loopMax:Math.ceil(delay.max/1e6),rooms:game.rooms.size,sockets:game.wss.clients.size});
    process.send({server,starts:[...starts]});
    server=null;starts=null;
  }
});

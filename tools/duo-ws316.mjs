// Local only. Node 24, real server and WebSockets. One process owns both
// server and clients. Class fixtures replace only the forge draws and clock.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {channel} from 'node:diagnostics_channel';
import {createGameServer} from '../apps/server/index.js';
import {DUO_LIMIT} from '../apps/server/league316.js';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {validateReplayRecord} from '../packages/replay/frame-codec.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {TestPeer} from './ws-client.js';

const mixed=process.argv.includes('--mixed'),paced=process.argv.includes('--paced');
const root=process.env.DUO_WS_OUTPUT??'docs/evidence-v3.16.0/ws';
const delivery=channel('ballforge.delivery');
const round=n=>Math.round(n*1000)/1000;
function percentiles(values){
  const xs=[...values].sort((a,b)=>a-b);
  const at=p=>round(xs[Math.max(0,Math.ceil(xs.length*p)-1)]);
  return xs.length?{n:xs.length,p50:at(.5),p95:at(.95),p99:at(.99),max:at(1)}:{n:0};
}
const originalNow=Date.now;
const classes=['sig_potential','sig_meteor','sig_daesong','sig_slot','sig_golden','sig_daldong',
  'sig_twin_shadow','summoner','sig_polarity','sig_eclosion','sig_paint','sig_warlord','gravity',
  'sig_balloon','sig_golden_spin','sig_rebound','sig_mason','sig_pendulum','muhahan','crimson'];
const party=p=>p.state?.room.duo;
const team=p=>p.state?.room.teamFinal;
const row=p=>team(p).matches.find(m=>m.matchId===team(p).currentMatchId);
const roundFields=p=>({matchId:team(p).currentMatchId,stageRevision:team(p).stageRevision});

async function run(n){
  const compressed=n===28||process.env.DUO_WS_COMPRESS==='1';
  const start=performance.now(),log={mixed,paced,students:n,connections:n+1,revision:SIGNATURE_HANDSHAKE,node:process.version,
    compressed,setup:'127.0.0.1, real WS, accelerated application time, isolated Lv.20/23 builds, shared server and clients process',
    commands:0,expectedRejections:[],maxPacket:0,bytes:0,frames:0,league:[],finals:[]};
  let now=originalNow();
  Date.now=()=>now;
  const password=randomUUID();
  const app=createGameServer({production:false,password,origins:[]});
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  const peers=new Set(),students=[],acks=[],sendTimes=[],samples=[],leagueCosts=[],finalCosts=[],leagueBehind=[];
  let teacher,code,r,failed,confirmed;
  let retiredBytes=0;
  const wire=()=>retiredBytes+[...peers].reduce((sum,p)=>sum+p.ws._socket.bytesRead,0);
  const onDelivery=x=>{if(x.ms!=null)sendTimes.push(x.ms);};
  delivery.subscribe(onDelivery);
  const every=f=>[...peers].every(f);
  async function pump(step){
    if(failed)throw failed;
    now+=step;
    await sleep(paced?step:compressed?64:21);
    samples.push(process.memoryUsage.rss()/1048576);
  }
  async function until(f,label,step=100){
    const end=performance.now()+(paced?130000:40000);
    while(!f()){
      if(performance.now()>end||r?.teamFinal?.stage==='void')
        throw Error('Waiting for '+label+' in '+r?.phase+'/'+r?.teamFinal?.stage+': '+(r?.teamFinal?.lastFailure??'timeout'));
      await pump(step);
    }
    if(failed)throw failed;
  }
  const phase=x=>until(()=>every(p=>p.state?.room.phase===x),x);
  const stage=x=>until(()=>every(p=>team(p)?.stage===x),x);
  async function send(p,type,data={},commandId=randomUUID()){
    const t=performance.now();
    const out=await p.send(type,{connectionEpoch:p.epoch,phaseRevision:p.state?.room.phaseRevision,
      formationRevision:party(p)?.formationRevision,...data},commandId,15000).catch(error=>{
        error.message=type+': '+error.message;
        throw error;
      });
    acks.push(performance.now()-t);
    log.commands++;
    if(type!=='replay'){
      await p.until(()=>p.acks.has(commandId),15000);
      p.acks.delete(commandId);
    }
    return out;
  }
  async function reject(p,type,data){
    await assert.rejects(send(p,type,data),e=>{
      assert.doesNotMatch(e.message,/timed out|timeout|disconnected/i);
      log.expectedRejections.push(e.message);
      return true;
    });
  }
  async function connect(kind,data){
    const p=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws',{perMessageDeflate:compressed});
    p.acks=new Set();p.observed=new Map();
    p.ws.on('close',()=>{if(peers.has(p))failed=Error('unexpected socket closure');});
    p.ws.on('message',raw=>{
      const m=JSON.parse(raw);
      if(m.ackCommandId)p.acks.add(m.ackCommandId);
      const b=m.room?.battle??m.battle,a=b?.arenas?.[0];
      log.maxPacket=Math.max(log.maxPacket,raw.length);
      log.bytes+=raw.length;
      if(m.room?.duo&&/"(inventory|lastForge|tickets|socket|token|classOffer|hiddenOffer|correctAnswer|aiPolicy)":/.test(JSON.stringify(m.room.duo)))
        failed=Error('Private payload in shared view');
      if(m.room?.duo?.invite&&(!m.room.duo.invite.seats.some(s=>s.id===m.me.id)||m.me.role==='teacher'))
        failed=Error('Invitation visible outside match');
      if(a){
        log.frames++;
        const required=mixed&&team(p)?.stage&&row(p)?.kind!=='regular'?2:4;
        if(a.balls.length!==required||new Set(a.balls.map(s=>s.id)).size!==required)failed=Error('Seat count mismatch');
        if(!p.observed.has(a.id))p.observed.set(a.id,new Set());
        // An actor-only state after e.g. teamSkipResult is not a broadcast.
        if(!m.ackCommandId)p.observed.get(a.id).add(a.tick);
        p.arena=a;
      }
    });
    const auth=await send(p,kind,{...SIGNATURE_HANDSHAKE,...data});
    p.id=auth.playerId;p.epoch=auth.connectionEpoch;p.token=auth.token;
    peers.add(p);
    return p;
  }
  async function reconnect(p){
    retiredBytes+=p.ws._socket.bytesRead;
    peers.delete(p);
    const closed=once(p.ws,'close');
    p.ws.close();
    await closed;
    const replacement=await connect('resume',{code,token:p.token});
    assert.equal(replacement.id,p.id);
    assert.ok(replacement.epoch>p.epoch);
    students[students.indexOf(p)]=replacement;
    return replacement;
  }
  async function prepare(){
    teacher=await connect('create',{password});
    code=teacher.state.room.code;
    r=app.rooms.get(code);
    await send(teacher,'settings',{partyMode:mixed?'solo':'duo',formationSeconds:60,mode:'ranking',finalMode:'black_white'});
    students.push(...await Promise.all(Array.from({length:n},(_,i)=>connect('join',{code,name:'학생'+(i+1)}))));
    const free=n===27?11:1;
    if(mixed){
      await until(()=>every(p=>p.state.room.players.length===n),'solo roster');
      await send(teacher,'start');
    }else{
      await until(()=>every(p=>party(p)?.roster.length===n),'roster');
      assert.equal(app.wss.clients.size,n+1);
      await send(teacher,'formation.start');
      const synced=()=>until(()=>every(p=>party(p)?.formationRevision===r.duo.formationRevision),'roster revision');
      await synced();
      for(let i=0;i<free;i++){
        const a=students[i*2],b=students[i*2+1];
        const {pairId}=await send(a,'pair.request',{targetId:b.id});
        await until(()=>party(b).pair?.id===pairId,'pair offer');
        await send(b,'pair.accept',{pairId});
        await synced();
      }
      if(n===27)now+=60000;
      else await send(teacher,'formation.close');
      await until(()=>every(p=>party(p)?.phase==='review'),'review');
      assert.equal(party(teacher).duos.length,Math.ceil(n/2));
      assert.equal(party(teacher).duos.filter(d=>d.source==='free').length,free);
      assert.equal(party(teacher).duos.flatMap(d=>d.seats).filter(s=>s.ai).length,n%2);
      const allIds=party(teacher).duos.flatMap(d=>d.seats).filter(s=>!s.ai).map(s=>s.id).sort();
      assert.deepEqual(allIds,students.map(p=>p.id).sort());
      await send(teacher,'formation.confirm');
    }
    await phase('QUIZ');
    if(!mixed)confirmed=party(teacher).duos.map(d=>d.seats.map(s=>s.id).sort().join('+'));
    await Promise.all(students.map(async p=>{
      const q=p.state.me.question;
      const receipt=await send(p,'answer',{questionId:q.id,attemptId:q.attemptId,answerId:r.students.get(p.id).rankingQuestion.correctAnswer.id});
      assert.equal(receipt.awarded,2);
    }));
    await send(teacher,'advance',{confirm:true});
    await phase('FORGE');
    // Deliberate high-growth stress fixture, not an exposed WS command.
    for(const [i,p] of students.entries()){
      const s=r.students.get(p.id);
      const b=s.inventory.slots[0];
      Object.assign(b,signaturePreset(classes[i%classes.length],19,['abc','bca','cab'][i%3],i%2?'a':'b',i%3?3:0,i%3?'abc'[i%3]:null));
    }
    await send(teacher,'advance',{confirm:true});
    await phase('ACTIVE');
    if(!mixed)log.groups={free,duos:party(teacher).duos.length,bots:n%2};
  }
  async function league(){
    const groups=party(teacher).duos;
    const pairs=[];
    const find=s=>students.find(p=>p.id===s.id);
    for(let i=0;i<Math.floor(groups.length/2);i++){
      const a=groups[i],b=groups[groups.length-1-i];
      const pupils=[...a.seats,...b.seats].filter(s=>!s.ai).map(find);
      const issuer=a.seats.find(s=>!s.ai);
      pairs.push({pupils,issuer:find(issuer),target:b.id});
    }
    const first=pairs[0];
    const cancelled=await send(first.issuer,'duo.challenge',{duoId:first.target});
    await until(()=>first.pupils.every(p=>party(p).invite?.id===cancelled.inviteId),'four seats');
    await reject(teacher,'duo.consent',cancelled);
    await send(first.issuer,'duo.withdraw',cancelled);
    assert.equal(r.ranking.active.size,0);
    await Promise.all(pairs.map(async pair=>{
      pair.ask=await send(pair.issuer,'duo.challenge',{duoId:pair.target});
    }));
    await until(()=>pairs.every(x=>x.pupils.every(p=>party(p).invite?.id===x.ask.inviteId)),'private offers');
    await Promise.all(pairs.flatMap(x=>x.pupils.filter(p=>p!==x.issuer).slice(1).map(p=>send(p,'duo.consent',x.ask))));
    assert.equal(r.ranking.active.size,0);
    await Promise.all(pairs.map(x=>send(x.pupils.find(p=>p!==x.issuer),'duo.consent',x.ask)));
    assert.equal(r.ranking.active.size,Math.min(DUO_LIMIT,pairs.length));
    log.concurrency=r.ranking.active.size;
    log.queued=r.duo.invites.ready.size;
    const current=()=>[...r.ranking.active.values()][0];
    await until(()=>current()?.arena.tick>=5,'actual simulation',125);
    const playing=students.find(p=>p.id===current().builds[0].id);
    const matchId=current().id;
    const restored=await reconnect(playing);
    await until(()=>restored.arena?.id===matchId&&restored.arena.tick>0,'reconnect tick');
    log.rejoinTick=restored.arena.tick;
    const seeds=new Map();
    const measure=r.ranking.tick.bind(r.ranking);
    r.ranking.tick=at=>{
      const matches=[...r.ranking.active.values()];
      for(const m of matches)if(!seeds.has(m.id))seeds.set(m.id,m.seed);
      const before=matches.map(m=>m.arena.tick);
      const t=performance.now();
      const out=measure(at);
      const elapsed=performance.now()-t;
      const count=Math.max(0,...matches.map((m,i)=>m.arena.tick-before[i]));
      if(count){
        leagueCosts.push(elapsed/count);
        for(const m of matches)if(!m.arena.done&&m.playAt<r.ranking.clockMs)
          leagueBehind.push(Math.max(0,Math.floor((r.ranking.clockMs-m.playAt)*.06)-m.arena.tick));
      }
      return out;
    };
    await until(()=>!r.ranking.active.size&&!r.duo.invites.ready.size,'league settled',200);
    assert.equal(r.ranking.completed.size,pairs.length);
    assert.equal(r.duo.completed.size,pairs.length);
    const rows=r.duo.standings();
    assert.ok(rows.every(x=>x.officialLeagueMatches<=1));
    assert.equal(rows.reduce((n,x)=>n+x.activityPoints,0),6*pairs.length);
    for(const {summary:s,bytes} of r.ranking.records.values()){
      assert.equal(s.status,'complete');
      assert.equal(s.players.length,4);
      log.league.push({seed:seeds.get(s.matchId),seats:s.players.map(x=>[x.classId,x.level+1+(x.prestige??0),Boolean(x.ai)]),winner:s.winnerTeamId,reason:s.reason,tick:s.durationTicks,archive:bytes.length});
    }
    await send(teacher,'endSession',{confirm:true});
  }
  async function playFinal(){
    await stage('reveal-ready');
    await send(teacher,'teamReveal',roundFields(teacher));
    await stage('revealing');
    await send(teacher,'teamReveal',roundFields(teacher));
    await stage('ready');
    const total=mixed?3:Math.floor(Math.ceil(n/2)/2);
    assert.equal(team(teacher).matches.length,total);
    const groups=confirmed;
    const played=new Set();
    if(mixed)assert.deepEqual(team(teacher).matches.map(x=>[x.kind,x.points]),[['regular',2],['vice1',2],['captain',3]]);
    let lost=0,expected=0;
    for(let i=0;i<total;i++){
      await stage('ready');
      const m=row(teacher),id=m.matchId;
      const seats=m.sides.flat();
      const doubles=!mixed||i===0;
      assert.equal(seats.length,doubles?4:2);
      if(mixed)for(const p of seats){assert.ok(!played.has(p.id));played.add(p.id);}
      else for(const pair of m.sides)assert.ok(groups.includes(pair.map(s=>s.id).sort().join('+')));
      const players=students.filter(p=>seats.some(s=>s.id===p.id));
      if(m.kind==='captain')await send(teacher,'teamSetPoints',{...roundFields(teacher),points:5});
      await send(teacher,'teamStartMatch',roundFields(teacher));
      if(doubles){
        await stage('consent');
        const accept=()=>players.map(p=>({p,inviteId:party(p).invite.id}));
        if(i===0){
          const [{p,inviteId}]=accept();
          await send(p,'duo.withdraw',{inviteId});
          await until(()=>team(teacher).consent?.status==='expired','expired');
          await send(teacher,'teamStartMatch',roundFields(teacher));
          await until(()=>players.every(x=>party(x).invite?.id&&party(x).invite.id!==inviteId),'re-issued');
        }
        const actions=accept();
        await Promise.all(actions.slice(1).map(({p,inviteId})=>send(p,'duo.consent',{inviteId})));
        assert.equal(r.teamFinal.stage,'consent');
        await send(actions[0].p,'duo.consent',{inviteId:actions[0].inviteId});
      }
      await stage('countdown');
      await stage('live');
      await until(()=>every(p=>p.arena?.id===id&&p.arena.tick>0),'all students watching');
      if(i===0&&n===28){
        const at=performance.now(),from=r.teamFinal.arena.tick;
        let prev=at;
        const frames=log.frames,bytes=log.bytes,wireBytes=wire(),sent=sendTimes.length;
        const startTick=r.teamFinal.arena.tick;
        while(performance.now()-at<4000&&r.teamFinal.stage==='live'){
          await sleep(15);
          const t=performance.now();
          now+=Math.round(t-prev);
          prev=t;
        }
        log.realTime={wallMs:round(performance.now()-at),combatTicks:r.teamFinal.arena.tick-from,
          frames:log.frames-frames,bytes:log.bytes-bytes,wireBytes:wire()-wireBytes,deliveryMs:percentiles(sendTimes.slice(sent))};
        // Let all messages generated during this wall-time sample reach the receivers.
        const endTick=r.teamFinal.arena.tick;
        await sleep(300);
        const sampleTicks=[...teacher.observed.get(id)].filter(t=>t>startTick&&t<=endTick);
        log.realTime.broadcastTicks=sampleTicks.length;
        log.realTime.notReceivedByOthers=sampleTicks.reduce((sum,t)=>sum+students.filter(p=>!p.observed.get(id).has(t)).length,0);
      }
      if(r.teamFinal.stage==='live'){
        const key=randomUUID(),data=roundFields(teacher);
        const receipt=await send(teacher,'teamSkipResult',data,key);
        assert.deepEqual(await send(teacher,'teamSkipResult',data,key),receipt);
      }
      await stage('holding');
      const outcome=teacher.arena.outcome;
      assert.ok(teacher.arena.done&&(doubles?outcome?.winnerTeamId:outcome?.winnerId));
      for(const p of peers){
        assert.deepEqual(p.arena.outcome,outcome);
        for(const t of teacher.observed.get(id))if(!p.observed.get(id).has(t))lost++;
        expected+=teacher.observed.get(id).size;
      }
      await stage('result');
      const replay=await send(teacher,'replay',{matchId:id});
      const {workingBytes}=validateReplayRecord(replay);
      assert.deepEqual(unpackFrame(replay.frames.at(-1)).outcome,outcome);
      if(doubles)assert.equal(replay.summary.winnerTeamId,outcome.winnerTeamId);
      else assert.equal(replay.summary.winnerId,outcome.winnerId);
      assert.equal(replay.team.points,row(teacher).lockedPoints);
      assert.ok(every(p=>row(p).winnerTeam===replay.team.winnerTeam));
      log.finals.push({seed:replay.snapshot.seed,seats:replay.snapshot.frozenBuilds.map(x=>[x.classId,x.level+1+(x.prestige??0),Boolean(x.ai)]),winner:doubles?outcome.winnerTeamId:replay.team.winnerTeam,reason:outcome.reason,
        decisionTick:outcome.decisionTick??teacher.arena.tick,score:team(teacher).score,viewerCount:peers.size,workingBytes});
      await send(teacher,'teamNext',roundFields(teacher));
    }
    if(mixed)assert.equal(played.size,n);
    await phase('RESULTS');
    log.finalBoard={...team(teacher).score,winnerTeam:team(teacher).winnerTeam,missedHostTicks:lost,hostTickComparisons:expected};
    assert.ok(every(p=>team(p).winnerTeam===log.finalBoard.winnerTeam));
    assert.equal(log.league.length,r.duo.completed.size);
  }
  try{
    await prepare();
    if(mixed)await send(teacher,'endSession',{confirm:true});
    else await league();
    if(!process.env.DUO_WS_LEAGUE_ONLY){
      await stage('reveal-ready');
      const tick=r.teamFinal.tick.bind(r.teamFinal);
      r.teamFinal.tick=(at,scheduled)=>{
        const a=r.teamFinal.arena,prior=a?.tick;
        const t=performance.now(),v=tick(at,scheduled);
        if(a&&a.tick>prior)finalCosts.push((performance.now()-t)/(a.tick-prior));
        return v;
      };
      await playFinal();
    }
    Object.assign(log,{wireBytes:wire(),result:'PASS',durationSeconds:round((performance.now()-start)/1000),
      ackMs:percentiles(acks),deliveryMs:percentiles(sendTimes),leagueMsPerAdvancedTick:percentiles(leagueCosts),
      leagueTicksBehind:percentiles(leagueBehind),finalMsPerAdvancedTick:percentiles(finalCosts),sampledPeakRssMiB:round(Math.max(...samples))});
    await mkdir(root,{recursive:true});
    await writeFile(root+(mixed?'/mixed-':paced?'/paced-':'/duo-')+n+'.json',JSON.stringify(log,null,2)+'\n');
    console.log(n,log.result,log.finals.length,'finals',log.ackMs.p95,'ms ACK p95',log.sampledPeakRssMiB,'MiB');
  }catch(e){
    console.error('n',n,r?.phase,r?.teamFinal?.stage,r?.teamFinal?.lastFailure,r?.ranking?.metrics?.lastInvalid);
    throw e;
  }finally{
    delivery.unsubscribe(onDelivery);
    peers.clear();
    await app.close();
    Date.now=originalNow;
  }
}
const sizes=mixed?[8]:paced?[28]:process.argv.slice(2).map(Number);
for(const size of sizes.length?sizes:[20,21,26,27,28,30])await run(size);

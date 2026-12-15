// Stage C. The clients use only production protocol messages and replies.
// Run: node tools/classroom-live.mjs --out artifacts/classroom-350
import {fork} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {setTimeout as sleep} from 'node:timers/promises';
import {SIGNATURE_HANDSHAKE as handshake} from '../packages/protocol/index.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {cupFields} from './cup-controls.mjs';
import {signatureQuote,STREAK_MILESTONES} from '../packages/content/signature-economy.js';
import {BASE_TICKETS,TICKETS_PER_CORRECT} from '../packages/content/economy.js';
import {validateReplayRecord} from '../packages/replay/frame-codec.js';
import {TestPeer} from './ws-client.js';
import {studentPacketIssues} from './load-audit-v25.mjs';

const check=(ok,label)=>{if(!ok)throw new Error('check:'+label);};
const safe=err=>/^check:[\w.:/-]+$/.test(err?.message)?err.message.slice(6):'unexpected-error';
const p95=values=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]??null;
const max=values=>values.length?Math.max(...values):null;
const elapsed=t=>Math.ceil(performance.now()-t);
const view=p=>p.state.room;
const me=p=>p.state.me;
const slot=(p,index=0)=>me(p).inventory.slots[index];
const showing=(p,id)=>p.lastFrame?.arenas?.[0]?.id===id||view(p).battle?.arenas?.[0]?.id===id;

async function digest(){
  const hash=createHash('sha256');
  for (const root of ['apps/server','packages']) {
    for(const file of (await readdir(root,{recursive:true})).filter(f=>f.endsWith('.js')).sort()){
      hash.update(file.replaceAll('\\','/')).update((await readFile(root+'/'+file,'utf8')).replaceAll('\r',''));
    }
  }
  return hash.digest('hex');
}
async function target(staging) {
  if(staging) {
    const {CLASSROOM_ORIGIN:origin,CLASSROOM_WSS,CLASSROOM_PASSWORD:password,CLASSROOM_APPROVED_STAGING}=process.env;
    const u=new URL(CLASSROOM_WSS),o=new URL(origin);
    check(u.protocol==='wss:'&&u.href==='wss://'+u.host+'/ws'&&o.protocol==='https:'&&o.origin===origin,'invalid-staging-address');
    check(CLASSROOM_APPROVED_STAGING===u.hostname&&/(?:^|[.-])(?:staging|test|sandbox)[.-]/.test(u.hostname)&&password,'not-approved-staging');
    return {url:u.href,options:{origin},password};
  }
  const password=randomUUID();
  const child=fork(new URL('./classroom-server.mjs',import.meta.url),[],{
    stdio:['ignore','ignore','inherit','ipc'],env:{...process.env,CLASSROOM_PASSWORD:password}});
  try {
    const [{origin,cert,port}]=await Promise.race([once(child,'message'),
      once(child,'exit').then(()=>{throw Error('check:server-start');})]);
    return {child,url:'wss://127.0.0.1:'+port+'/ws',options:{origin,ca:cert},password};
  } catch(e) {child.kill();throw e;}
}
function observeServer(child) {
  if (!child) return {begin:async()=>{},finish:async()=>({})};
  const call=async message=>{
    const response=once(child,'message',{signal:AbortSignal.timeout(10000)});
    child.send(message);
    const [result]=await response;
    check(!result.fatal,result.fatal);
    return result;
  };
  return {begin:()=>call('begin'),finish:()=>call('finish')};
}

function classroom(endpoint,size,mode,round) {
  const tournament=mode==='tournament',pairs=Math.floor(size/2);
  const a={size,mode,round,status:'FAIL',commands:0,acks:0,missed:0,rejected:0,late:0,
    disconnects:0,injected:0,privacy:0,receipts:0,incorrectDebits:0,incorrectAwards:0,
    mismatches:0,duplicateSettlements:0,replays:0,matches:0,queueNotice:false,
    ackMs:{},firstQueueMs:[],restoreMs:[],createdAt:new Date().toISOString()};
  const peers=[],open=new Set(),views=new Map(),matches=new Map(),accounts=new Map();
  let teacher,guest,code,closing=false,fatal;
  const failure=new Promise((_,reject)=>{fatal=label=>reject(Error('check:'+label));});
  const server=observeServer(endpoint.child);
  const onExit=()=>fatal('server-exit');
  const onMessage=message=>{if(message.fatal)fatal(message.fatal);};
  endpoint.child?.on('exit',onExit).on('message',onMessage);
  const all=fn=>Promise.all(peers.map(fn));
  const everyone=()=>[teacher,...peers,...guest?[guest]:[]];
  const wait=async(p,condition,label,limit=15000)=>{
    try{await p.until(condition,limit);}catch{throw Error('check:wait-'+label);}
  };
  const phase=(name,timeout)=>Promise.all(everyone().map(p=>wait(p,x=>view(x).phase===name,name,timeout)));
  const ledger=(ok,category,label)=>{
    if(!ok){a[category]++;fatal(label);}
  };
  function inspect(p,packet) {
    const id=p.id;
    if(!id)return;
    const battle=packet.room?.battle??packet.battle, cup=battle?.cupPresentation;
    const problems=studentPacketIssues(packet,id);
    if(cup){
      const focus=battle.arenas[0],own=battle.matches.find(m=>!m.done&&m.ids.includes(id));
      if(own&&cup.stage==='round-live'&&own.id!==focus?.id)problems.push('missing-own');
      if(problems.includes('foreign-arena')&&battle.arenas.length===1&&!own&&
         battle.matches.some(m=>m.id===focus.id&&m.id===cup.selectedMatchId&&
           m.ids.length===2&&m.ids.every(pid=>focus.balls.some(b=>b.id===pid))))
        problems.splice(problems.indexOf('foreign-arena'),1);
      if(['round-intro','finished'].includes(cup.stage)&&focus)problems.push('unexpected-stage-arena');
    }
    if(packet.room?.players?.some(r=>['review','pendingSlots','wrongAnswers','acceptedHidden'].some(k=>k in r)))problems.push('private-roster');
    if(problems.length){a.privacy+=problems.length;fatal(problems[0]);}
    const arena=(packet.room?.battle??packet.battle)?.arenas?.[0];
    if(arena&&arena.balls.some(b=>b.id===id)) {
      if(!views.has(arena.id))views.set(arena.id,new Map());
      const row=views.get(arena.id);
      if(!row.has(id))row.set(id,Date.now());
    }
    if(packet.type!=='state')return;
    if(packet.room.phase==='RESULTS')a.studentsReceivedAt=Date.now();
    if(packet.room.ranking?.queueNotice)a.queueNotice=true;
    if(tournament)return;
    const user=packet.me;
    for(const m of [...user.recentMatches??[]].reverse()){
      ledger(m.status==='complete'&&m.winnerId&&m.players.some(x=>x.id===id),'mismatches','invalid-settlement');
      const record=matches.get(m.matchId)??{winner:m.winnerId,hash:m.finalHash,seen:new Set()};
      ledger(m.winnerId===record.winner&&record.hash===m.finalHash,'mismatches','settlement-disagreement');
      if(record.seen.has(id))continue;
      record.seen.add(id);matches.set(m.matchId,record);
      const row=accounts.get(id)??{rating:user.initialRating,wins:0,losses:0};
      const own=m.players.find(x=>x.id===id);
      ledger(row.rating===own.ratingBefore&&own.ratingBefore+own.delta===own.ratingAfter&&
        m.players[0].delta+m.players[1].delta===0,'duplicateSettlements','settlement-chain');
      row.rating=own.ratingAfter;
      row[m.winnerId===id?'wins':'losses']++;
      accounts.set(id,row);
    }
  }
  async function send(p,type,fields={}) {
    a.commands++;
    const t=performance.now();
    try {
      const data=await p.send(type,fields,randomUUID(),15000);
      const ms=elapsed(t);a.acks++;
      (a.ackMs[type]??=[]).push(ms);
      if(ms>15000)a.late++;
      if(type==='queue'&&!p.queued){p.queued=true;a.firstQueueMs.push(ms);}
      return data;
    } catch(e) {
      if(e.message.startsWith('ack timeout'))a.missed++;
      else a.rejected++;
      throw Error('check:command-'+type);
    }
  }
  const control=type=>send(teacher,type,{confirm:true,phaseRevision:view(teacher).phaseRevision,...cupFields(view(teacher))});
  async function join(type,fields,host=false){
    const p=await TestPeer.connect(endpoint.url,{...endpoint.options,handshakeTimeout:10000,
      rejectUnauthorized:true,followRedirects:false,perMessageDeflate:true});
    open.add(p);
    p.ws.on('error',()=>fatal('socket-error'));
    p.ws.on('close',status=>{
      open.delete(p);
      if(!(closing&&status===4002||p.injected&&status===4001)){a.disconnects++;fatal('unexpected-close');}
    });
    p.ws.on('message',raw=>{
      const packet=JSON.parse(raw);
      if(packet.type==='ack'&&packet.data?.playerId)p.id=packet.data.playerId;
      if(!host)inspect(p,packet);
    });
    const identity=await send(p,type,{...handshake,...fields});
    p.token=identity.token;
    await wait(p,x=>x.state?.me.id===identity.playerId&&x.state.me.role===(host?'teacher':'student'),'identity');
    return p;
  }
  async function restore(p){
    const host=p===teacher,index=peers.indexOf(p),before=me(p),run=view(p).runId;
    p.injected=true;a.injected++;
    p.ws.close(4001);
    await once(p.ws,'close');
    const t=performance.now(),next=await join('resume',{code,token:p.token},host);
    a.restoreMs.push(elapsed(t));
    check(next.id===p.id&&view(next).runId===run,'restored-identity');
    if(host)teacher=next;
    else{
      check(before.inventory.tickets===me(next).inventory.tickets&&slot(next).instanceId===slot(p).instanceId&&
        slot(next).classId===slot(p).classId,'restored-inventory');
      next.queued=p.queued;peers[index]=next;
    }
    return next;
  }
  async function quiz(p){
    const {question:q,answered,inventory,quizStreak,claimedStreakMilestones}=me(p);
    const result=await send(p,'answer',{questionId:q.id,attemptId:q.attemptId,answerId:q.answers[0].id});
    await wait(p,x=>me(x).answered>answered,'quiz');
    const streak=result.correct?quizStreak+1:0;
    const bonus=Number(STREAK_MILESTONES.includes(streak)&&!claimedStreakMilestones.includes(streak));
    const reward=result.correct?TICKETS_PER_CORRECT+bonus:0;
    ledger(result.streak===streak&&result.streakBonus===bonus,'incorrectAwards','quiz-streak');
    ledger(result.awarded===reward&&me(p).answered===answered+1&&me(p).inventory.tickets===inventory.tickets+reward,'incorrectAwards','quiz-award');
  }
  async function enhance(p,i,index=0){
    const b=slot(p,index),quote=signatureQuote(b,false),before=me(p).inventory.tickets;
    const receipt=await send(p,'enhance',{...signatureRef(b),quote,protect:false});
    const {resultId}=receipt;
    await wait(p,x=>slot(x,index).lastForge?.resultId===resultId,'forge');
    a.receipts++;
    ledger(me(p).inventory.tickets===before-quote.totalCost,'incorrectDebits','debit');
    await sleep(receipt.readyAt-receipt.createdAt+100);
    await send(p,'ackForge',{...signatureRef(slot(p,index)),resultId});
    await wait(p,x=>slot(x,index).lastForge?.acknowledged,'forge-ack');
    if(receipt.success){
      const choices=receipt.immutableCandidates.classes,classId=choices[i%choices.length];
      await send(p,'chooseClass',{...signatureRef(slot(p,index)),resultId,classId});
      await wait(p,x=>slot(x,index).classId===classId&&!slot(x,index).pendingChoice,'choice');
    }
  }
  async function watch(matchId){
    await send(teacher,'watch',{matchId,...cupFields(view(teacher))});
    await wait(teacher,p=>showing(p,matchId),'watch');
  }
  async function replayWave(){
    await all(async p=>{
      const m=me(p).recentMatches[0];
      if(!m)return;
      const data=await send(p,'replay',{matchId:m.matchId});
      validateReplayRecord(data);
      ledger(data.summary.status==='complete'&&data.summary.finalHash===m.finalHash&&
        data.summary.winnerId===m.winnerId&&data.summary.matchId===m.matchId,'mismatches','replay');
      a.replays++;
    });
  }
  async function ranking(){
    await phase('ACTIVE');
    const activeAt=Date.now();
    check(view(teacher).settings.sessionMinutes===15,'session-length');
    const queue=async p=>{
      await send(p,'queue',signatureRef(slot(p)));
      await wait(p,x=>!!(me(x).currentMatch||me(x).queue),'queue');
    };
    await all(queue);
    await wait(teacher,x=>view(x).ranking.matches.length===pairs&&view(x).ranking.queued===size%2,'initial-wave');
    await all(p=>wait(p,x=>me(x).queue||me(x).currentMatch&&showing(x,me(x).currentMatch),'arena'));
    const first=view(teacher).ranking.matches,ids=first.flatMap(x=>x.ids);
    check(new Set(ids).size===pairs*2,'unique-wave');
    a.initialMatches=first.length;a.initialWaiting=view(teacher).ranking.queued;
    const waiting=peers.find(p=>!ids.includes(p.id));
    if(waiting){
      await send(waiting,'cancelQueue');
      await wait(waiting,x=>!me(x).queue&&!slot(x).locked,'cancel');
      await queue(waiting);
      check(!!me(waiting).queue,'odd-requeued');a.oddRequeued=true;
    }
    if(round!==1){
      await watch(first[0].id);await watch(first.at(-1).id);
      const live=await restore(peers.find(p=>p.id===first[0].ids[0]));
      await wait(live,x=>me(x).currentMatch===first[0].id&&showing(x,first[0].id),'live-restored');
      await restore(teacher);
      await all(quiz);
      await send(live,'createBall',{slotId:1,generation:me(live).inventory.generations[1]});
      await wait(live,p=>!!slot(p,1),'reserve');
      await enhance(live,1,1);
      check(me(live).currentMatch===first[0].id&&slot(live).locked,'reserve-while-playing');
      await send(live,'selectSlot',signatureRef(slot(live)));
      await wait(live,p=>me(p).inventory.selectedSlotId===0,'return-slot');
      a.reserveEnhanced=true;
      // Allow the waiting pupil to take the next available opponent. Do not
      // re-queue clients from a stale state after an ACK or during a replay.
      const repeating=()=>peers.every(p=>me(p).achievements.matches>=2);
      let checkpoint=false;
      while(view(teacher).phase==='ACTIVE'){
        const time=view(teacher).ranking.remainingMs;
        check(Date.now()-activeAt<(round===2?300000:1020000),'session-timeout');
        if(round===2&&repeating())break;
        if(time>5000){
          if(!checkpoint&&peers.every(p=>me(p).achievements.matches>0)){
            await replayWave();checkpoint=true;
          }
          const free=peers.filter(p=>!me(p).queue&&!me(p).currentMatch&&!slot(p).locked);
          await Promise.all(free.map(queue));
        }
        await sleep(300);
      }
      check(checkpoint&&repeating(),'repeated');
      a.allRepeated=true;
      if(waiting){check(me(waiting).achievements.matches>0,'odd-paired');a.oddPaired=true;}
    }
    if(round!==3)await control('endSession');
    await phase('DRAINING');
    a.activeWallMs=Date.now()-activeAt;
    await phase('RESULTS',65000);
    const final=view(teacher).results.ranking;
    check(matches.size>=pairs&&matches.size===views.size&&final.length===accounts.size,'ranking-count');
    for(const m of matches.values())check(m.seen.size===2,'both-settled');
    for(const p of peers){
      const user=me(p),row=accounts.get(p.id),rank=final.find(x=>x.id===p.id);
      ledger(isDeepStrictEqual(view(p).results.ranking,final)&&!user.currentMatch&&!user.queue&&!slot(p).locked,
        'mismatches','ranking-final');
      ledger((row?.wins??0)===user.wins&&(row?.losses??0)===user.losses&&
        user.wins+user.losses===user.achievements.matches&&row?.rating===rank?.rating&&
        (!row||user.rating===row.rating),'duplicateSettlements','ranking-account');
      ledger(!('changePasses' in user.inventory),'incorrectAwards','ranking-pass');
    }
    a.matches=matches.size;
    await replayWave();
  }
  async function elimination(){
    await phase('LOCKED');
    const frame=view(teacher).battle;
    a.byes=frame.bracket.filter(m=>m.bye).length;
    check(a.byes===2**Math.ceil(Math.log2(size))-size,'byes');
    for(const p of peers){
      const actual=view(teacher).players.find(x=>x.id===p.id);
      check(me(p).entryPreview.displayLevel===actual.level+1&&me(p).entryPreview.ballName===actual.ballName,'entry-preview');
      ledger(!me(p).wins&&!me(p).inventory.changePasses,'incorrectAwards','bye-award');
    }
    await phase('BATTLE');
    const matches=view(teacher).battle.matches,[first]=matches,last=matches.at(-1);
    const playing=await restore(peers.find(p=>p.id===first.ids[0]));
    await wait(playing,x=>showing(x,first.id),'live-restored');
    check(!frame.arenas.length&&frame.cupPresentation.stage==='round-intro','initial-bracket');
    await watch(first.id);await watch(last.id);
    const waiting=peers.find(p=>!matches.some(m=>m.ids.includes(p.id)));
    if(waiting)await wait(waiting,p=>p.lastFrame?.broadcast?.id===last.id&&p.lastFrame.arenas[0]?.id===last.id,'broadcast');
    await control('pause');await wait(teacher,p=>view(p).paused,'pause');
    await restore(teacher);check(view(teacher).paused,'teacher-paused');
    check(view(teacher).battle.cupPresentation.selectedMatchId===last.id,'manual-restored');
    await control('resumeGame');await wait(teacher,p=>!view(p).paused,'resume');
    if(round===2&&size<30){
      guest=await join('join',{code,name:'검증지각'});
      check(me(guest).waiting&&!me(guest).inventory,'late-join');
      a.lateWaiting=true;
    }
    async function nextRound(number){
      await wait(teacher,p=>{
        const cp=view(p).battle?.cupPresentation;
        return cp?.round===number&&cp.stage==='round-results'&&cp.canAdvance;
      },'round '+number+' results',240000);
      await control('advance');
    }
    await nextRound(1);
    await wait(teacher,p=>view(p).battle.round>=2,'second-round',360000);
    const retired=view(teacher).battle.bracket.find(m=>m.done&&!m.bye);
    const eliminated=peers.find(p=>retired.ids.includes(p.id)&&retired.winnerId!==p.id);
    await send(eliminated,'cheer',{emoji:'🔥'});
    await Promise.all(everyone().map(p=>wait(p,x=>view(x).cheers?.length===1,'cheer')));
    a.cheerRecipients=everyone().length;
    for(let i=2;i<=Math.ceil(Math.log2(size));i++)await nextRound(i);
    await phase('RESULTS',720000);
    const final=view(teacher).results.tournament,bracket=view(teacher).battle.bracket;
    const real=bracket.filter(m=>!m.bye);
    check(real.length===size-1&&real.every(m=>m.done&&m.ids.includes(m.winnerId))&&
      new Set(real.map(m=>m.id)).size===real.length,'bracket-count');
    check(final.length===size&&final[0].id===real.at(-1).winnerId&&final.filter(r=>r.rank===1).length===1,'champion');
    for(const p of peers){
      const wins=real.filter(m=>m.winnerId===p.id).length;
      ledger(wins===final.find(r=>r.id===p.id)?.wins,'duplicateSettlements','tournament-wins');
      ledger(!('changePasses' in me(p).inventory),'incorrectAwards','tournament-pass');
      ledger(isDeepStrictEqual(view(p).results.tournament,final)&&!slot(p).locked&&me(p).recentMatches.length>0,'mismatches','tournament-final');
      for(const m of me(p).recentMatches){
        const b=real.find(x=>x.id===m.matchId);
        ledger(b?.winnerId===m.winnerId&&b.ids.includes(p.id),'mismatches','tournament-match');
      }
    }
    a.matches=real.length;
  }
  async function run(){
    await server.begin();
    teacher=await join('create',{password:endpoint.password},true);code=view(teacher).code;
    await send(teacher,'settings',{mode,finalTournament:false});
    for(let i=0;i<size;i++)peers.push(await join('join',{code,name:'검증'+(i+1)}));
    await send(teacher,'start');await phase('QUIZ');
    const runId=view(teacher).runId;
    await all(quiz);
    await control('advance');await phase('FORGE');
    await all((p,i)=>enhance(p,i));
    if(tournament)await all(p=>send(p,'selectBattleSlot',signatureRef(slot(p))));
    await control('advance');
    if(tournament)await elimination();else await ranking();
    await send(teacher,'rematch');await phase('LOBBY');
    check(everyone().every(p=>view(p).runId!==runId&&!me(p).waiting),'rematch');
    await send(teacher,'start');await phase('QUIZ');
    for(const p of [...peers,...guest?[guest]:[]]){
      const u=me(p);
      check(!('changePasses' in u.inventory)&&!u.quizStreak&&!u.claimedStreakMilestones.length&&u.inventory.tickets===BASE_TICKETS&&
        !u.answered&&!u.recentMatches.length&&!u.wins&&!u.losses&&!slot(p).locked,'rematch-reset');
    }
    a.rematch=true;closing=true;
    const closed=Promise.all(everyone().map(p=>once(p.ws,'close')));
    await send(teacher,'close');
    await closed;
    await sleep(150);
    check(!open.size,'residual-connections');
  }
  return async()=>{
    try {
      await Promise.race([run(),failure]);
      a.status='PASS';
    }catch(e){
      a.failure=safe(e);
      a.trace=e.stack?.match(/classroom-live\.mjs:(\d+):/)?.[1];
    }finally{
      for(const p of open)p.ws.terminate();
      endpoint.child?.off('exit',onExit).off('message',onMessage);
      if(!endpoint.child||endpoint.child.connected)try{
        const {server:info,starts}=await server.finish();
        if(info){
          a.server=info;
          a.firstArenaMs=starts.flatMap(([id,at])=>[...views.get(id)?.values()??[]].map(t=>t-at));
          a.resultsMs=a.studentsReceivedAt-info.phases.RESULTS;
          if(!tournament)a.drainWallMs=info.phases.RESULTS-info.phases.DRAINING;
          if(a.status==='PASS'){
            check(!info.rooms&&!info.sockets&&!info.byeRewards&&!info.voids&&!info.duplicateAssignments,'server-invariants');
            check(a.matches===info.completed&&a.firstArenaMs.length===2*a.matches,'personal-views');
            check(a.firstArenaMs.every(ms=>ms>=0)&&a.resultsMs>=0,'clock');
            if(!tournament){
              if(round===1)check(info.drainMatches===pairs,'end-under-load');
              if(round===3)check(info.sessionMs>=900000,'natural-end');
              check(info.lastWinBudgetMs<=45000,'drain-limit');
            }
          }
        }
      }catch(e){a.status='FAIL';a.failure??=safe(e);}
      a.finishedAt=new Date().toISOString();
    }
    return a;
  };
}

function summary(a){
  const s=a.server??{},t=s.phases??{};
  return {students:a.size,mode:a.mode,round:a.round,status:a.status,commands:a.commands,acks:a.acks,
    ackPercent:+(100*a.acks/a.commands).toFixed(2),missing:a.missed,late:a.late,rejected:a.rejected,
    queueP95:p95(a.firstQueueMs),answerP95:p95(a.ackMs.answer??[]),enhanceP95:p95(a.ackMs.enhance??[]),
    chooseClassP95:p95(a.ackMs.chooseClass??[]),watchP95:p95(a.ackMs.watch??[]),replayP95:p95(a.ackMs.replay??[]),
    arenaP95:p95(a.firstArenaMs??[]),arenaMax:max(a.firstArenaMs??[]),injected:a.injected,restoreP95:p95(a.restoreMs),
    matches:a.matches,concurrent:s.matchesPeak,waiting:a.initialWaiting,byes:a.byes,replays:a.replays,
    activeAt:t.ACTIVE??t.BATTLE,drainAt:t.DRAINING,lastSettlement:s.settlement,resultsAt:t.RESULTS,
    studentsAt:a.studentsReceivedAt,drainWallMs:a.drainWallMs,resultsMs:a.resultsMs,
    rssPeak:s.rssPeak,heapPeak:s.heapPeak,freeMin:s.freeMin,cpuPeak:s.cpuPeak,loopP95:s.loopP95,loopMax:s.loopMax,
    backlogPeak:s.backlogPeak,storedPeak:s.storedPeak,recordBytesPeak:s.recordBytesPeak,rooms:s.rooms,sockets:s.sockets,
    disconnects:a.disconnects,privacy:a.privacy,wrongDebits:a.incorrectDebits,wrongAwards:a.incorrectAwards,
    duplicateAssignments:s.duplicateAssignments,duplicateSettlements:a.duplicateSettlements,mismatches:a.mismatches,voids:s.voids};
}
function saveCsv(out,items){
  const rows=items.map(summary);
  return writeFile(out+'/classroom.csv',[Object.keys(rows[0]),...rows.map(row=>Object.values(row))].map(row=>row.join(',')).join('\n')+'\n');
}
async function main(){
  const {values:{out,staging,resume,pilot,impact}}=parseArgs({options:{
    out:{type:'string'},staging:{type:'boolean'},resume:{type:'boolean'},pilot:{type:'string'},impact:{type:'boolean'}}});
  check(out,'output-required');
  const planned=[];
  for(const size of [20,25,30])for(const mode of ['ranking','tournament'])for(const round of (impact?[2]:[1,2,3]))planned.push([size,mode,round]);
  if(impact){
    check(!staging&&!pilot,'impact-local-only');
    // Run an individual load case after a failed or interrupted local run.
    if(process.env.IMPACT_CASE){
      const item=planned.find(x=>x.join('-')===process.env.IMPACT_CASE);
      check(item,'unknown-impact-case');planned.splice(0,planned.length,item);
    }
  }
  if(pilot){
    check(!staging&&/^[4-9]-(ranking|tournament)-[12]$/.test(pilot),'local-pilot-only');
    const [size,mode,round]=pilot.split('-');
    planned.splice(0,planned.length,[Number(size),mode,Number(round)]);
  }
  await mkdir(out+'/runs',{recursive:true});
  const source=await digest(),kind=staging?'staging':'loopback',items=[];
  const endpoint=await target(staging);
  try{
    for(const args of planned) {
      const key=args.join('-'),path=out+'/runs/'+key+'.json';
      const old=await readFile(path,'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;});
      if(old){
        const previous=JSON.parse(old);
        check(resume&&previous.status==='PASS'&&!previous.exceeded?.length&&previous.source===source&&previous.kind===kind,'existing-record');
        items.push(previous);continue;
      }
      console.log('Running',key,new Date().toISOString());
      const a=await classroom(endpoint,...args)();
      Object.assign(a,{source,kind,node:process.version,protocol:handshake.version,pilot:!!pilot,impact:!!impact});
      const row=summary(a);
      a.exceeded=['queueP95','answerP95','enhanceP95','chooseClassP95','watchP95','arenaP95','restoreP95','resultsMs']
        .filter(k=>row[k]>({arenaP95:2000,restoreP95:5000,resultsMs:3000}[k]??1000));
      items.push(a);
      await writeFile(path,JSON.stringify(a)+'\n',{flag:'wx'});
      await saveCsv(out,items);
      console.log(a.status,key,a.failure??'',a.trace??'',a.exceeded,a.matches,'matches',a.commands,'commands');
      if(a.status!=='PASS'||a.exceeded.length){
        process.exitCode=1;
        if(!impact||a.status!=='PASS')break;
      }
    }
  }finally{endpoint.child?.disconnect();}
}
main().catch(e=>{console.error(safe(e));process.exitCode=1;});

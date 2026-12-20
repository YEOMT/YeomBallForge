// node tools/team-ws-v312.mjs [20 21 30 modes]  — isolated loopback, synthetic names only.
// Only the application clock and the forge draw are controlled. The production runner
// still dispatches every command, advances combat at 60 Hz and sends real WS packets.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {createGameServer} from '../apps/server/index.js';
import {unpackFrame} from '../apps/server/replay-record.js';
import {SIGNATURE_HANDSHAKE,MAX_PAYLOAD} from '../packages/protocol/index.js';
import {signatureQuote,signatureResetQuote} from '../packages/content/signature-economy.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {validateReplayRecord} from '../packages/replay/frame-codec.js';
import {TestPeer} from './ws-client.js';

const output=new URL(process.env.BALLFORGE_WS_EVIDENCE??'../docs/evidence-v3.15.0/ws/',import.meta.url);
const originalNow=Date.now;
let now=originalNow();
const slot=p=>p.state.me.inventory.slots[0],ref=p=>signatureRef(slot(p));
const phaseOf=p=>p.state.room.phase;
const view=p=>p.state.room.teamFinal;
const current=p=>view(p).matches.find(m=>m.matchId===view(p).currentMatchId);
const fields=p=>({matchId:view(p).currentMatchId,stageRevision:view(p).stageRevision,
  phaseRevision:p.state.room.phaseRevision,runId:p.state.room.runId});

async function run(mode,count){
  const cpu=process.cpuUsage(),memory=[],latency=[];
  const team=mode==='black_white',standalone=mode==='tournament';
  const password=randomUUID(),app=createGameServer({password,production:false,origins:[]});
  const peers=new Set(),students=[],start=performance.now();
  const log={mode,students:count,node:process.version,handshake:SIGNATURE_HANDSHAKE,
    transport:'WebSocket 127.0.0.1, no compression, stepped Date.now, production tick loop',
    commands:0,rejections:[],maxPacketBytes:0,replayChunks:0,battlePackets:0};
  let teacher,room,code,closing=false,interrupted;
  async function wait(check,label,ms=100){
    memory.push(process.memoryUsage.rss()/1048576);
    const limit=performance.now()+20000;
    while(!check()){
      if(interrupted)throw interrupted;
      if(performance.now()>limit)throw Error('timeout '+label+' '+room?.phase+' '+room?.teamFinal?.stage);
      now+=ms;
      await sleep(21);
    }
  }
  const every=check=>[...peers].every(check);
  const phase=name=>wait(()=>every(p=>phaseOf(p)===name),'phase '+name,150);
  const stage=(name,step=125)=>wait(()=>every(p=>view(p)?.stage===name),'stage '+name,step);
  async function send(p,type,data={},id=randomUUID()){
    log.commands++;
    const start=performance.now();
    const result=await p.send(type,{phaseRevision:p.state?.room.phaseRevision,connectionEpoch:p.epoch,...data},id,10000);
    latency.push(performance.now()-start);
    if(!['replay','close'].includes(type)){
      await p.until(()=>p.acks.has(id),10000);
      p.acks.delete(id);
    }
    return result;
  }
  async function reject(p,type,data,label){
    await assert.rejects(send(p,type,data),err=>{
      assert.doesNotMatch(err.message,/timeout|closed|disconnect/i);
      log.rejections.push({label,role:p.state.me.role,type,message:err.message});
      return true;
    });
  }
  async function connect(host,values){
    const p=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws',{perMessageDeflate:false});
    p.acks=new Set();
    p.ws.on('close',()=>{if(!closing&&peers.has(p))interrupted=Error('unexpected socket closure');});
    p.ws.on('message',raw=>{
      log.maxPacketBytes=Math.max(log.maxPacketBytes,raw.length);
      const msg=JSON.parse(raw);
      if(msg.ackCommandId)p.acks.add(msg.ackCommandId);
      if(msg.type==='battle'){
        log.battlePackets++;
        if(msg.battle.mode==='team')log.maxTeamFrameBytes=Math.max(log.maxTeamFrameBytes??0,raw.length);
      }
      if(msg.type==='replayChunk')log.replayChunks++;
      const b=msg.battle??msg.room?.battle;
      if(b)p.battle=b;
      if(!team)return;
      const f=msg.room?.teamFinal;
      if(b?.arenas?.length>1)interrupted=Error('more than one arena visible');
      if(!f)return;
      if(f.stage!=='finished'&&('winnerTeam' in f||'captainWinner' in f))interrupted=Error('early team award');
      if(!host&&!f.revealed&&(f.teams?.some(t=>t.members?.length)||f.matches?.length||f.currentMatchId||
          b?.arenas?.length||b?.matches?.length))
        interrupted=Error('unrevealed roster exposed');
      if(/"(inventory|tickets|token|hiddenOffer|correctAnswer|quizLedger|socket|lastForge)":/.test(JSON.stringify(f)))
        interrupted=Error('private team data exposed');
      if(msg.room.players.some(s=>s.inventory||s.hiddenOffer||s.token))interrupted=Error('private player data exposed');
    });
    const ack=await send(p,values.token?'resume':host?'create':'join',{...SIGNATURE_HANDSHAKE,...values});
    p.id=ack.playerId;p.epoch=ack.connectionEpoch;p.token=ack.token;
    assert.equal(p.state.me.id,p.id);
    peers.add(p);
    return p;
  }
  async function reconnect(p){
    peers.delete(p);
    const closed=once(p.ws,'close');
    p.ws.close(4001);await closed;
    const next=await connect(p===teacher,{code,token:p.token});
    assert.equal(next.id,p.id);assert.ok(next.epoch>p.epoch);
    assert.deepEqual(next.state.me.inventory,p.state.me.inventory);
    if(p!==teacher)students[students.indexOf(p)]=next;
    return next;
  }

  async function prepare(){
    teacher=await connect(true,{password});
    code=teacher.state.room.code;room=app.rooms.get(code);
    const settings=standalone?{mode:'tournament'}:{mode:'ranking',finalMode:mode};
    await send(teacher,'settings',settings);
    const join=i=>connect(false,{code,name:'참가자'+String(i).padStart(2,'0')});
    students.push(await join(1));
    if(team){
      await reject(teacher,'start',{},'single entrant');
      await reject(students[0],'settings',{finalMode:'league_only'},'student settings');
    }
    students.push(...await Promise.all(Array.from({length:count-1},(_,i)=>join(i+2))));
    await wait(()=>every(p=>p.state.room.players.length===count),'full lobby');
    log.connections=app.wss.clients.size;
    assert.equal(log.connections,count+1);
    if(!standalone)assert.ok(every(p=>p.state.room.settings.finalMode===mode));
    await send(teacher,'start');await phase('QUIZ');
    await reject(teacher,'settings',{finalMode:'league_only'},'cannot switch after start');
    await Promise.all(students.map(async p=>{
      const {question}=p.state.me;
      const answerId=room.students.get(p.id).rankingQuestion.correctAnswer.id;
      const receipt=await send(p,'answer',{questionId:question.id,attemptId:question.attemptId,answerId});
      assert.ok(receipt.correct&&receipt.awarded===2);
    }));
    await send(teacher,'advance',{confirm:true});await phase('FORGE');
    const p=students[0];
    assert.equal(p.state.me.inventory.slots.length,2);
    const extra={slotId:1,generation:p.state.me.inventory.generations[1]};
    if(team){
      await reject(p,'createBall',extra,'slot 1');
      for(const type of ['selectSlot','selectBattleSlot','storageLock','deleteBall','enhance','resetBall','queue','challenge']){
        await reject(p,type,{...ref(p),...extra,enabled:true,protect:false,quote:signatureQuote(slot(p))},'slot 1');
      }
      await reject(p,'deleteBall',ref(p),'sole slot');
      assert.ok(students.every(s=>s.state.me.inventory.slots[1]===null));
      assert.ok(students.every(s=>!s.state.me.goals?.some(g=>g.id==='two-profiles')));
      await growth(p);
    }else{
      await send(p,'createBall',extra);
      assert.ok(p.state.me.inventory.slots[1]);log.twoSlots=true;
    }
    await send(teacher,'advance',{confirm:true});
  }

  async function growth(p){
    // Deterministic success and hidden offer. No fixtures replace slot or combat data.
    room.signatureDraw=()=>0;room.signatureCandidateDraw=()=>.999;
    for(let i=2;i<=5;i++){
      const receipt=await send(p,'enhance',{...ref(p),quote:signatureQuote(slot(p)),protect:false});
      assert.equal(receipt.displayLevel,i);assert.ok(receipt.success);
      const {resultId}=receipt;
      now+=500;
      await send(p,'ackForge',{...ref(p),resultId});
      if(i===2)await send(p,'chooseClass',{...ref(p),resultId,classId:'sig_potential'});
      if(i===3)await send(p,'chooseAugment',{...ref(p),resultId,pick:'b'});
      if(i===5){
        const {offerId,candidates:[,,classId]}=slot(p).hiddenOffer;
        await reject(p,'resetBall',{...ref(p),confirm:true,quote:signatureResetQuote(slot(p))},'hidden decision pending');
        await send(p,'hidden',{...ref(p),resultId,offerId,accept:true,classId});
        assert.ok(slot(p).hidden&&slot(p).classId===classId&&slot(p).level===1);
        log.hiddenAccepted=classId;
      }
    }
    for(const i of [3,4]){
      const {resultId}=await send(p,'enhance',{...ref(p),quote:signatureQuote(slot(p)),protect:false});
      now+=500;
      await send(p,'ackForge',{...ref(p),resultId});
      if(i===3)await send(p,'chooseAugment',{...ref(p),resultId,pick:'c'});
    }
    const quote=signatureResetQuote(slot(p)),before=p.state.me.inventory.tickets,commandId=randomUUID();
    assert.ok(quote.refundedTickets>0);
    const data={...ref(p),confirm:true,quote};
    const reset=await send(p,'resetBall',data,commandId);
    assert.deepEqual(await send(p,'resetBall',data,commandId),reset);
    assert.equal(p.state.me.inventory.tickets,before+quote.refundedTickets);
    assert.equal(slot(p).level,0);
    await reject(p,'chooseClass',{...ref(p),resultId:reset.resultId,classId:'sig_potential'},'reset is not a paid offer');
    const paid=await send(p,'enhance',{...ref(p),quote:signatureQuote(slot(p)),protect:false});
    now+=500;await send(p,'ackForge',{...ref(p),resultId:paid.resultId});
    const initial=slot(p).classOffer;
    const reroll={...ref(p),resultId:paid.resultId};
    const key=randomUUID(),rolled=await send(p,'rerollClass',reroll,key);
    assert.deepEqual(await send(p,'rerollClass',reroll,key),rolled);
    assert.equal(initial.candidates.filter(id=>slot(p).classOffer.candidates.includes(id)).length,1);
    await reject(p,'rerollClass',{...ref(p),resultId:paid.resultId},'one reroll');
    await send(p,'chooseClass',{...ref(p),resultId:paid.resultId,classId:slot(p).classOffer.candidates[1]});
    log.resetRefund=quote.refundedTickets;
    // Different normal classes and mirror candidates via the real selection command.
    const jobs=['sig_daesong','sig_meteor','sig_potential','sig_paint','sig_polarity','sig_pure_basic'];
    const others=students.slice(1,-1);
    const receipts=await Promise.all(others.map(s=>send(s,'enhance',{...ref(s),quote:signatureQuote(slot(s)),protect:false})));
    now+=500;
    await Promise.all(others.map(async(s,i)=>{
      const {resultId}=receipts[i];
      await send(s,'ackForge',{...ref(s),resultId});
      await send(s,'chooseClass',{...ref(s),resultId,classId:jobs[i%jobs.length]});
    }));
    // Deliberately leave one first class choice unfinished to exercise fallback.
    const unfinished=students.at(-1);
    await send(unfinished,'enhance',{...ref(unfinished),quote:signatureQuote(slot(unfinished)),protect:false});
    assert.equal(slot(unfinished).pendingChoice,'class');
    log.pendingSelection=true;
  }

  async function closeLeague(){
    await phase('ACTIVE');
    const [p,q]=count===2?students:students.slice(1,3);
    const invite=await send(p,'challenge',{...ref(p),targetId:q.id});
    await wait(()=>q.state.me.incomingChallenge?.inviteId===invite.inviteId,'private invite');
    assert.equal(room.ranking.active.size,0);
    await send(q,'challengeRespond',{inviteId:invite.inviteId,accept:true});
    await wait(()=>room.ranking.active.size===1,'accepted duel');
    await send(teacher,'endSession',{confirm:true});
    await phase('DRAINING');
    assert.ok(!room.teamFinal&&room.ranking.active.size===1);
    await reject(p,'enhance',{...ref(p),protect:false,quote:signatureQuote(slot(p))},'draining');
    await wait(()=>room.ranking.completed.size===1,'drain settled',175);
    await wait(()=>p.state.me.recentMatches?.length,'league receipt',150);
    const league=p.state.me.recentMatches[0];
    assert.equal(league.status,'complete');
    log.league='1 consented duel settled during DRAINING';
    return league;
  }

  async function legacy(){
    const cup=mode!=='league_only';
    if(cup){
      await phase('BATTLE');
      const cp=()=>teacher.battle?.cupPresentation;
      log.rounds=[];
      await wait(()=>cp()?.stage==='round-live','cup live',80);
      const start=cp(),matchId=teacher.battle.matches[0].id;
      await send(teacher,'watch',{stageId:start.stageId,channelRevision:start.channelRevision,matchId});
      await wait(()=>cp()?.canSkip&&cp().selectedMatchId===matchId,'cup ready for skip',100);
      const control={stageId:cp().stageId,channelRevision:cp().channelRevision,round:cp().round,matchId,runId:room.runId};
      await reject(students[0],'cupSkipResult',control,'student skip');
      const key=randomUUID(),ack=await send(teacher,'cupSkipResult',control,key);
      assert.deepEqual(await send(teacher,'cupSkipResult',control,key),ack);
      await wait(()=>cp()?.skipHold,'official hold',60);
      assert.equal(teacher.battle.arenas[0].id,matchId);
      assert.ok(teacher.battle.arenas[0].done);log.selectedSkip=true;
      while(phaseOf(teacher)==='BATTLE'){
        await wait(()=>cp()?.stage==='round-results'&&cp().canAdvance,'cup round',200);
        const {stageId,channelRevision,round}=cp();
        log.rounds.push(round);
        await send(teacher,'advance',{stageId,channelRevision,confirm:true});
      }
    }
    await phase('RESULTS');
    const {results}=teacher.state.room;
    assert.ok(every(p=>!view(p)));
    if(cup){
      assert.equal(results.tournament.length,count);
      assert.equal(room.completedDuels.size,count-1);
      assert.ok(results.awards.tournament.length);
    }else assert.equal(results.ranking.length,2);
    if(!standalone)assert.equal(results.awards.league.length,2);
    if(mode==='individual_tournament')assert.equal(results.awards.combined.length,2);
    log.awards=Object.keys(results.awards);
  }

  async function championship(league){
    await stage('reveal-ready');
    assert.equal(phaseOf(teacher),'LOCKED');
    const standings=room.ranking.finalStandings;
    assert.equal(standings.length,count);
    assert.equal(standings.filter(s=>s.officialLeagueMatches===0).length,count-2);
    const frozen=structuredClone(standings);
    assert.ok(students.every(p=>!view(p).revealed&&!view(p).matches?.length));
    await reject(students[0],'teamReveal',fields(students[0]),'student reveal');
    if(count===21){
      const observer=await connect(false,{code,name:'늦은관객'});
      assert.equal(observer.state.me.waiting,true);
      assert.ok(!view(observer).revealed);
      log.observer=true;
    }
    const hidden=fields(teacher),key=randomUUID();
    const reveal=await send(teacher,'teamReveal',hidden,key);
    assert.deepEqual(await send(teacher,'teamReveal',hidden,key),reveal);
    await stage('revealing');
    await reject(teacher,'teamReveal',hidden,'delayed reveal');
    if(count===21)await send(teacher,'teamReveal',fields(teacher));
    await stage('ready');
    assert.equal(phaseOf(teacher),'BATTLE');
    const {teams,matches}=view(teacher),m=Math.floor(count/2);
    const black=teams.find(t=>t.id==='black').members,white=teams.find(t=>t.id==='white').members;
    const members=[...black,...white],byId=new Map(members.map(r=>[r.id,r]));
    assert.equal(byId.size,count);
    for(const [id,rows] of [['black',black],['white',white]]){
      const grades=frozen.filter(r=>[0,1].includes(r.rank%4)===(id==='black'));
      assert.deepEqual(rows.map(r=>r.id),grades.map(r=>r.id));
      assert.deepEqual(rows.map(r=>r.leagueRank),grades.map(r=>r.rank));
      assert.deepEqual(rows.filter(r=>r.reserve).map(r=>r.id),grades.slice(m).map(r=>r.id));
      const eligible=rows.filter(r=>!r.reserve);
      const captain=[...eligible].sort((a,b)=>b.displayLevel-a.displayLevel||a.leagueRank-b.leagueRank)[0];
      assert.equal(captain.role,'captain');
      const others=eligible.filter(r=>r!==captain);
      assert.equal(others[0].role,'vice1');
      assert.equal(others[1].role,m===3?'regular':'vice2');
      assert.deepEqual(matches.map(r=>r[id+'Id']),[...others.reverse(),captain].map(r=>r.id));
    }
    assert.equal(matches.length,m);
    assert.equal(members.find(r=>r.id===students.at(-1).id).displayLevel,1);
    assert.ok(every(p=>JSON.stringify(view(p).teams)===JSON.stringify(teams)));
    log.draft={black:black.map(r=>r.leagueRank),white:white.map(r=>r.leagueRank),
      reserve:members.filter(r=>r.reserve).map(r=>r.leagueRank),
      matches:matches.length,officialLeagueEntrants:2,fallback:'unfinished class → Lv.1'};
    await reject(teacher,'advance',{confirm:true},'cannot advance a personal cup');
    const student=students[0];
    await reject(student,'enhance',{...ref(student),protect:false,quote:signatureQuote(slot(student))},'frozen build');
    for(const type of ['teamSetPoints','teamStartMatch','teamNext']){
      await reject(student,type,{...fields(student),points:3},'student control');
    }
    const score={black:0,white:0},starts=new Set(),played=new Set();
    const scoreIs=s=>s?.black===score.black&&s?.white===score.white;
    log.matches=[];
    log.maxTeamFrameBytes=0;
    for(let i=0;i<m;i++){
      await stage('ready');
      const match=current(teacher);
      const {matchId,kind,points,blackId,whiteId}=match;
      assert.equal(matchId,matches[i].matchId);
      assert.equal(match.order,i+1);
      assert.equal(points,kind==='regular'?1:kind==='captain'?3:2);
      assert.ok(every(p=>scoreIs(view(p).score)&&current(p).matchId===matchId));
      assert.ok(!played.has(blackId)&&!played.has(whiteId));
      played.add(blackId);played.add(whiteId);
      const changes=[points];
      if(i===0){
        if(kind==='regular')await reject(teacher,'teamSetPoints',{...fields(teacher),points:2},'regular fixed');
        for(const [key,value] of Object.entries({runId:'old',matchId:'wrong',phaseRevision:-1,stageRevision:-1})){
          await reject(teacher,'teamStartMatch',{...fields(teacher),[key]:value},'stale '+key);
          await reject(teacher,'teamStartMatch',{...fields(teacher),[key]:undefined},'missing '+key);
        }
      }
      if(kind!=='regular'){
        await reject(students[1],'teamSetPoints',{...fields(students[1]),points:3},'student point adjustment');
        const stale=fields(teacher);
        for(const value of [kind==='captain'?1:0,kind==='captain'?6:5,2.5,'3']){
          await reject(teacher,'teamSetPoints',{...fields(teacher),points:value},'invalid points');
        }
        for(const value of kind==='captain'?[2,5]:kind==='vice2'?[4,3]:[1,2]){
          const id=randomUUID(),data={...fields(teacher),points:value};
          const ack=await send(teacher,'teamSetPoints',data,id);
          const revision=view(teacher).stageRevision;
          assert.deepEqual(await send(teacher,'teamSetPoints',data,id),ack);
          assert.equal(view(teacher).stageRevision,revision);
          await wait(()=>every(p=>current(p)?.points===value&&view(p).stageRevision===revision),'points broadcast');
          changes.push(value);
        }
        await reject(teacher,'teamStartMatch',stale,'outdated point approval');
        await reject(teacher,'teamSetPoints',{...fields(teacher),matchId:matches[i-1].matchId,points:3},'earlier match');
      }
      const locked=changes.at(-1),start=fields(teacher),command=randomUUID();
      const ack=await send(teacher,'teamStartMatch',start,command);
      assert.deepEqual(await send(teacher,'teamStartMatch',start,command),ack);
      await stage('countdown');
      assert.equal(current(teacher).lockedPoints,locked);
      assert.ok(every(p=>current(p).lockedPoints===locked));
      await reject(teacher,'teamStartMatch',fields(teacher),'second start');
      await reject(teacher,'teamSetPoints',{...fields(teacher),points:3},'countdown lock');
      if(i===0){
        assert.ok(teacher.battle.countdownRemainingMs>0);
        await send(teacher,'pause');await wait(()=>every(p=>p.state.room.paused),'paused countdown');
        const left=view(teacher).remainingMs;
        now+=5000;
        await wait(()=>every(p=>p.state.room.serverTime>=now-600),'countdown clock');
        assert.equal(view(teacher).remainingMs,left);
        await send(teacher,'resumeGame');
      }
      await stage('live');
      await wait(()=>every(p=>p.battle?.arenas?.[0]?.tick>0&&p.battle.arenas[0].id===matchId),'live participants',180);
      const frame=teacher.battle;
      assert.equal(frame.mode,'team');
      assert.ok(frame.playbackId&&!starts.has(frame.playbackId));starts.add(frame.playbackId);
      assert.deepEqual(frame.arenas[0].balls.map(b=>b.id).sort(),[blackId,whiteId].sort());
      if(i===0){
        await reject(teacher,'teamNext',fields(teacher),'live');
        await reject(teacher,'teamSetPoints',{...fields(teacher),points:2},'live lock');
        const fan=students.find(p=>byId.get(p.id).reserve)??students.find(p=>![blackId,whiteId].includes(p.id));
        await send(fan,'cheer',{emoji:'🔥'});
        await wait(()=>every(p=>p.state.room.cheers.some(c=>c.emoji==='🔥')),'cheer');
        log.cheer=byId.get(fan.id).role;
        await send(teacher,'pause');
        await wait(()=>every(p=>p.state.room.paused),'paused live');
        const tick=room.teamFinal.arena.tick;
        const fighter=students.find(p=>p.id===blackId);
        const restored=await reconnect(fighter);
        teacher=await reconnect(teacher);
        now+=5000;
        await wait(()=>every(p=>p.state.room.serverTime>=now-600),'paused live clock');
        assert.equal(room.teamFinal.arena.tick,tick);
        for(const p of [restored,teacher]){
          assert.equal(p.battle.arenas[0].tick,tick);
          assert.deepEqual(view(p).teams,teams);
          assert.ok(scoreIs(view(p).score));
        }
        log.liveReconnect={student:true,teacher:true,pausedTick:tick,pausedMs:5000};
        await send(teacher,'resumeGame');
      }
      await reject(students[0],'teamSkipResult',fields(students[0]),'teacher only');
      const skipData=fields(teacher),skipKey=randomUUID();
      const skip=await send(teacher,'teamSkipResult',skipData,skipKey);
      assert.deepEqual(await send(teacher,'teamSkipResult',skipData,skipKey),skip);
      await reject(teacher,'teamSkipResult',skipData,'stale skip');
      await stage('holding',100);
      const terminal=teacher.battle.arenas[0];
      assert.ok(terminal.done);
      const winning=terminal.outcome.winnerId;
      assert.ok([blackId,whiteId].includes(winning));
      const side=winning===blackId?'black':'white';
      score[side]+=locked;
      assert.ok(every(p=>scoreIs(view(p).score)));
      assert.ok(every(p=>p.battle.arenas[0].outcome.winnerId===winning));
      await reject(teacher,'teamNext',fields(teacher),'winner hold');
      assert.ok(view(teacher).remainingMs>0);
      if(i===0){
        // Countdown/live locks have already been checked above. Even a
        // ceremonial skip during the winner hold must remain impossible.
        await reject(teacher,'teamSetPoints',{...fields(teacher),points:3},'winner hold');
      }
      await stage('result',550);
      assert.ok(every(p=>current(p)?.winnerId===winning&&current(p).winnerTeam===side));
      assert.ok(every(p=>scoreIs(view(p).score)));
      await reject(teacher,'teamSetPoints',{...fields(teacher),points:3},'settled');
      const record=await send(teacher,'replay',{matchId});
      const {workingBytes}=validateReplayRecord(record);
      const final=unpackFrame(record.frames.at(-1));
      assert.equal(final.outcome.winnerId,winning);
      assert.equal(record.team.points,locked);assert.equal(record.team.winnerTeam,side);
      assert.ok(scoreIs(record.team.score));
      log.matches.push({order:i+1,kind,blackRank:byId.get(blackId).leagueRank,
        whiteRank:byId.get(whiteId).leagueRank,pointSequence:changes,locked,
        ticks:final.tick,winner:side,score:{...score},replayBytes:workingBytes,recipients:peers.size});
      const next=fields(teacher),key=randomUUID();
      const step=await send(teacher,'teamNext',next,key);
      assert.deepEqual(await send(teacher,'teamNext',next,key),step);
      if(i<m-1)await reject(teacher,'teamNext',next,'late next');
    }
    await stage('finished');await phase('RESULTS');
    const winner=score.black===score.white?log.matches.at(-1).winner:score.black>score.white?'black':'white';
    assert.ok(every(p=>scoreIs(view(p).score)&&view(p).winnerTeam===winner&&
      view(p).tieBreak===(score.black===score.white?'captain':'score')));
    assert.ok(every(p=>!p.state.room.results.tournament&&!p.state.room.results.awards?.combined));
    assert.deepEqual(room.ranking.finalStandings,frozen);
    assert.equal(played.size,2*m);
    assert.ok(members.every(r=>r.reserve===!played.has(r.id)));
    assert.ok(students.every(p=>!slot(p).locked&&p.state.me.inventory.slots[1]===null));
    assert.ok(students.every(p=>{
      const r=frozen.find(s=>s.id===p.id);
      return p.state.me.rating===r.rating&&p.state.me.activityPoints===r.activityPoints;
    }));
    const recent=await send(students[0],'replay',{matchId:matches.at(-1).matchId});
    assert.equal(recent.team.winnerTeam,log.matches.at(-1).winner);
    await reject(teacher,'replay',{matchId:matches[0].matchId},'archive bound');
    const replay=await send(students[1],'replay',{matchId:league.matchId});
    assert.equal(replay.finalHash,league.finalHash);
    log.final={score,winner,tieBreak:view(teacher).tieBreak,played:played.size,
      leagueUnchanged:true,leagueReplayPreserved:true,recipients:peers.size};
  }
  try{
    app.server.listen(0,'127.0.0.1');
    await once(app.server,'listening');
    await prepare();
    const league=standalone?null:await closeLeague();
    if(team)await championship(league);else await legacy();
    const runId=teacher.state.room.runId,settings=teacher.state.room.settings;
    await send(teacher,'rematch');await phase('LOBBY');
    assert.ok(every(p=>p.state.room.runId!==runId&&!view(p)));
    assert.deepEqual(teacher.state.room.settings,settings);
    assert.ok(!room.ranking&&!room.competition&&!room.teamFinal);
    await send(teacher,'start');await phase('QUIZ');
    assert.ok(students.every(p=>slot(p).classId==='basic'&&!p.state.me.inventory.slots[1]));
    log.rematch=true;
    closing=true;
    await send(teacher,'close');
    await wait(()=>!app.wss.clients.size&&!app.rooms.size,'server cleanup');
    if(interrupted)throw interrupted;
    assert.ok(log.maxPacketBytes<=MAX_PAYLOAD);
    log.elapsedMs=Math.round(performance.now()-start);
    const usage=process.cpuUsage(cpu);
    latency.sort((a,b)=>a-b);
    log.performance={cpuMs:(usage.user+usage.system)/1000,sampledPeakRssMiB:Math.max(...memory),
      commands:latency.length,p95AckMs:latency[Math.ceil(latency.length*.95)-1],maxAckMs:latency.at(-1)};
    log.status='PASS';
    const file=team?'team-'+count:mode+'-'+count;
    await mkdir(output,{recursive:true});
    await writeFile(new URL(file+'.json',output),JSON.stringify(log,null,2)+'\n');
    console.log(file,log.status,log.elapsedMs+'ms',log.maxPacketBytes+'B',log.matches?.length??log.rounds,log.final??log.awards);
  }catch(error){
    console.error(mode,count,'phase',room?.phase,'stage',room?.teamFinal?.stage,
      'done',log.matches?.length,'acks/rejections',log.commands,log.rejections.length);
    throw error;
  }finally{
    closing=true;
    for(const p of peers)p.disconnect();
    await app.close();
  }
}

const args=process.argv.slice(2);
try{
  Date.now=()=>now;
  for(const opt of args.length?args:['modes','20','21','30']){
    if(opt==='2')await run('individual_tournament',2);
    else if(opt==='modes'){
      for(const route of ['tournament','individual_tournament','league_only'])await run(route,4);
    }else{
      assert.ok(['6','20','21','30'].includes(opt));
      await run('black_white',Number(opt));
    }
  }
}finally{Date.now=originalNow;}

import {rememberLeagueBalls} from './championship.js';
import {markGame,trackMoment,saveMoment} from './showreel324.js';
import {recordBattle} from './battle-awards.js';
import {startDuoMatch,commitDuo,DUO_FRAME_INTERVAL} from './league316.js';
import {effectiveDisplayLevel} from '../../packages/content/economy.js';
import {DuelInvites} from './duel-invites.js';
import { randomInt, randomUUID, createHash } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';
import { ensure, PREPARATION } from '../../packages/protocol/index.js';
import { tierOf, ECONOMY_VERSION,ECONOMY_RULES } from '../../packages/content/economy.js';
import { INVENTORY_SLOTS,createInventory, fundInventory, inventoryBuild, createBall, ensureInventoryCore, resetInventoryBall, deleteBall, setStorageLock, mutateBall,selectBall,selectBattleBall } from '../../packages/content/inventory.js';
import {quizTicketRules,signatureResetQuote,streakReward} from '../../packages/content/signature-economy.js';
import {signatureHiddenEligible,signatureBuild,validateSignatureRef,expireSignatureOffer,combatElement,signatureCombatFields} from '../../packages/content/signature-build.js';
import {choiceSlots,entryPreview,forgetSlot,freezeEntry,needsChoice,rememberEntry} from './tournament-entry.js';
import {LEAGUE_RULES,placementRating} from '../../packages/content/league.js';
import { buildReady, finalizeBuild } from '../../packages/content/forge.js';
import { createArena, stepArena, arenaSnapshot, RULESET_VERSION } from '../../packages/sim/index.js';
import {summarizeEvents,claritySummary} from '../../packages/sim/replay.js';
import {buildHighlights} from '../../packages/sim/highlights.js';
import {CONTENT_VERSION} from '../../packages/content/balls.js';
import {FeaturedMatches} from './broadcast.js';
import { assignQuestions, publicQuestion, shuffle } from './quiz.js';
import { forgeAction, FORGE_COMMANDS, CHOICE_COMMANDS, publicBuild } from './forge-actions.js';
import {packFrame,packLeagueFrame,healthSamples,recordedFrames} from './replay-record.js';
import {REPLAY_FRAME_ENCODING,validateReplayRecord,REPLAY_CODEC_LIMITS} from '../../packages/replay/frame-codec.js';

export const RANKING_RULES=Object.freeze({version:'2.6.0',initialRating:1000,k:LEAGUE_RULES.k,quizRepeatMs:90000,drainMs:45000,
  maxMatches:15,frameEveryTicks:6,recentMatches:3,recordMaxTicks:2400,recordMaxEvents:40000,
  maxRecordBytes:2*1024*1024,maxArchiveBytes:64*1024*1024,maxCommands:8192});
const clone=v=>structuredClone(v);
const finiteBody=b=>Number.isFinite(b.x)&&Number.isFinite(b.y)&&Number.isFinite(b.hp)&&
  Number.isFinite(b.vx)&&Number.isFinite(b.vy)&&Number.isFinite(b.kx)&&Number.isFinite(b.ky);
// A read-only history projection. Keep the complete frozen source on the
// participant; these identifiers never replace current inventory revisions.
const initialBuildSummary=b=>b?{...signatureCombatFields(b),slotId:b.slotId,instanceId:b.instanceId,level:b.level,
  ballId:b.ballId,classId:b.classId,path:b.path,element:combatElement(b),
  traitId:b.traitId??null,hiddenClass:b.hiddenClass??null}:null;
const validSlot=id=>Number.isInteger(id)&&id>=0&&id<INVENTORY_SLOTS;
const round=v=>Math.round(v*100)/100;
export function eloDelta(a,b,score,k=RANKING_RULES.k){const delta=Math.round(k*(score-1/(1+10**((b-a)/400))));return score===1?Math.max(1,delta):score===0?Math.min(-1,delta):delta;}

// Project the exact same values for the replay and rankAfter. Mutate neither
// participant until the complete record (including its summary) fits.
function projectActivity(p,opponent,valid){
  const prior=p.leagueOpponents.get(opponent.id)??0;
  const credit=valid&&prior<LEAGUE_RULES.perOpponent&&p.activityPoints<LEAGUE_RULES.perMatch*LEAGUE_RULES.maxCredits;
  return p.activityPoints+(credit?LEAGUE_RULES.perMatch:0);
}
const leagueFields=(p,rating=p.rating,activityPoints=p.activityPoints)=>({
  activityPoints,leagueScore:rating+activityPoints,officialLeagueMatches:p.wins+p.losses
});

export class RankingSession {
  constructor(room,now) {
    this.invites=new DuelInvites(this);
    this.paired=room.settings.partyMode==='duo';
    this.room=room;this.clockMs=0;this.lastAt=now;this.phaseEndAt=PREPARATION.quizMs;this.endAt=null;this.drainAt=null;
    this.tournament=room.settings.mode==='tournament'&&signatureBuild(room);
    this.teamMode=room.settings.mode==='ranking'&&room.settings.finalMode==='black_white'&&signatureBuild(room);
    this.finalTournament=!this.teamMode&&room.settings.mode==='ranking'&&room.settings.finalTournament===true&&signatureBuild(room);
    this.finalsStarted=false;this.leagueStandings=null;
    this.drainStartAt=null;
    this.finalStandings=null;
    this.lastWinAt=-Infinity;
    this.drainBacklogMs=0;
    this.seeded=false;this.seededAt=null;this.initialStandings=[];this.initialParticipants=room.active().map(p=>p.id);
    this.seed=randomInt(0x100000000);this.initialOrder=[];this.nextInitialRank=1;
    this.accumulator=0;this.active=new Map();this.records=new Map();this.completed=new Set();this.version=0;this.recordBytes=0;
    this.broadcastHistory=[];
    // One immutable final snapshot, shared only by the two participants and
    // the current broadcaster until their next reliable state delivery.
    this.pendingEndings=new Map();
    this.metrics={ticks:0,tickMs:[],maxActive:0,maxEvents:0,maxFrameBytes:0};
    this.economyRules=room.economyRules??ECONOMY_RULES;
    this.signature=signatureBuild(room);
    this.quizTickets=quizTicketRules(this.signature&&room.settings.overdrive);
    this.versions=this.signature?{...room.versions,rulesetVersion:room.versions.combatVersion}:{};
    this.learning={answers:0,correct:0,normalAttempts:0,protectedAttempts:0,failures:0,resets:0,recoveries:0,
      ...(this.signature?{growth:{success:0,eligible:0,offers:0,accepted:0},streakBonuses:0}:{}),
      reached:Array(this.signature?23:20).fill(0),selectionMs:{count:0,total:0,max:0,under1000:0,under3000:0,under10000:0,over10000:0}};
    this.featured=new FeaturedMatches();
    this.bankOrder=shuffle(room.bank.items);
    for(const p of room.active())this.join(p);
  }
  join(p) {
    if(p.inventory)return;
    p.waiting=false;p.inventory=createInventory(p.id,this.room.rulesetId);fundInventory(p.inventory,this.quizTickets.start);
    if(this.signature){
      p.inventory.safeguardUsed=p.inventory.slots[0].safeguardUsed=Boolean(p.safeguardUsed);
    }p.rating=1000;p.ratingDelta=0;p.bestRating=1000;
    p.inventory.packId=this.room.settings.packId;p.inventory.slots[0].packId=this.room.settings.packId;
    p.wins=0;p.losses=0;p.review=new Map();
    if(this.tournament||this.finalTournament||this.teamMode)p.completeEntries=[];
    p.queue=null;p.currentMatch=null;p.recentMatches=[];p.recentOpponents=[];p.quizLedger=new Map();p.answerHistory=[];p.rankingQuestion=null;
    if(this.signature){p.quizStreak=0;p.streakBonusTotal=0;p.leagueOpponents=new Map();p.activityPoints=0;}
    p.quizOrder=shuffle(this.bankOrder);p.quizCursor=0;p.correct=0;p.answered=0;p.lastAnswer=null;
    p.initialCorrect=0;p.initialAnswered=0;p.initialQuestionCount=this.bankOrder.length;p.initialRank=null;p.initialRating=null;p.initialLevel=null;p.initialBuilds=null;
    if(!this.initialOrder.includes(p.id)){this.initialOrder.push(p.id);if(!this.seeded)this.initialOrder.sort((a,b)=>this.seedOrder(a).localeCompare(this.seedOrder(b)));}
    if(this.seeded){p.initialRank=this.nextInitialRank++;p.initialRating=1000;p.initialLevel=1;p.initialBuilds=p.inventory.slots.map(publicBuild);}
    p.acceptedHidden=[];
    p.achievements={profiles:[],discovered:['basic',...(p.discoveredHidden??[])],guardRiposte:false,matches:0};
    p.combatRecords={firstDomain:null,maxHit:null,wallSlams:0,usedProfiles:[]};p.growthRecovering=Array(INVENTORY_SLOTS).fill(false);this.nextQuestion(p);
  }

  advanceClock(now) {
    const delta=Math.max(0,now-this.lastAt);this.lastAt=Math.max(this.lastAt,now);
    if(!this.room.paused)this.clockMs+=delta;
    if(this.signature&&!this.room.paused&&delta){
      const cutoff=this.teamMode&&this.room.phase==='DRAINING'?this.drainStartAt+5000:
        this.tournament&&this.room.phase==='FORGE'?this.phaseEndAt:Infinity;
      this.expireOffers(Math.min(this.clockMs,cutoff));
    }
    return delta;
  }
  expireOffers(at){
    for(const p of this.room.active()){
      for(const b of p.inventory.slots)if(b?.hiddenOffer&&at>=b.hiddenOffer.expiresAt){
        mutateBall(p.inventory,b.slotId,copy=>expireSignatureOffer(copy,at));
        if(this.tournament||this.finalTournament||this.teamMode)rememberEntry(p,b,p.inventory.slots[b.slotId]);
      }
    }
  }
  seedOrder(id){return createHash('sha256').update(this.seed+'\0'+id).digest('hex');}
  nextQuestion(p) {
    if(p.rankingQuestion||!['QUIZ','ACTIVE'].includes(this.room.phase))return p.rankingQuestion;
    const count=p.quizOrder.length,others=Math.min(4,count-1);
    const ordered=Array.from({length:count},(_,i)=>p.quizOrder[(p.quizCursor+i)%count]);
    const unseen=ordered.find(q=>!p.quizLedger.has(q.id));
    const eligible=unseen||(this.room.phase==='ACTIVE'&&ordered.find(q=>{const last=p.quizLedger.get(q.id);return this.clockMs-last.at>=90000&&this.intervening(p,q.id,last.serial)>=others;}));
    if(eligible) {
      p.rankingQuestion=assignQuestions([eligible])[0];p.quizCursor=(p.quizOrder.indexOf(eligible)+1)%count;
    }
    return p.rankingQuestion;
  }
  waitMs(p) {
    if(p.rankingQuestion)return 0;
    const others=Math.min(4,this.bankOrder.length-1),waits=this.bankOrder.filter(q=>{const x=p.quizLedger.get(q.id);return x&&this.intervening(p,q.id,x.serial)>=others;}).map(q=>Math.max(0,90000-(this.clockMs-p.quizLedger.get(q.id).at)));
    return waits.length?Math.min(...waits):null;
  }
  intervening(p,id,serial) {
    const distinct=new Set();
    for(let i=serial;i<p.answerHistory.length&&distinct.size<4;i++)if(p.answerHistory[i]!==id)distinct.add(p.answerHistory[i]);
    return distinct.size;
  }
  answer(p,msg) {
    const q=p.rankingQuestion;
    ensure(q&&msg.questionId===q.id&&msg.attemptId===q.attemptId,'현재 문항의 첫 제출만 인정됩니다.');
    ensure(q.answers.some(a=>a.id===msg.answerId),'보기 중 하나를 선택하세요.');
    const correct=q.correctAnswer.id===msg.answerId;
    p.answered++;p.answerHistory.push(q.id);
    let streakBonus=0;
    if(this.signature){
      p.quizStreak=correct?p.quizStreak+1:0;
      streakBonus=streakReward(p.quizStreak)*this.quizTickets.multiplier;
      p.streakBonusTotal+=streakBonus;
      this.learning.streakBonuses+=streakBonus;
    }
    const awarded=correct?this.quizTickets.perCorrect+streakBonus:0;
    if(correct){p.correct++;p.inventory.tickets+=awarded;}
    if(this.room.phase==='QUIZ'){p.initialAnswered++;if(correct)p.initialCorrect++;}
    this.learning.answers++;if(correct)this.learning.correct++;
    // Last attempt only. The payout ledger retains its own repeat clock.
    if(this.signature)p.review.set(q.id,{correct,order:p.answered});
    p.quizLedger.set(q.id,{at:this.clockMs,serial:p.answered});p.rankingQuestion=null;
    p.lastAnswer={questionId:q.id,attemptId:q.attemptId,correct,correctText:q.correctAnswer.text,
      explanation:q.explanation||`정답은 ${q.correctAnswer.text}입니다. 문제와 보기를 다시 비교해 보세요.`,awarded,
      ...(this.signature?{streak:p.quizStreak,streakBonus,streakBonusTotal:p.streakBonusTotal}:{})};
    this.nextQuestion(p);return clone(p.lastAnswer);
  }
  wrongAnswers(p){
    return p.quizOrder.filter(q=>p.review.get(q.id)?.correct===false)
      .sort((a,b)=>p.review.get(b.id).order-p.review.get(a.id).order)
      .slice(0,3).map(q=>({text:q.text,correctText:q.answers[0].text}));
  }
  pendingStudents(){
    return this.room.active().filter(p=>p.inventory.slots.some(needsChoice)).length;
  }
  drainingStudents(){
    return this.room.active().filter(p=>p.inventory.slots.some(b=>
      b&&(!buildReady(b)||b.lastForge&&!b.lastForge.acknowledged))).length;
  }
  beginGrace(now,boundary){
    const room=this.room;
    room.choiceOnly=true;room.phaseRevision++;
    room.choiceEndsAt=this.phaseEndAt=boundary+5000;
    room.deadline=now+Math.max(0,this.phaseEndAt-this.clockMs);
    for(const p of room.active()){
      p.closingIds=p.inventory.slots.map(b=>{
        if(!needsChoice(b))return null;
        if(b.hiddenOffer)b.hiddenOffer.expiresAt=Math.min(b.hiddenOffer.expiresAt,this.phaseEndAt);
        return b.lastForge?.resultId??null;
      });
    }
  }
  finishGrace(now){
    if(!this.room.choiceOnly)return;
    const boundary=Math.min(this.clockMs,this.phaseEndAt);
    this.expireOffers(boundary);
    if(this.clockMs>=this.phaseEndAt||!this.pendingStudents())this.finalizePreparation(now,boundary);
  }
  finalizePreparation(now,boundary=this.clockMs) {
    ensure(!this.seeded,'첫 순위는 한 번만 확정합니다.');
    const participants=this.room.active();
    for(const p of participants){
      const inv=p.inventory;p.autoFinalized=[];
      if(!this.tournament)ensureInventoryCore(inv);
      // V3 carries unacknowledged receipts and choices across the ranking
      // boundary. Tournament fallback is a separate snapshot, never a pick.
      if(!this.signature)for(const [slotId,b] of inv.slots.entries())if(b){
        const pending=!buildReady(b)||Boolean(b.lastForge&&!b.lastForge.acknowledged);
        if(b.lastForge)b.lastForge.acknowledged=true;
        const selected={ballId:b.ballId,classId:b.classId};finalizeBuild(b);b.locked=false;
        inv.hiddenLedger[slotId] ||= Boolean(b.awakeningRolled);b.awakeningRolled ||= inv.hiddenLedger[slotId];
        if(pending){b.revision++;p.autoFinalized.push({slotId,resultId:b.lastForge?.resultId??null,ballId:b.ballId,path:b.path,traitId:b.traitId??null,hiddenAccepted:b.hiddenDecision===true,previous:selected});}
      }
      if(!inv.slots[inv.selectedSlotId]&&inv.slots.some(Boolean))selectBall(inv,inv.slots.findIndex(Boolean));
      const owned=inv.slots.filter(Boolean);p.initialLevel=Math.max(1,...owned.map(effectiveDisplayLevel));
      p.initialBuilds=inv.slots.map(publicBuild);
      if(this.tournament)freezeEntry(p);
      else if(this.room.settings.mode==='tournament'){
        let slotId=inv.battleSlotId;
        const chosen=p.battleSelectionMade&&validSlot(slotId)&&inv.slots[slotId]?.instanceId===p.battleSelectionInstanceId&&buildReady(inv.slots[slotId]);
        if(!chosen)slotId=inv.slots.map((b,i)=>({b,i})).filter(x=>x.b&&buildReady(x.b)).sort((a,b)=>effectiveDisplayLevel(b.b)-effectiveDisplayLevel(a.b)||a.i-b.i)[0]?.i;
        inv.battleSlotId=slotId;const b=inv.slots[slotId];b.locked=true;b.revision++;p.build=clone(b);p.build.locked=true;
        p.tournamentSelection={slotId,automatic:!chosen,ballId:b.ballId,level:b.level};
      }
    }
    participants.sort((a,b)=>b.initialLevel-a.initialLevel||b.initialCorrect-a.initialCorrect||this.initialOrder.indexOf(a.id)-this.initialOrder.indexOf(b.id));
    participants.forEach((p,i)=>{p.initialRank=i+1;p.initialRating=placementRating(p.initialLevel,this.signature);p.rating=p.bestRating=p.initialRating;p.ratingDelta=0;});
    this.nextInitialRank=participants.length+1;this.seeded=true;this.seededAt=boundary;this.version++;
    this.initialStandings=participants.map(p=>({id:p.id,name:p.name,rank:p.initialRank,rating:p.initialRating,level:p.initialLevel,...(this.signature?leagueFields(p):{})}));
    if(this.room.settings.mode==='ranking'){
      this.endAt=boundary+this.room.settings.sessionMinutes*60000;this.phaseEndAt=null;
      this.room.setPhase('ACTIVE',now);this.room.deadline=now+Math.max(0,this.endAt-this.clockMs);
      for(const p of participants)this.nextQuestion(p);
    }else{
      this.phaseEndAt=null;
      // A delayed tick must not restart either the grace or bracket timer.
      this.room.startTournament(now-(this.clockMs-boundary));
      if(this.room.deadline<=now)this.room.tick(now);
    }
  }
  advancePreparation(now,manual=false){
    ensure(!(manual&&this.room.choiceOnly),'이미 선택 마무리 시간입니다.');
    this.advanceClock(now);const boundary=manual?this.clockMs:this.phaseEndAt;
    if(this.room.phase==='QUIZ'){
      // An unanswered attempt expires at either quiz cutoff, including a
      // teacher skip. A completed bank has no unanswered attempt to expire.
      if(this.signature)for(const p of this.room.active())if(p.rankingQuestion){
        p.rankingQuestion=null; // Phase transitions expire the attempt, never a correct streak.
      }
      this.phaseEndAt=boundary+PREPARATION.forgeMs;this.room.setPhase('FORGE',now);
      this.room.deadline=now+Math.max(0,this.phaseEndAt-this.clockMs);
    }else if(this.room.phase==='FORGE'){
      if(this.room.choiceOnly)this.finishGrace(now);
      else if(this.tournament&&this.pendingStudents()){
        this.beginGrace(now,boundary);
        this.finishGrace(now);
      }
      else this.finalizePreparation(now,boundary);
    }
  }
  initialComplete(){return this.initialParticipants.length>0&&this.initialParticipants.every(id=>{const p=this.room.students.get(id);return p&&p.initialAnswered===p.initialQuestionCount;});}
  selected(p,slotId=p.inventory.selectedSlotId) {
    ensure(validSlot(slotId)&&p.inventory.slots[slotId],'선택한 공 슬롯을 확인하세요.');return slotId;
  }
  snapshotBuild(p,slotId) {
    const b=inventoryBuild(p.inventory,slotId);
    return {...signatureCombatFields(b),id:p.id,name:p.name,instanceId:b.instanceId,slotId,...(this.signature?{generation:b.generation}:{}),level:b.level,tier:tierOf(b.level),classId:b.classId,
      ballId:b.ballId,profileId:b.profileId??b.classId,path:b.path,element:combatElement(b),traitId:b.traitId??null,
      buildRevision:b.revision,buildVersion:b.buildVersion??'2.5.0'};
  }
  queue(p,slotId,instanceId,buildRevision) {
    ensure(!this.paired,'듀오 대결을 선택하세요.');
    ensure(!this.invites.has(p),'도전장을 먼저 취소하거나 응답하세요.');
    this.selected(p,slotId);ensure(!p.queue&&!p.currentMatch,'이미 대기하거나 경기 중입니다.');
    ensure(p.inventory.battleSlotId===slotId,'대결 탭에서 출전할 공을 먼저 선택하세요.');
    const b=p.inventory.slots[slotId];ensure(buildReady(b)&&(!b.lastForge||b.lastForge.acknowledged),'공·히든·특성 선택과 결과 확인을 마치세요.');
    ensure(b.instanceId===instanceId&&b.revision===buildRevision,'출전 공이 바뀌었습니다. 현재 공을 확인하고 다시 눌러 주세요.');
    ensure(!b.locked,'이미 출전이 확정된 공입니다.');
    p.queueCancelled=false;
    p.queue={slotId,queuedAt:this.clockMs,build:this.snapshotBuild(p,slotId)};b.locked=true;b.revision++;
  }
  capacityAvailable(){
    return this.active.size<RANKING_RULES.maxMatches&&
      this.recordBytes+(this.active.size+1)*RANKING_RULES.maxRecordBytes<=RANKING_RULES.maxArchiveBytes;
  }
  makeRoomForMatch(){
    this.pruneRecords();
    if(this.capacityAvailable())return true;
    if(this.active.size>=RANKING_RULES.maxMatches)return false;
    // Recent summaries are tiny and remain available. Whole replay payloads
    // must yield to a new match instead of leaving the classroom queue stuck
    // forever when the last three recordings fill the 64 MiB archive.
    const pending=new Set([...this.pendingEndings.values()].map(x=>x.id));
    const preferred=new Set(this.room.active().map(p=>p.recentMatches?.[0]));
    preferred.add(this.room.teacher.focus);
    const candidates=[...this.records].filter(([id,r])=>r.bytes.length&&!pending.has(id))
      .sort((a,b)=>Number(preferred.has(a[0]))-Number(preferred.has(b[0]))||a[1].endedAt-b[1].endedAt||a[0].localeCompare(b[0]));
    for(const [,record] of candidates){
      this.recordBytes-=record.bytes.length;record.bytes=Buffer.alloc(0);record.expired=true;
      this.metrics.archiveEvictions=(this.metrics.archiveEvictions??0)+1;
      if(this.capacityAvailable())return true;
    }
    return this.capacityAvailable();
  }
  availability(p,checking=false){
    if(!p||p.waiting||!p.inventory)return {available:false,status:'waiting',reason:'다음 경기 참가 대기'};
    if(p.socket?.readyState!==1)return {available:false,status:'offline',reason:'접속 끊김'};
    if(p.currentMatch)return {available:false,status:'playing',reason:'경기 중'};
    if(this.clockMs<(p.matchReadyAt??0))return {available:false,status:'finishing',reason:'경기 결과 연출 중'};
    if(p.queue)return {available:false,status:'queued',reason:'빠른 매칭 대기'};
    if(!checking&&this.invites.has(p))return {available:false,status:'busy',reason:'대결 대기 중'};
    const slotId=p.queue?.slotId??p.inventory.battleSlotId,b=p.inventory.slots[slotId];
    if(!b)return {available:false,status:'unselected',reason:'출전 공 선택 중'};
    if(!buildReady(b)||b.lastForge&&!b.lastForge.acknowledged||
      p.inventory.slots.some(ball=>ball&&(!buildReady(ball)||ball.lastForge&&!ball.lastForge.acknowledged)))
      return {available:false,status:'choosing',reason:'강화 결과·능력 선택 중'};
    if(b.locked&&!p.queue)return {available:false,status:'locked',reason:'출전 공 확인 중'};
    return {available:true,status:'ready',reason:'도전 가능',slotId};
  }
  challenge(p,msg){ensure(!this.paired,'듀오 대결을 선택하세요.');return this.invites.send(p,msg);}
  cancel(p,disconnected=false) {
    if(p.queue&&disconnected)p.queueCancelled=true;
    ensure(!p.currentMatch,'이미 경기가 배정되어 대기를 취소할 수 없습니다.');
    if(p.queue){p.inventory.slots[p.queue.slotId].locked=false;p.inventory.slots[p.queue.slotId].revision++;p.queue=null;}
  }
  action(p,msg,now) {
    ensure(p.inventory&&!p.waiting,'수업에 참가한 뒤 사용하세요.');
    ensure(!this.room.paused,'경기가 일시정지 상태입니다.');
    if(this.teamMode){
      ensure(msg.slotId===undefined||msg.slotId===0,'팀 결정전은 첫 번째 공만 사용할 수 있습니다.');
      ensure(!['createBall','deleteBall','storageLock'].includes(msg.type),'팀 결정전의 유일한 공은 추가·삭제·보관할 수 없습니다.');
    }
    if(this.paired)ensure(!['queue','cancelQueue','challenge','challengeRespond','challengeCancel'].includes(msg.type),'듀오 대결을 선택하세요.');
    if(msg.type==='replay')return this.replay(p,msg.matchId);
    const active=this.room.phase==='ACTIVE'&&this.clockMs<this.endAt;
    const quiz=this.room.phase==='QUIZ'&&this.clockMs<this.phaseEndAt;
    const forge=this.room.phase==='FORGE'&&!this.room.choiceOnly&&this.clockMs<this.phaseEndAt;
    const grace=this.room.choiceOnly&&this.clockMs<this.phaseEndAt;
    if(grace){
      ensure(['ackForge','rerollClass','chooseClass','hidden','chooseAugment','chooseAwakening','chooseBulk'].includes(msg.type)&&
        validSlot(msg.slotId)&&msg.resultId&&p.closingIds?.[msg.slotId]===msg.resultId&&
        needsChoice(p.inventory.slots[msg.slotId]),'마감 전에 남은 선택만 마칠 수 있습니다.');
    }
    const drain=this.room.phase==='DRAINING';
    if(drain&&this.teamMode)ensure(this.clockMs<this.drainStartAt+5000,'팀전 선택이 마감되었습니다.');
    if(msg.type==='answer'){
      ensure(quiz||active,'지금은 문제를 풀 수 없습니다.');const result=this.answer(p,msg);
      if(quiz&&this.initialComplete())this.advancePreparation(now,true);
      return result;
    }
    if(msg.type==='nextQuestion'){ensure(quiz||active,'지금은 문제를 풀 수 없습니다.');this.nextQuestion(p);return {question:publicQuestion(p.rankingQuestion),quizWaitMs:this.waitMs(p)};}
    ensure(active||forge||grace||(drain&&CHOICE_COMMANDS.has(msg.type)),'지금은 강화하거나 대결할 수 없습니다.');
    if(msg.type==='challengeRespond'||msg.type==='challengeCancel'){
      ensure(active&&this.room.settings.mode==='ranking','리그 진행 중에만 도전할 수 있습니다.');
      return this.invites.decide(p,msg);
    }
    if(this.signature&&msg.type!=='cancelQueue'){
      ensure(validSlot(msg.slotId),'현재 슬롯을 선택하세요.');
      if(msg.type==='createBall'){
        ensure(msg.generation===p.inventory.generations[msg.slotId],'슬롯이 변경되었습니다.');
      }else{
        validateSignatureRef(p.inventory.slots[msg.slotId],msg);
      }
    }
    if(msg.type==='selectSlot') {selectBall(p.inventory,msg.slotId);return {};}
    if(msg.type==='selectBattleSlot'){
      ensure(!p.queue&&!p.currentMatch,'이미 대기하거나 경기 중입니다.');
      if(msg.soleEntry){
        const usable=p.inventory.slots.filter(b=>b&&!b.locked&&!b.storageLocked&&buildReady(b)&&(!b.lastForge||b.lastForge.acknowledged));
        ensure(this.signature&&active&&!p.battleSelectionMade&&p.inventory.battleSlotId==null&&
          usable.length===1&&usable[0]===p.inventory.slots[msg.slotId],'출전 공을 다시 선택하세요.');
      }
      selectBattleBall(p.inventory,msg.slotId,msg.instanceId,msg.buildRevision);p.battleSelectionMade=true;p.battleSelectionInstanceId=msg.instanceId;
      p.battleSelectionSlotId=msg.slotId;p.battleSelectionGeneration=msg.generation;return {};}
    if(msg.type==='queue'){ensure(active&&this.room.settings.mode==='ranking','자유시간에 랭킹 도전을 시작하세요.');this.queue(p,msg.slotId,msg.instanceId,msg.buildRevision);this.matchWaiting();return {};}
    if(msg.type==='challenge'){ensure(active&&this.room.settings.mode==='ranking','리그 진행 중에 도전할 수 있습니다.');return this.challenge(p,msg);}
    if(msg.type==='cancelQueue'){this.cancel(p);return {};}
    const slotId=msg.slotId??p.inventory.selectedSlotId;
    if(msg.type==='createBall'){ensure(validSlot(slotId),'슬롯 번호를 확인하세요.');createBall(p.inventory,slotId).packId=this.room.settings.packId;forgetSlot(p,slotId);selectBall(p.inventory,slotId);return {};}
    this.selected(p,slotId);
    if(msg.type==='resetBall'){
      if(this.signature){
        ensure((active||forge)&&!p.queue&&!p.currentMatch&&!this.invites.has(p)&&p.socket?.readyState===1,
          '연결과 출전 상태를 확인한 후 초기화하세요.');
        const quote=signatureResetQuote(p.inventory.slots[slotId]);
        ensure(msg.confirm===true&&(msg.resultId===undefined||msg.resultId===quote.resultId)&&msg.quote&&Object.keys(quote).every(k=>quote[k]===msg.quote[k])&&
          ['refundedTickets','investedTickets','classId','resetChoiceId'].every(k=>msg[k]===undefined),
          '초기화할 공과 환급액을 다시 확인하세요.');
      }
      const after=resetInventoryBall(p.inventory,slotId);
      forgetSlot(p,slotId);
      if(this.teamMode)p.inventory.battleSlotId=0;
      if(!this.signature)return {};
      this.learning.resets++;
      return {...after.lastResetRefund,level:after.level,walletAfter:{tickets:p.inventory.tickets}};
    }
    if(msg.type==='deleteBall'){deleteBall(p.inventory,slotId);forgetSlot(p,slotId);return {};}
    if(msg.type==='storageLock'){ensure(!msg.enabled||!p.inventory.slots[slotId].lastForge||p.inventory.slots[slotId].lastForge.acknowledged,'강화 결과를 먼저 확인하세요.');setStorageLock(p.inventory,slotId,msg.enabled);return {};}
    ensure(FORGE_COMMANDS.has(msg.type)&&msg.type!=='lock','알 수 없는 학생 명령입니다.');
    if(this.signature&&msg.type==='hidden'&&msg.accept)
      ensure(!p.currentMatch&&!p.queue&&!this.invites.has(p),'대결이 끝난 후 히든 전직을 결정하세요.');
    const before=p.inventory.slots[slotId];
    let result;
    mutateBall(p.inventory,slotId,b=>{result=forgeAction(b,msg,this.clockMs,{allowNew:active||forge,draw:this.room.signatureDraw,candidateDraw:this.room.signatureCandidateDraw});});
    if(msg.type==='enhance'){
      this.learning[msg.protect?'protectedAttempts':'normalAttempts']++;
      if(!result.success)this.learning.failures++;
      else if(this.signature){
        const g=this.learning.growth;
        g.success++;
        if(signatureHiddenEligible(before,result.quote,true))g.eligible++;
        if(p.inventory.slots[slotId].hiddenOffer)g.offers++;
      }
      if(result.reset){this.learning.resets++;p.growthRecovering[slotId]=true;}
      if(result.success){this.learning.reached[(result.displayLevel??result.level+1)-1]++;if(p.growthRecovering[slotId]&&result.level>=10){this.learning.recoveries++;p.growthRecovering[slotId]=false;}}
    }
    const lastForge=p.inventory.slots[slotId].lastForge;
    if(['chooseBall','hidden','chooseTrait','chooseClass','chooseAugment','chooseAwakening','chooseBulk'].includes(msg.type)&&lastForge&&!lastForge.selectionRecorded&&buildReady(p.inventory.slots[slotId])){
      const elapsed=this.clockMs-lastForge.createdAt;lastForge.selectionRecorded=true;
      const timing=this.learning.selectionMs;timing.count++;timing.total+=elapsed;timing.max=Math.max(timing.max,elapsed);
      timing[elapsed<1000?'under1000':elapsed<3000?'under3000':elapsed<10000?'under10000':'over10000']++;
    }
    const current=p.inventory.slots[slotId];
    if(this.teamMode)p.inventory.battleSlotId=0;
    if(this.tournament||this.finalTournament||this.teamMode)rememberEntry(p,before,current);
    if(this.signature&&msg.type==='hidden'&&lastForge?.resolvedOffer?.decision==='accepted'&&
       lastForge.resolvedOffer.offerId===msg.offerId&&current.classId===lastForge.resolvedOffer.classId){
      this.learning.growth.accepted++;
      // Kept on this room's participant only, across rematches and reconnects.
      if(!p.acceptedHidden.includes(current.classId))p.acceptedHidden.push(current.classId);
      p.discoveredHidden=[...new Set([...(p.discoveredHidden??[]),current.classId])];
    }
    if(['chooseBall','hidden','chooseClass'].includes(msg.type)&&
        (!this.signature||!current.hidden||p.discoveredHidden?.includes(current.classId))){
      p.achievements.discovered=[...new Set([...p.achievements.discovered,current.classId])];
    }
    if(grace)this.finishGrace(now);
    return result;
  }
  startDuoMatch(inv){return startDuoMatch(this,inv);}
  matchWaiting() {
    if(this.paired)return;
    if(this.room.phase!=='ACTIVE'||this.room.paused||this.clockMs>=this.endAt)return;
    this.invites.check();
    this.invites.startApproved();
    if(this.invites.approved.size)return;
    // A close callback may run after this tick; never match a stale socket.
    for(const p of this.room.active())if(p.queue&&p.socket?.readyState!==1)this.cancel(p,true);
    let waiting=this.room.active().filter(p=>p.queue&&!p.currentMatch&&p.socket?.readyState===1&&
      this.clockMs>=(p.matchReadyAt??0)).sort((a,b)=>a.queue.queuedAt-b.queue.queuedAt||a.id.localeCompare(b.id));
    while(waiting.length>=2&&this.makeRoomForMatch()) {
      const a=waiting.shift(),relaxed=this.clockMs-a.queue.queuedAt>=15000;
      let pool=waiting;
      const fresh=pool.filter(b=>!a.recentOpponents.slice(-1).includes(b.id));
      if(fresh.length)pool=fresh;
      const weights=pool.map(b=>1/(1+Math.abs(a.rating-b.rating)/(relaxed?1600:400)+Math.abs(a.queue.build.level-b.queue.build.level)/(relaxed?40:10)));
      let draw=randomInt(0x100000000)/0x100000000*weights.reduce((x,y)=>x+y,0),b=pool.at(-1);
      for(let i=0;i<pool.length;i++)if((draw-=weights[i])<0){b=pool[i];break;}
      waiting=waiting.filter(p=>p!==b);this.startMatch(a,b);
    }
  }
  startMatch(a,b,kind='automatic') {
    this.pendingEndings.delete(a.id);this.pendingEndings.delete(b.id);
    const id=randomUUID(),seed=randomInt(0x100000000),builds=[clone(a.queue.build),clone(b.queue.build)];
    const arena=createArena(builds,{id,seed,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
    const match={id,seed,arena,builds,ratings:[a.rating,b.rating],slotIds:[a.queue.slotId,b.queue.slotId],startedAt:this.clockMs,
      playAt:this.clockMs+(this.signature?3000:0),kind,
      frames:[],events:[],lastSeq:0,status:'playing',summary:null,rawBytes:8192,storageBytes:8192,maxDecodedFrameBytes:0,recordLimited:false};
    markGame(this.room,arena);
    this.active.set(id,match);a.currentMatch=b.currentMatch=id;a.queue=b.queue=null;
    this.recordFrame(match);this.metrics.maxActive=Math.max(this.metrics.maxActive,this.active.size);
    if(!this.room.teacher.focus)this.room.teacher.focus=id;
    return match;
  }
  recordFrame(m) {
    const lastTick=m.frames.at(-1)?.tick;
    if(lastTick===m.arena.tick)return;
    const frame=arenaSnapshot(m.arena,{sinceTick:lastTick});frame.events=[];
    const encode=m.kind!=='duo'&&this.active.get(m.id)===m?packLeagueFrame:packFrame;
    let packed;try{packed=encode(frame);}catch{m.recordLimited=true;m.recordFailure='원본 프레임 형식 또는 크기 상한 초과';return;}
    const bytes=packed.byteLength,stored=Buffer.byteLength(JSON.stringify(packed))+1,maxFrame=Math.max(m.maxDecodedFrameBytes,bytes);
    // The same 2 MiB budget includes the encoded record and at most two
    // decoded frame payloads. No whole expanded match is retained.
    if(m.storageBytes+stored+maxFrame*REPLAY_CODEC_LIMITS.cachedFrames>RANKING_RULES.maxRecordBytes){m.recordLimited=true;return;}
    m.frames.push(packed);m.rawBytes+=bytes;m.storageBytes+=stored;m.maxDecodedFrameBytes=maxFrame;
    this.metrics.maxFrameBytes=Math.max(this.metrics.maxFrameBytes,bytes);
  }
  recordEvents(m,leagueMatch=true) {
    trackMoment(this.room,m.arena,leagueMatch?'league':'team');
    if(m.arena.eventOverflow){m.recordLimited=true;m.recordFailure='원본 사건 한도 초과';}
    for(const e of m.arena.tickEvents??m.arena.events)if(e.seq>m.lastSeq){
      if(e.seq!==m.lastSeq+1){m.recordLimited=true;m.recordFailure='원본 사건 순서 누락';break;}
      const bytes=Buffer.byteLength(JSON.stringify(e));
      if(m.storageBytes+bytes+1+m.maxDecodedFrameBytes*REPLAY_CODEC_LIMITS.cachedFrames>RANKING_RULES.maxRecordBytes){m.recordLimited=true;break;}
      m.events.push(clone(e));m.lastSeq=e.seq;m.rawBytes+=bytes;m.storageBytes+=bytes+1;
    }
    this.metrics.maxEvents=Math.max(this.metrics.maxEvents,m.events.length);
    // The simulator bounds rate, lifetime and duration. A broken future ruleset
    // is voided rather than storing unbounded data or fabricating a replay.
    if(m.events.length>RANKING_RULES.recordMaxEvents)m.recordLimited=true;
    if(leagueMatch&&m.recordLimited)this.settle(m,true,(m.recordFailure??'경기 기록 상한 초과')+': 무효 경기');
  }
  settle(m,voided=false,reason='') {
    if(this.completed.has(m.id))return;
    ensure(voided||m.arena.done,'완료된 서버 경기만 정산할 수 있습니다.');
    try{this.commitMatch(m,voided,reason);}
    catch(error){
      // Never award points for an unreadable recording. Do not re-enter a
      // settlement that has already committed.
      if(this.completed.has(m.id))throw error;
      this.voidCorruptMatch(m);
    }
  }
  voidCorruptMatch(m) {
    if(this.completed.has(m.id))return;
    this.metrics.invalidDuels=(this.metrics.invalidDuels??0)+1;
    this.metrics.lastInvalid={seed:m.seed,tick:m.arena.tick,classes:m.builds.map(b=>b.classId)};
    // Keep only an authentic, decodable prefix; a failed event must not be
    // fed back through the codec a second time, even inside a void record.
    m.recordLimited=true;m.recordFailure='전투 또는 기록 데이터 오류';
    m.events=[];m.frames=m.frames.slice(0,1);
    try{recordedFrames(m.frames).at(0);}catch{m.frames=[];}
    this.commitMatch(m,true,m.recordFailure+': 무효 경기',true);
  }
  commitMatch(m,voided,reason,corrupt=false) {
    if(m.kind==='duo')return commitDuo(this,m,voided||corrupt,reason);
    if(!corrupt)this.recordFrame(m);
    if(m.recordLimited){voided=true;reason=(m.recordFailure??'경기 기록 상한 초과')+': 무효 경기';}
    const players=m.builds.map(b=>this.room.students.get(b.id));
    ensure(players.every(Boolean),'경기 참가자를 찾을 수 없습니다.');
    const outcome=corrupt?null:m.arena.outcome;
    const draw=Boolean(outcome?.draw||m.arena.draw||(!outcome&&m.arena.results.length>1&&m.arena.results[0].rank===m.arena.results[1].rank));
    const winnerId=draw?null:(outcome?.winnerId??m.arena.results[0]?.id);
    if(!voided&&(draw||!players.some(p=>p.id===winnerId))){voided=true;reason='단독 승자 판정 오류: 무효 경기';}
    const score=draw ? 0.5 : winnerId===players[0].id?1:0;
    let delta=voided?0:eloDelta(m.ratings[0],m.ratings[1],score,this.signature?LEAGUE_RULES.k:32);
    const rankBefore=new Map(this.standings().map(p=>[p.id,p.rank]));
    const frames=recordedFrames(m.frames),finalFrame=frames.at(-1);
    const finalHash=createHash('sha256').update(JSON.stringify({frame:finalFrame,events:m.events,outcome})).digest('hex');
    const assemble=()=>{
    const settledRatings=new Map(players.map((p,i)=>[p.id,p.rating+(i===0?delta:-delta)]));
    const activity=new Map();
    if(this.signature)for(const [i,p] of players.entries()){
      activity.set(p.id,projectActivity(p,players[1-i],!voided));
    }
    const rankAfter=new Map(this.standings(settledRatings,activity).map(p=>[p.id,p.rank]));
    m.status=voided?'void':'complete';
    m.summary={matchId:m.id,status:m.status,winnerId:voided?null:winnerId,draw:false,reason:reason||m.arena.reason,
      reasonCode:voided?'technical_void':outcome?.reason??'ko',tieRule:voided?null:outcome?.tieRule??null,
      ...(!voided&&outcome?.goals?{goals:outcome.goals,decisionTick:outcome.decisionTick}:{}),
      durationTicks:corrupt?(finalFrame?.tick??0):m.arena.tick,participants:m.builds.map(b=>({id:b.id,name:b.name})),finalHash,
      highlights:voided?[]:buildHighlights(m.id,frames,m.events,healthSamples(m.frames)),
      ...(this.signature&&!voided?{clarity:claritySummary(m.events,m.builds,m.arena.tick)}:{}),
      players:players.map((p,i)=>({id:p.id,slotId:m.builds[i].slotId,instanceId:m.builds[i].instanceId,buildRevision:m.builds[i].buildRevision,
        ...(this.signature?{...signatureCombatFields(m.builds[i]),classId:m.builds[i].classId,generation:m.builds[i].generation,
          ...(!voided?{hp:Math.max(0,Math.round(m.arena.balls[i].hp*10)/10),maxHp:m.arena.balls[i].maxHp}:{})}:{}),
        ballId:m.builds[i].ballId,level:m.builds[i].level,traitId:m.builds[i].traitId,path:m.builds[i].path,
        ...(this.signature?{activityBefore:p.activityPoints,activityAfter:activity.get(p.id),
          activityDelta:activity.get(p.id)-p.activityPoints,
          leagueBefore:m.ratings[i]+p.activityPoints,leagueAfter:settledRatings.get(p.id)+activity.get(p.id),
          leagueDelta:settledRatings.get(p.id)+activity.get(p.id)-m.ratings[i]-p.activityPoints}:{}),
        ratingBefore:m.ratings[i],ratingAfter:settledRatings.get(p.id),delta:i===0?delta:-delta,rankBefore:rankBefore.get(p.id),rankAfter:rankAfter.get(p.id),rankDelta:rankBefore.get(p.id)-rankAfter.get(p.id),...(voided?{}:summarizeEvents(m.events,p.id,m.builds))}))};
    return {matchId:m.id,snapshot:{matchId:m.id,participants:m.builds.map(b=>b.id),frozenBuilds:m.builds,seed:m.seed,
      rulesetVersion:RULESET_VERSION,contentVersion:CONTENT_VERSION,economyVersion:ECONOMY_VERSION,...this.versions,packId:this.room.settings.packId,status:m.status,startTick:0,outcomePolicy:'ranking'},
      frameEncoding:REPLAY_FRAME_ENCODING,frames:m.frames,events:m.events,finalHash,summary:m.summary,retention:{scope:'current-session',recentPerStudent:3},
      ...(m.recordLimited?{unavailableReason:(m.recordFailure??'기록 상한 초과')+'로 무효 처리된 경기입니다. 완전한 원본 재생을 지원하지 않습니다.'}:{})};
    };
    let record=assemble(),recordBudget;
    try{recordBudget=corrupt&&!finalFrame?{bytes:0,workingBytes:0}:validateReplayRecord(record);}catch(error){
      // Include the actual final metadata/summary before awarding any Elo.
      // The incomplete prefix is explicitly unavailable, never a normal win.
      m.recordLimited=true;m.recordFailure='기록 상한 또는 형식 오류';voided=true;delta=0;reason=m.recordFailure+': 무효 경기';record=assemble();recordBudget=validateReplayRecord(record);
    }
    m.recordMetrics={expandedSourceBytes:m.rawBytes,encodedRecordBytes:recordBudget.bytes,workingSerializedBytes:recordBudget.workingBytes,maxDecodedFrameBytes:m.maxDecodedFrameBytes};
    const bytes=corrupt&&!finalFrame?Buffer.alloc(0):deflateSync(JSON.stringify(record),{level:1});
    ensure(bytes.length<=RANKING_RULES.maxRecordBytes,'경기 기록 압축 상한을 초과했습니다.');
    this.completed.add(m.id);this.version++;
    if(!voided)this.lastWinAt=this.clockMs;
    if(this.signature&&!voided)rememberLeagueBalls(this,m.builds);
    if(this.signature&&!voided)m.summary.damageChart=recordBattle(this.room,m.arena);
    if(this.signature&&!voided)saveMoment(this.room,m.arena,m);
    this.records.set(m.id,{bytes,summary:m.summary,endedAt:this.clockMs});this.recordBytes+=bytes.length;
    if(this.signature&&!voided)this.broadcastHistory=[...this.broadcastHistory,m.id].slice(-12);
    for(const [i,p] of players.entries()) {
      p.rating+=i===0?delta:-delta;p.ratingDelta=i===0?delta:-delta;p.bestRating=Math.max(p.bestRating,p.rating);
      p.currentMatch=null;p.inventory.slots[m.slotIds[i]].locked=false;p.inventory.slots[m.slotIds[i]].revision++;
      p.matchReadyAt=this.clockMs+(this.signature&&!voided?4500:0);
      p.recentOpponents=[...p.recentOpponents,players[1-i].id].slice(-3);
      p.recentMatches=[m.id,...p.recentMatches].slice(0,3);
      if(!voided){
        if(this.signature){
          const opponent=players[1-i].id;
          p.leagueOpponents.set(opponent,(p.leagueOpponents.get(opponent)??0)+1);
          p.activityPoints=m.summary.players[i].activityAfter;
        }
        if(p.id===winnerId)p.wins++;else p.losses++;
        p.achievements.matches++;p.achievements.profiles=[...new Set([...p.achievements.profiles,m.builds[i].classId])];
        const own=m.events.filter(e=>e.sourceId===p.id),records=p.combatRecords;
        const domain=own.find(e=>e.type==='domain-start');
        if(domain&&!records.firstDomain)records.firstDomain={matchId:m.id,tick:domain.tick,domainId:domain.domainId};
        for(const hit of own.filter(e=>e.type==='hit'&&e.damage>0)){
          if(!records.maxHit||hit.damage>records.maxHit.damage)records.maxHit={damage:hit.damage,kind:hit.kind,matchId:m.id,tick:hit.tick};
          if(hit.kind==='wallslam')records.wallSlams++;
        }
        records.usedProfiles=[...new Set([...records.usedProfiles,m.builds[i].classId])];
        p.achievements.guardRiposte ||= m.events.some(e=>e.sourceId===p.id&&e.type==='trait'&&e.kind==='guard_riposte'&&
          m.events.some(hit=>hit.type==='hit'&&hit.sourceId===p.id&&hit.rootAttackId===e.rootAttackId&&hit.damage>0));}
    }
    this.active.delete(m.id);this.pruneRecords();
    if(this.room.teacher.focus===m.id)this.room.teacher.watchHoldUntil=this.clockMs+(this.signature?4500:0);
    // The replay remains unchanged (its compressed frames intentionally carry
    // no events). Only this short-lived presentation copy gets the live tail.
    const frame=!voided && finalFrame?.done && finalFrame.outcome?.winnerId===winnerId
      ? {...finalFrame,events:m.events.filter(e=>e.tick>=finalFrame.tick-12).slice(-96)} : null;
    const viewers=this.room.teacher.focus===m.id?[...players,this.room.teacher]:players;
    for(const p of viewers)this.pendingEndings.set(p.id,{id:m.id,epoch:p.epoch,frame});
  }
  pruneRecords() {
    const retained=new Set(this.room.active().flatMap(p=>p.recentMatches));
    if(this.room.teacher.focus)retained.add(this.room.teacher.focus);
    for(const id of this.broadcastHistory)retained.add(id);
    for(const [id,r] of this.records)if(!retained.has(id)){this.recordBytes-=r.bytes.length;this.records.delete(id);}
  }
  replay(p,id) {
    ensure(p.role==='teacher'||p.recentMatches?.includes(id),'내 최근 경기만 재생할 수 있습니다.');
    const r=this.records.get(id);ensure(r,'현재 세션의 보존된 경기 기록이 없습니다.');
    ensure(r.bytes.length,r.expired?'수업 진행을 위해 오래된 영상 기록을 정리했어요. 경기 결과는 유지됩니다.':'기록 오류로 원본 경기를 재생할 수 없습니다.');
    const raw=inflateSync(r.bytes,{maxOutputLength:REPLAY_CODEC_LIMITS.responseBytes});
    const record=JSON.parse(raw.toString());
    // Teacher queue entries can outlive the selected result. Include their
    // existing report only in the authorized response, if it fits. A display
    // field must never grow an archive, void a match or block its replay.
    const chart=r.summary?.damageChart;
    if(p.role==='teacher'&&chart?.some(row=>row.moments)&&record.summary){
      const withReport={...record,summary:{...record.summary,damageChart:chart}};
      try{validateReplayRecord(withReport);return withReport;}
      catch{return record;} // Retain the original two-frame decode budget.
    }
    return record;
  }
  end(now=this.lastAt,boundary=null) {
    if(this.room.phase!=='ACTIVE')return;
    // A teacher can end a paused class. Drain accepted matches on logical time
    // from this instant; the real time spent paused is never caught up.
    this.advanceClock(now);this.room.paused=false;this.room.left=0;
    this.invites.end();
    this.room.duo.endLeague();
    this.room.phase='DRAINING';this.room.phaseRevision++;this.drainStartAt=boundary??this.clockMs;
    this.drainAt=this.drainStartAt+RANKING_RULES.drainMs;
    this.room.deadline=now+Math.max(0,this.drainAt-this.clockMs);
    for(const p of this.room.active()){
      if(p.queue)this.cancel(p);
      if(this.signature&&p.rankingQuestion){p.rankingQuestion=null;p.quizStreak=0;}
    }
  }
  finish() {
    if(this.finalsStarted)return;
    this.invites.end();
    for(const m of [...this.active.values()])this.settle(m,true,'종료 정리 시간 초과: 무효 경기');
    for(const p of this.room.active()) {
      if(this.signature&&p.rankingQuestion){p.rankingQuestion=null;p.quizStreak=0;}
      p.autoFinalized=[];
      if(!this.signature)for(const [slotId,b] of p.inventory.slots.entries())if(b) {
        if(b.lastForge&&!b.lastForge.acknowledged)b.lastForge.acknowledged=true;
        if(!buildReady(b)) {
          const before=clone(b);finalizeBuild(b);b.locked=false;
          p.autoFinalized.push({slotId,resultId:before.lastForge?.resultId??null,ballId:b.ballId,path:b.path,traitId:b.traitId??null,hiddenAccepted:false});
        }
      }
    }
    if((this.teamMode||this.finalTournament)&&this.seeded){
      const ranked=this.standings();
      for(const p of this.room.active())freezeEntry(p);
      // Keep earned scores and seeds. Auto-selected entries (including the AI)
      // must show the very same balls in the bracket, replay and awards.
      if(this.paired)this.room.duo.invalidateView();
      const lineups=this.paired?new Map(this.standings().map(row=>[row.id,row])):null;
      this.leagueStandings=Object.freeze(ranked.map(row=>{
        const lineup=lineups?.get(row.id);
        return Object.freeze(lineup?{...row,seats:lineup.seats,level:lineup.level}:{...row});
      }));
      this.finalStandings=this.leagueStandings;
      this.finalsStarted=true;this.phaseEndAt=null;this.pendingEndings.clear();
      if(this.paired)this.room.startDuoFinal(this.lastAt,this.leagueStandings,!this.teamMode);
      else if(this.teamMode)this.room.startTeamFinal(this.lastAt,this.leagueStandings);
      else{
        this.tournament=true;
        this.room.startTournament(this.lastAt,this.leagueStandings.map(row=>row.id));
      }
      this.pruneRecords();return;
    }
    if(this.signature&&this.room.settings.mode==='ranking'&&!this.finalStandings){
      // Live league score and tie order remain unchanged. Eligibility is applied once,
      // after all draining matches have settled, never to the recent-three list.
      this.finalStandings=Object.freeze(this.standings().filter(row=>{
        if(this.paired)return row.officialLeagueMatches>0;
        const p=this.room.students.get(row.id);
        ensure(p.achievements.matches===p.wins+p.losses,'경기 정산 수가 일치하지 않습니다.');
        return p.achievements.matches>0;
      }).map((row,i)=>Object.freeze({...row,rank:i+1})));
    }
    this.room.setPhase('RESULTS',this.lastAt);this.pruneRecords();
  }
  tick(now) {
    const delta=this.advanceClock(now);if(this.room.paused)return false;
    const previous=this.room.phase,revision=this.room.phaseRevision;
    if(this.room.choiceOnly)this.finishGrace(now);
    // Commit expired phases before accepting a command at its receive time.
    // Keep the original logical boundary when a suspended process catches up.
    while(['QUIZ','FORGE'].includes(this.room.phase)&&this.clockMs>=this.phaseEndAt)this.advancePreparation(now);
    if(['QUIZ','FORGE'].includes(previous))return revision!==this.room.phaseRevision;
    if(this.room.phase==='ACTIVE'&&this.clockMs>=this.endAt)this.end(now,this.endAt);
    if(!['ACTIVE','DRAINING'].includes(this.room.phase))return false;
    let stepMs=Math.min(250,delta);
    if(this.signature&&this.room.phase==='DRAINING'&&delta>0&&this.active.size){
      // A busy host can miss several intervals. Previously the 45 s deadline
      // advanced while every delay above 250 ms was permanently discarded.
      // Only retain time inside DRAINING. Recover it in unused step capacity
      // on later ticks without changing the deadline or the 15-step ceiling.
      const sinceEnd=Math.max(0,this.clockMs-this.drainStartAt);
      const missed=Math.min(delta-stepMs,sinceEnd);
      this.drainBacklogMs=Math.min(RANKING_RULES.drainMs,this.drainBacklogMs+missed);
      const catchUp=Math.min(250-stepMs,this.drainBacklogMs);
      this.drainBacklogMs-=catchUp;stepMs+=catchUp;
    }
    this.accumulator+=stepMs*60;
    const started=performance.now();
    while(this.accumulator>=1000) {
      for(const m of [...this.active.values()]) {
        // A recovered backlog may span this match's initial countdown. Never
        // convert those three seconds into combat ticks, even after a stall.
        const allowedTicks=Math.floor(Math.max(0,this.clockMs-m.playAt)*60/1000);
        if(m.arena.tick>=allowedTicks)continue;
        try{
          stepArena(m.arena);
          if(!m.arena.balls.every(finiteBody)){this.voidCorruptMatch(m);continue;}
          this.recordEvents(m);
          if(!this.active.has(m.id))continue;
          if(m.arena.tick%(m.kind==='duo'?DUO_FRAME_INTERVAL:6)===0)this.recordFrame(m);
        }catch(error){
          if(this.completed.has(m.id))throw error;
          this.voidCorruptMatch(m);continue;
        }
        if(m.recordLimited)this.settle(m,true,'경기 기록 상한 초과: 무효 경기');
        else if(m.arena.done)this.settle(m);
        else if(m.arena.tick>=RANKING_RULES.recordMaxTicks)this.settle(m,true,'경기 시간 상한 초과: 무효 경기');
      }
      this.metrics.ticks++;this.accumulator-=1000;
    }
    this.metrics.tickMs.push(performance.now()-started);if(this.metrics.tickMs.length>10000)this.metrics.tickMs.shift();
    if(this.room.phase==='ACTIVE'){for(const p of this.room.active())this.nextQuestion(p);this.matchWaiting();}
    this.autoFollow();
    if(this.room.phase==='DRAINING') {
      const pending=this.drainingStudents();
      const showingFinal=this.signature&&this.clockMs-this.lastWinAt<4500;
      const selectionsReady=!pending||(this.teamMode||this.finalTournament)&&this.clockMs-this.drainStartAt>=5000;
      if((this.clockMs>=this.drainAt&&(this.active.size||!showingFinal))||
        (!this.active.size&&selectionsReady&&!showingFinal))this.finish();
    }
    return previous!==this.room.phase;
  }
  autoFollow(){
    const teacher=this.room.teacher;
    if(!this.signature||teacher.autoWatch===false||this.active.has(teacher.focus)||this.clockMs<(teacher.watchHoldUntil??0))return;
    const next=[...this.active.values()].sort((a,b)=>a.startedAt-b.startedAt||a.id.localeCompare(b.id))[0];
    if(next){teacher.focus=next.id;teacher.pinnedMatchId=null;}
  }
  focus(p) {return p.role==='teacher'?p.focus:p.currentMatch;}
  frame(p,includeEnding=true) {
    const selected=this.active.get(this.focus(p));
    const pending=includeEnding&&!selected&&this.pendingEndings.get(p.id);
    const finalArena=pending?.frame && pending.epoch===p.epoch &&
      pending.id===(p.role==='teacher'?p.focus:p.recentMatches?.[0]) ? pending.frame:null;
    return {battleId:this.room.runId,mode:'ranking',stage:'ranking',round:0,roundSize:2,tick:Math.floor(this.clockMs*60/1000),
      waitTicks:0,done:this.room.phase==='RESULTS',matches:p.role==='teacher'?this.matchList():selected?[this.matchInfo(selected)]:[],
      arenas:selected?[arenaSnapshot(selected.arena)]:[],...(finalArena?{finalArena}:{}),bracket:[],results:{tournament:[],rumble:[]},
      countdownRemainingMs:selected?Math.max(0,selected.playAt-this.clockMs):0,
      countdownUntil:selected?.playAt??null,clockMs:this.clockMs,
      selectedResult:p.role==='teacher'?this.records.get(p.focus)?.summary??null:null};
  }
  matchInfo(m){return {id:m.id,ids:m.builds.map(b=>b.id),names:m.builds.map(b=>b.name),done:false,
    kind:m.kind,countdownRemainingMs:Math.max(0,m.playAt-this.clockMs),countdownUntil:m.playAt};}
  matchList(){return [...this.active.values()].map(m=>this.matchInfo(m));}
  standings(ratings=new Map(),activity=new Map()) {
    if(this.paired)return this.room.duo.standings();
    return this.room.active().map(p=>{
      const rating=ratings.get(p.id)??p.rating;
      return {id:p.id,name:p.name,rating,delta:p.ratingDelta,initialRank:p.initialRank,connected:Boolean(p.socket),
        ...(this.signature?leagueFields(p,rating,activity.get(p.id)):{})};
    }).sort((a,b)=>(b.leagueScore??b.rating)-(a.leagueScore??a.rating)||
      (a.initialRank??Infinity)-(b.initialRank??Infinity)||this.initialOrder.indexOf(a.id)-this.initialOrder.indexOf(b.id))
      .map((p,i)=>({...p,rank:i+1}));
  }
  state(p,partyView=null) {
    const choicesClosed=this.teamMode&&this.room.phase==='DRAINING'&&this.clockMs>=this.drainStartAt+5000;
    const preparation=['QUIZ','FORGE'].includes(this.room.phase),end=preparation?this.phaseEndAt:this.room.phase==='DRAINING'?this.drainAt:this.endAt;
    const results=this.room.phase==='RESULTS';
    const standings=this.finalStandings??partyView?.duos??this.standings();
    const publicStandings=this.seeded?standings.map(row=>{
        // No challenge controls or live availability during finals. Seeding
        // and medals share the same immutable rows for all viewers.
        if(this.paired){
          const {id,name,rank,rating,wins,losses,activityPoints,leagueScore,officialLeagueMatches}=row;
          return {id,name,rank,rating,wins,losses,activityPoints,leagueScore,officialLeagueMatches};
        }
        if(this.finalsStarted)return row;
        // Only an official completed match can supply the portrait. Never
        // publish a pending offer, a private inventory or a replay token.
        const participant=this.room.students.get(row.id),availability=this.availability(participant);
        const entry=availability.available?participant.inventory.slots[availability.slotId]:null;
        const publicRow={...row,status:availability.status,statusText:availability.reason,
          availability:['ready','queued','playing','offline'].includes(availability.status)?availability.status:'unready',
          availabilityLabel:availability.reason,challengeReason:this.invites.cooldown(p,participant)?'거절 후 20초 동안 재신청할 수 없어요.':availability.reason,
          ...(entry?{entryBall:{classId:entry.classId,level:entry.level,...(entry.prestige?{prestige:entry.prestige}:{}),ballName:entry.ballName}}:{}),
          challengeable:this.room.phase==='ACTIVE'&&!this.room.paused&&row.id!==p.id&&availability.available&&!this.invites.cooldown(p,participant),
          wins:participant?.wins??0,losses:participant?.losses??0};
        if(!this.signature)return publicRow;
        const id=this.room.students.get(row.id)?.recentMatches?.[0];
        const result=id&&this.records.get(id)?.summary;
        const ball=result?.status!=='void'&&result?.players?.find(x=>x.id===row.id);
        return ball?{...publicRow,lastBall:{classId:ball.classId,level:ball.level,...(ball.prestige?{prestige:ball.prestige}:{}),ballName:ball.ballName}}:publicRow;
      }):[];
    const ranking={version:this.version,phase:this.room.phase,preparation,seeded:this.seeded,seededAt:this.seededAt,
      finalTournament:this.finalTournament,finalsStarted:this.finalsStarted,tournament:this.tournament,
      leagueStandings:this.paired?null:this.leagueStandings,standings:this.paired&&this.finalsStarted?[]:publicStandings,
      ...(p.role==='teacher'?{pendingInvites:this.invites.pending,approvedPairs:this.invites.approved.size,initialStandings:this.initialStandings,autoWatch:p.autoWatch!==false,pinnedMatchId:p.pinnedMatchId??null}:{}),top10:this.paired?[]:publicStandings.slice(0,10),matches:p.role==='teacher'?this.matchList():[],
      initialQuiz:{total:this.initialParticipants.length,complete:this.initialParticipants.filter(id=>{const s=this.room.students.get(id);return s?.initialAnswered===s?.initialQuestionCount;}).length},
      activeCount:this.active.size,pendingStudents:!choicesClosed&&this.room.phase==='DRAINING'?this.drainingStudents():0,
      queued:this.room.active().filter(p=>p.queue).length,clockMs:this.clockMs,draining:this.room.phase==='DRAINING',
      remainingMs:end===null||['RESULTS','BATTLE','LOCKED'].includes(this.room.phase)?0:Math.max(0,end-this.clockMs),
      economyVersion:ECONOMY_VERSION,rulesetVersion:RULESET_VERSION,...this.versions,packId:this.room.settings.packId,
      queueNotice:this.recordBytes+(this.active.size+1)*RANKING_RULES.maxRecordBytes>RANKING_RULES.maxArchiveBytes?'경기 기록 메모리 상한으로 새 매칭을 기다리고 있습니다.':
        p.queue&&this.room.active().filter(s=>s.queue&&s.socket?.readyState===1).length<2?'빠른 매칭 대기 중 · 취소 후 순위표에서 도전할 수 있어요.':null};
    if(p.role==='teacher'){
      ranking.featured=this.featured.update([...this.active.values()],this.clockMs,standings);
      ranking.broadcastQueue=this.broadcastHistory.map(id=>{
        const record=this.records.get(id);if(!record)return null;
        return {matchId:id,status:record.summary.status,replayAvailable:record.bytes?.length>0,
          participants:record.summary.participants.map(({id,name})=>({id,name})),endedAt:record.endedAt};
      }).filter(Boolean);
      const recent=results&&this.signature?(this.records.get(p.focus)??[...this.records.values()].at(-1))?.summary:null;
      return {ranking,me:{focus:p.focus,learning:clone(this.learning),...(recent?{recentMatches:[{...recent,replayAvailable:Boolean(this.records.get(recent.matchId)?.bytes?.length)}]}:{})}};
    }
    const inv=p.inventory;
    if(!inv)return {ranking,me:{waiting:true}};
    const myTeam=this.paired&&standings.find(d=>d.seats.some(s=>s.id===p.id));
    const slots=inv.slots.map(publicBuild),selected=slots[inv.selectedSlotId];
    return {ranking,me:{...this.invites.privateState(p),inventory:{slots,
      ...(this.signature?{rulesetId:inv.rulesetId,...(p.battleSelectionMade?{battleSelectionMade:true}:{}),generations:[...inv.generations],safeguardUsed:inv.safeguardUsed}:{}),
      selectedSlotId:inv.selectedSlotId,growSlotId:inv.growSlotId,battleSlotId:inv.battleSlotId,tickets:inv.tickets,funded:inv.funded,highestBuild:publicBuild(inv.highestBuild)},
      ...(this.signature?{
        choiceSlots:!choicesClosed&&['FORGE','ACTIVE','DRAINING'].includes(this.room.phase)?choiceSlots(p,this.room.choiceOnly):[],
        ...(this.tournament&&(this.room.phase==='FORGE'||p.tournamentSelection)?{entryPreview:entryPreview(p)}:{}),
        wins:p.wins,losses:p.losses,...(results?{wrongAnswers:this.wrongAnswers(p),acceptedHidden:[...p.acceptedHidden]}:{})
      }:{}),
      pendingForge:selected?.lastForge??null,question:['QUIZ','ACTIVE'].includes(this.room.phase)?publicQuestion(p.rankingQuestion):null,
      quizWaitMs:this.waitMs(p),lastAnswer:p.lastAnswer,correct:p.correct,answered:p.answered,
      ...(this.signature?{quizStreak:p.quizStreak,streakBonusTotal:p.streakBonusTotal}:{}),
      initialQuizComplete:p.initialAnswered===p.initialQuestionCount,initialAnswered:p.initialAnswered,initialQuestionCount:p.initialQuestionCount,initialCorrect:p.initialCorrect,
      initialRank:this.paired?null:p.initialRank,initialRating:this.paired?null:p.initialRating,initialLevel:p.initialLevel,initialBuilds:p.initialBuilds?.map(initialBuildSummary)??null,tournamentSelection:p.tournamentSelection??null,
      ...(this.tournament||this.room.settings.mode==='tournament'?publicBuild(p.build):{}),
      queueCancelled:!!p.queueCancelled,queue:p.queue?{slotId:p.queue.slotId,queuedAt:p.queue.queuedAt}:null,currentMatch:p.currentMatch,
      ...(this.signature?leagueFields(p):{}),rating:p.rating,rank:this.seeded?standings.find(r=>r.id===p.id)?.rank??null:null,ratingDelta:p.ratingDelta,bestRating:p.bestRating,
      ...(myTeam?{duoId:myTeam.id,rank:this.seeded?myTeam.rank:null,rating:myTeam.rating,activityPoints:myTeam.activityPoints,
        leagueScore:myTeam.leagueScore,wins:myTeam.wins,losses:myTeam.losses,officialLeagueMatches:myTeam.officialLeagueMatches}:{}),
      recentMatches:p.recentMatches.map(id=>{const record=this.records.get(id),r=record?.summary;if(!r)return null;const own=r.players?.find(x=>x.id===p.id);return {...r,replayAvailable:record.bytes?.length>0,
        ...(this.signature&&own?{entryIdentity:{slotId:own.slotId,instanceId:own.instanceId,generation:own.generation}}:{}),
        opponent:r.participants?.find(x=>r.mode==='duo'?x.teamId!==own?.teamId:x.id!==p.id)??null,
        result:r.status==='void'?'void':r.mode==='duo'?(r.winnerTeamId===own?.teamId?'win':'loss'):r.draw?'draw':r.winnerId?r.winnerId===p.id?'win':'loss':'unknown',
        ratingDelta:own?.delta??null,summary:own??null};}).filter(Boolean),
      autoFinalized:p.autoFinalized??[],achievements:clone(p.achievements),combatRecords:clone(p.combatRecords),goals:[
        ...(this.teamMode?[]:[{id:'two-profiles',name:'서로 다른 공 2종 출전',current:Math.min(2,p.achievements.profiles.length),target:2,complete:p.achievements.profiles.length>=2}]),
        {id:'guard-riposte',name:'유효 방어 뒤 반격 성공',current:Number(p.achievements.guardRiposte),target:1,complete:p.achievements.guardRiposte},
        {id:'personal-best',name:'시작 점수보다 높은 개인 최고점',current:p.bestRating,target:(p.initialRating??1000)+1,complete:p.bestRating>(p.initialRating??1000)}
      ]}};
  }
}

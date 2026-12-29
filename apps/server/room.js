import {showSettings,checkShow,beginReel,clearReel,finishReel,reelSummary,readMoment,trackMoment,saveMoment} from './showreel324.js';
import {withLastPick,finalBuild} from './last-pick.js';
import {recordBattle,battleAwards} from './battle-awards.js';
import {DuoClass,DUO_COMMANDS} from './duo.js';
import {skipBudget} from './skip-budget.js';
import {TeamFinal,TEAM_COMMANDS} from './team-finals.js';
import {championship,awardEntrants} from './championship.js';
import {resultLedger} from '../../packages/sim/replay.js';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { DEFAULTS, finalSettings, EMOJI, ensure, MAX_STUDENTS, CLASSROOM_MODES } from '../../packages/protocol/index.js';
import { tierOf, ECONOMY_VERSION, ECONOMY_RULES } from '../../packages/content/economy.js';
import { createCompetition, stepCompetition, competitionSnapshot, arenaSnapshot } from '../../packages/sim/index.js';
import {SIGNATURE_RULESET,SIGNATURE_META,signatureName} from '../../packages/content/signature-v3.js';
import {SIGNATURE_ECONOMY} from '../../packages/content/signature-economy.js';
import {initialSignature,signatureBuild,combatElement,signatureCombatFields} from '../../packages/content/signature-build.js';
import { initialBuild, buildReady } from './forge.js';
import { forgeAction, FORGE_COMMANDS, publicBuild } from './forge-actions.js';
import {assignedSlot,entryPreview,entryReady} from './tournament-entry.js';
import {CupPresentation,CUP_TIME} from './cup-presentation.js';
import { RankingSession, RANKING_RULES } from './ranking.js';
import {getPack,validatePack} from '../../packages/content/packs.js';
import {BALL_CATALOG,getBall} from '../../packages/content/balls.js';
import {CLASSES} from '../../packages/content/classes.js';
import {FeaturedMatches} from './broadcast.js';
import { defaultBank, parseBank, bankPreview, publicQuestion } from './quiz.js';

const TEACHER_COMMANDS = new Set([...TEAM_COMMANDS,'cupSkipResult','settings', 'bank', 'bankPreview', 'remove', 'start', 'advance', 'pause', 'resumeGame', 'rematch', 'close','endSession','watchMode']);
const modes = new Set(CLASSROOM_MODES);
const intIn = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;

// Only the host needs readiness counts. An unaccepted offer and the
// contents of a student's other slot never become a public preview.
function forgeProgress(p,tournament) {
  const inv=p.inventory, owned=(inv?.slots??[]).filter(Boolean);
  const ready=owned.filter(tournament?entryReady:buildReady);
  const b=inv?.slots[inv.battleSlotId];
  const selected=assignedSlot(p)!==null&&ready.includes(b);
  return {
    readySlots:ready.length,pendingSlots:owned.length-ready.length,
    ...(tournament?{entryPreview:entryPreview(p)}:{}),
    selectedSlot:selected?inv.battleSlotId:null,
    entry:!selected?null:b.hidden?{level:b.level,...(b.prestige?{prestige:b.prestige}:{}),hidden:true,ballName:signatureName(b.classId,1)}:
      {level:b.level,...(b.prestige?{prestige:b.prestige}:{}),classId:b.classId,ballName:signatureName(b.classId,b.level)}
  };
}

export function member(role, name, rulesetId) {
  return { id: randomBytes(9).toString('base64url'), token: randomBytes(32).toString('base64url'), epoch: 0, socket: null, role, name,
    waiting: false, build: {...(rulesetId===SIGNATURE_RULESET?initialSignature():initialBuild()),instanceId:randomUUID(),slotId:0}, questions: [], correct: 0, answered: 0,
    lastAnswer: null, seen: new Map(), focus: null, autoWatch:true,pinnedMatchId:null,watchHoldUntil:0,lastCheer: 0 };
}
export class Room {
  constructor(code, now = Date.now(),rulesetId='legacy-v2') {
    ensure(rulesetId===SIGNATURE_RULESET||rulesetId==='legacy-v2','지원되지 않는 수업 버전입니다.');
    this.rulesetId=rulesetId;
    this.versions=signatureBuild(this)?SIGNATURE_META:{};
    this.completedDuels=new Set();
    this.duelLedgers=new Map();this.duelReports=new Map();
    this.code = code;
    this.runId = randomUUID();
    this.runGeneration = 1;
    this.stateSeq = 0;
    this.phaseRevision = 0;
    this.phase = 'LOBBY';
    this.settings = { ...DEFAULTS,...(signatureBuild(this)?showSettings:{}) };
    this.duo=new DuoClass(this);
    this.economyRules=signatureBuild(this)?SIGNATURE_ECONOMY:ECONOMY_RULES;
    this.bank = defaultBank();
    this.teacher = member('teacher', '교사',this.rulesetId);
    this.students = new Map();
    this.deadline = null;
    this.paused = false;
    this.left = 0;
    this.competition = null;
    this.cup=null;
    this.teamFinal=null;
    this.pickRound=null;this.lastPickIds=null;
    this.ranking = null;
    this.lastBroadcast = null;
    this.broadcastHoldUntilTick=0;
    this.lastTickAt = now;
    this.accumulator = 0;
    this.createdAt = now;
    this.emptySince = now;
    this.cheers = [];
    this.choiceOnly=false;this.choiceEndsAt=null;
    this.closed = false;
    this.featured=new FeaturedMatches();this.announcements=[];this.announced=new Set();
  }
  members() { return [this.teacher, ...this.students.values()]; }
  add(name) {
    ensure(this.students.size < MAX_STUDENTS, '정원이 가득 찼습니다. 학생은 최대 30명까지 참가할 수 있습니다.');
    ensure(typeof name === 'string' && name.trim().length > 0 && [...name.trim()].length <= 18 && !/[\x00-\x1f\x7f]/.test(name), '이름을 1~18자로 입력하세요.');
    const user = member('student', name.trim(),this.rulesetId);
    while (user.id === this.teacher.id || this.students.has(user.id)) user.id = randomBytes(9).toString('base64url');
    user.waiting = this.phase !== 'LOBBY' && !(this.settings.mode==='ranking'&&['QUIZ','FORGE','ACTIVE'].includes(this.phase));
    if(this.settings.partyMode==='duo'&&['review','confirmed'].includes(this.duo.phase))user.waiting=true;
    this.students.set(user.id, user);
    if(this.ranking&&!user.waiting)this.ranking.join(user);
    return user;
  }
  active() { return [...this.students.values()].filter(p => !p.waiting); }
  startQuiz(now) {
    ensure(this.phase === 'LOBBY', '로비에서 시작할 수 있습니다.');
    if(this.settings.partyMode==='duo')ensure(this.duo.phase==='confirmed','짝 정하기와 편성 확인을 먼저 마치세요.');
    if(this.settings.finalMode==='black_white')ensure(signatureBuild(this)&&this.active().length>=2,'흑백 팀 결정전은 학생 2명 이상이 필요합니다.');
    ensure(this.students.size, '참가 학생이 한 명 이상 필요합니다.');
    ensure(this.active().some(p=>p.socket?.readyState===1), '접속 중인 학생이 한 명 이상 필요합니다.');
    ensure(modes.has(this.settings.mode),'랭킹 도전 또는 토너먼트를 선택하세요.');
    ensure(this.bank.count>0,'문제은행에 유효한 문항이 필요합니다.');
    const pack=validatePack(this.settings.packId,BALL_CATALOG);
    ensure(pack.ok,pack.errors.join(' · '));
    this.settings=Object.freeze({...this.settings,questionCount:this.bank.count,quizSeconds:DEFAULTS.quizSeconds,forgeSeconds:DEFAULTS.forgeSeconds});
    for(const p of this.active())p.build.packId=this.settings.packId;
    this.setPhase('QUIZ', now, this.settings.quizSeconds);
    this.ranking=new RankingSession(this,now);
    if(signatureBuild(this))beginReel(this);
  }
  setPhase(phase, now, seconds = 0) {
    if(phase==='RESULTS'&&signatureBuild(this)&&this.ranking&&!this.awards){
      const league=this.settings.mode==='ranking'?this.ranking.finalStandings:null;
      const cup=this.competition?.done?this.competition.results.tournament:this.teamFinal?.podium;
      this.awards=championship(league,cup);
      this.awardEntrants=awardEntrants(this);
    }
    if(phase==='RESULTS'&&(this.competition?.done||this.teamFinal||this.ranking?.teamMode)&&signatureBuild(this)){
      // Keep the frozen tournament build intact. The mutable inventory slot
      // (if this was not the temporary core) no longer belongs to a match.
      for(const p of this.active()){
        const slot=p.inventory?.slots[p.tournamentSelection?.slotId];
        if(slot?.locked&&slot.instanceId===p.build.instanceId){
          slot.locked=false;
          slot.revision++;
        }
      }
    }
    if(phase!=='FORGE'){this.choiceOnly=false;this.choiceEndsAt=null;}
    this.phaseRevision++;
    this.phase = phase;
    if(phase==='RESULTS')finishReel(this);
    this.paused = false;
    this.left = 0;
    this.deadline = seconds ? now + seconds * 1000 : null;
    this.lastTickAt = now;
    this.accumulator = 0;
  }
  advance(now) {
    ensure(!this.teamFinal,'팀 결선 진행 버튼을 사용하세요.');
    if(this.cup&&['LOCKED','BATTLE'].includes(this.phase))return this.cup.advance(now,true);
    switch (this.phase) {
      case 'LOBBY': return this.startQuiz(now);
      case 'ACTIVE': this.ranking.end(now); return;
      case 'QUIZ':
      case 'FORGE': return this.ranking.advancePreparation(now,true);
      case 'LAST_PICK': return this.pickRound.finish(this,now);
      case 'LOCKED':
        return this.setPhase(this.competition.done ? 'RESULTS' : 'BATTLE', now);
      default: throw new Error('현재 단계에서는 다음 단계로 넘길 수 없습니다.');
    }
  }
  startTeamFinal(now,standings){
    ensure(this.ranking?.teamMode&&!this.teamFinal&&!this.competition,'팀 결정전이 이미 시작됐습니다.');
    // In solo black/white an odd final seed is the fixed reserve. In duo
    // the host may still switch an odd roster to a cup, so include all pairs.
    const starters=standings.slice(0,standings.length-standings.length%2);
    this.teacher.focus=this.teacher.pinnedMatchId=null;
    withLastPick(this,now,starters,at=>{this.teamFinal=new TeamFinal(this,standings,at);});
  }
  startDuoFinal(now,standings,tournament){
    ensure(!this.teamFinal&&!this.competition,'이미 결선이 시작됐습니다.');
    this.teacher.focus=this.teacher.pinnedMatchId=null;
    const units=standings.filter(x=>x.eligible);
    withLastPick(this,now,units,at=>{this.teamFinal=new TeamFinal(this,units,at,tournament);});
  }
  startTournament(now,seedOrder=null){
    if(this.settings.partyMode==='duo'){
      this.ranking.finalsStarted=true;
      return this.startDuoFinal(now,this.ranking.finalStandings??this.duo.standings(),true);
    }
    ensure(this.settings.mode==='tournament'||this.ranking?.finalsStarted,'새 경기는 1:1 토너먼트만 시작할 수 있습니다.');
    const players=this.active();
    return withLastPick(this,now,players,at=>this.openTournament(players,at,seedOrder));
  }
  openTournament(players,now,seedOrder){
    const builds = players.map(p => finalBuild(this,{ ...signatureCombatFields(p.build),id: p.id, name: p.name, level: p.build.level, tier: tierOf(p.build.level),
      classId: p.build.classId, ballId: p.build.ballId, path: p.build.path, element: combatElement(p.build), traitId:p.build.traitId }));
    this.competition = createCompetition(builds, 'tournament', randomInt(0x100000000), randomBytes(9).toString('base64url'),seedOrder?{seedOrder}:{});
    this.teacher.focus=this.competition.active[0]?.id??null;
    this.teacher.pinnedMatchId=null;this.lastBroadcast=null;this.broadcastHoldUntilTick=0;
    if(signatureBuild(this)){
      this.cup=new CupPresentation(this);
      return this.setPhase('LOCKED',now,CUP_TIME.intro/1000);
    }
    return this.setPhase('LOCKED', now, 5);
  }
  tick(now,scheduled=true) {
    if(this.closed)return false;
    if(this.phase==='ACTIVE'){
      const changed=this.stepRoom(now,scheduled);
      return this.duo.tick(now)||changed;
    }
    const duoChanged=this.duo.tick(now);
    const changed=this.stepRoom(now,scheduled);
    return duoChanged||changed;
  }
  stepRoom(now,scheduled){
    if(this.ranking&&!this.closed&&['QUIZ','FORGE','ACTIVE','DRAINING'].includes(this.phase))return this.ranking.tick(now);
    if (this.closed || this.paused) return false;
    if((this.teamFinal?.skipping||this.cup?.skipping)&&this.teacher.epoch&&!this.teacher.socket){
      this.lastTickAt=now;
      return false;
    }
    if(this.teamFinal)return this.teamFinal.tick(now,scheduled);
    const previousStage=this.cup?.stageId;
    if(this.cup&&['LOCKED','BATTLE'].includes(this.phase)&&this.cup.beforeTick(now))
      return this.cup.stageId!==previousStage;
    if (this.deadline !== null && now >= this.deadline) {
      this.advance(now);
      return true;
    }
    if (this.phase !== 'BATTLE') return false;

    // Pause a suspended host's clock rather than running an unbounded catch-up loop.
    this.accumulator += Math.min(250, Math.max(0, now - this.lastTickAt)) * 60;
    this.lastTickAt = now;
    this.cacheBroadcast();
    const extra=skipBudget(scheduled&&this.cup?.skipping);
    while (!this.competition.done&&(this.accumulator>=1000||this.cup?.skipping&&extra())) {
      stepCompetition(this.competition);
      if(signatureBuild(this))for(const a of this.competition.active){
        if(a.balls.length!==2||this.completedDuels.has(a.id))continue;
        let ledger=this.duelLedgers.get(a.id);
        if(!ledger){
          ledger=resultLedger(a.balls.map(b=>this.competition.byId.get(b.id)));
          this.duelLedgers.set(a.id,ledger);
        }
        trackMoment(this,a,'cup');
        ledger.consume(a.tickEvents);
        if(!a.done||!a.results?.length)continue;
        this.duelLedgers.delete(a.id);
        this.completedDuels.add(a.id);
        const report={matchId:a.id,status:'complete',reason:a.reason,reasonCode:a.outcome.reason,
          ...(a.outcome.goals?{goals:a.outcome.goals,decisionTick:a.outcome.decisionTick}:{}),
          endedCompetitionTick:this.competition.tick,
          winnerId:a.outcome.winnerId,tieRule:a.outcome.tieRule,durationTicks:a.tick,clarity:ledger.finish(a.tick),
          players:a.balls.map(({id,name,hp})=>({id,name,hp:Math.max(0,hp)}))};
        report.damageChart=recordBattle(this,a);
        this.duelReports.set(a.id,report);
      }
      this.accumulator=Math.max(0,this.accumulator-1000);
      this.cup?.afterStep();
      if(this.cup&&this.reel)for(const a of this.competition.active)if(a.done)
        saveMoment(this,a,this.cup.recordings.get(a.id));
      if(this.cup&&this.cup.stageId!==previousStage)return true;
      this.cacheBroadcast();
    }
    if (this.competition.done) {
      this.setPhase('RESULTS',now);
      return true;
    }
    return false;
  }
  reset(now) {
    ensure(this.phase === 'RESULTS', '결과 화면에서 재경기할 수 있습니다.');
    this.runId = randomUUID();
    clearReel(this);
    this.runGeneration++;
    this.duo=new DuoClass(this);
    this.awards=null;this.awardEntrants=null;this.battleBook=null;
    this.teacher.autoWatch=true;
    this.completedDuels.clear();this.duelLedgers.clear();this.duelReports.clear();
    this.competition = null;
    this.cup=null;
    this.teamFinal=null;
    this.pickRound=null;this.lastPickIds=null;
    this.ranking = null;
    this.lastBroadcast = null;this.broadcastHoldUntilTick=0;
    this.cheers = [];this.featured=new FeaturedMatches();this.announcements=[];this.announced.clear();
    for (const p of this.members()) {
      // Starting another run does not replenish this pupil's safety floor.
      if(signatureBuild(this)&&p.inventory){
        p.safeguardUsed=p.inventory.safeguardUsed;
      }
      Object.assign(p, { build: {...(signatureBuild(this)?initialSignature():initialBuild()),instanceId:randomUUID(),slotId:0}, waiting: false, questions: [], correct: 0,
        answered: 0, lastAnswer: null, focus: null, pinnedMatchId:null,watchHoldUntil:0,matchReadyAt:0,lastCheer: 0 });
      p.seen.clear();p.lastCheer=0;p.focus=null;
      for(const key of ['inventory','rating','ratingDelta','bestRating','leagueOpponents','activityPoints','queue','queueCancelled','currentMatch','recentMatches','recentOpponents','quizLedger','quizStreak','streakBonusTotal','answerHistory','rankingQuestion','autoFinalized','acceptedHidden','achievements','combatRecords','growthRecovering','quizOrder','initialCorrect','initialAnswered','initialQuestionCount','initialRank','initialRating','initialLevel','initialBuilds','battleSelectionMade','battleSelectionInstanceId','battleSelectionSlotId','battleSelectionGeneration','tournamentSelection',
        'closingIds','completeEntries','review','wins','losses'])delete p[key];
    }
    this.setPhase('LOBBY', now);
  }
  // Read only. Do not tick, dispatch or create a new entry in the journal.
  commandStatus(p, {runId,targetId,targetType}) {
    ensure(!this.closed && this.runId===runId, '이전 경기의 요청입니다.');
    const saved=p.seen.get(targetId);
    if(!saved)return {applied:false};
    ensure(saved.type===targetType,'명령 종류가 다릅니다.');
    return {applied:true,result:structuredClone(saved.result)};
  }
  dispatch(p, msg, now) {
    ensure(!this.closed, '방이 종료되었습니다.');
    ensure(msg.runId === this.runId, '이전 경기의 요청입니다. 현재 방 상태를 확인하세요.');
    ensure(msg.code===undefined||msg.code===this.code,'현재 방에서만 사용할 수 있습니다.');
    if (msg.connectionEpoch !== undefined) ensure(msg.connectionEpoch === p.epoch, '이전 연결의 요청입니다.');
    // A preview carries the whole selected page. Never retain these read-only
    // payloads in the command journal, even if a teacher pages through it often.
    if(msg.type==='momentReplay')return readMoment(this,p,msg);
    if (msg.type === 'bankPreview') {
      ensure(p===this.teacher&&p.role==='teacher','교사만 사용할 수 있는 기능입니다.');
      return this.teacherAction(msg, now);
    }
    const old = p.seen.get(msg.commandId);
    if (old) {
      ensure(old.type === msg.type, '명령 번호가 이미 사용되었습니다.');
      return structuredClone(old.result);
    }
    const advanced=this.tick(now,false);
    ensure(!(advanced&&['advance','pause'].includes(msg.type)),'단계가 변경되었습니다. 현재 단계를 확인하세요.');
    if(msg.phase!==undefined)ensure(msg.phase===this.phase,'단계가 변경되었습니다.');
    if((TEACHER_COMMANDS.has(msg.type)||['challenge','challengeRespond','challengeCancel','watch'].includes(msg.type))&&msg.phaseRevision!==undefined)
      ensure(msg.phaseRevision===this.phaseRevision,'단계가 변경되었습니다. 현재 단계를 확인하세요.');
    // Replays must keep their original response even across phase changes.
    ensure(p.seen.size < (this.ranking?RANKING_RULES.maxCommands:2048) || ['close', 'rematch', 'lock'].includes(msg.type), '이번 판의 명령 수 제한에 도달했습니다.');
    let result = {};
    if(DUO_COMMANDS.has(msg.type)){
      ensure(signatureBuild(this),'시그니처 수업에서 사용할 수 있습니다.');
      result=this.duo.command(p,msg,now)??{};
    } else if (TEACHER_COMMANDS.has(msg.type)) {
      ensure(p===this.teacher&&p.role==='teacher','교사만 사용할 수 있는 기능입니다.');
      result = this.teacherAction(msg, now);
    } else if(msg.type==='chooseLastPick'){
      ensure(this.phase==='LAST_PICK'&&p.role==='student'&&!p.waiting,'최강의 한 수 선택 시간이 아닙니다.');
      result=this.pickRound.choose(this,p,msg,now);
    } else if (msg.type === 'watch') {
      ensure(!this.teamFinal&&!this.paused,'팀 결선 또는 일시정지 중에는 중계 경기를 변경할 수 없습니다.');
      if(this.ranking&&!this.competition) {
        ensure(p.role==='teacher'||msg.matchId===p.currentMatch,'학생은 자신의 경기를 관전할 수 있습니다.');
        ensure(msg.matchId===null||this.ranking.active.has(msg.matchId)||this.ranking.records.has(msg.matchId),'현재 경기 또는 보존된 결과를 선택하세요.');
        p.focus=msg.matchId;p.pinnedMatchId=msg.matchId;
        if(msg.matchId===null){p.autoWatch=true;p.watchHoldUntil=0;this.ranking.autoFollow();}
        this.ranking.pruneRecords();
      } else {
      if(this.cup){
        if(p.role==='teacher')result=this.cup.watch(msg);
        else ensure(msg.matchId===null||this.focus(p)===msg.matchId,'자신의 경기 또는 교사 중계만 볼 수 있습니다.');
      }else{
      ensure(!this.isPrivateRumble(p), '럼블 전장은 호스트 화면에서 관전할 수 있습니다.');
      ensure(this.phase === 'BATTLE' && (msg.matchId === null || this.competition.active.some(a => a.id === msg.matchId)), '현재 방송 중인 경기를 선택하세요.');
      ensure(signatureBuild(this)||p.role==='teacher'||msg.matchId===null||
        this.competition.active.some(a=>a.id===msg.matchId&&a.balls.some(b=>b.id===p.id)),
        '학생은 자신의 경기를 관전할 수 있습니다.');
      p.focus = msg.matchId;p.pinnedMatchId=msg.matchId;
      if(msg.matchId===null)p.autoWatch=true;
      }
      }
    } else if(msg.type==='replay'&&this.ranking&&(this.settings.mode==='ranking'||this.teamFinal)) {
      if(this.teamFinal?.records.has(msg.matchId))return this.teamFinal.replay(msg.matchId);
      return this.ranking.replay(p,msg.matchId);
    } else if (msg.type === 'cheer') {
      ensure(this.phase === 'BATTLE' && !this.paused && EMOJI.includes(msg.emoji) && now - p.lastCheer >= 2400, '잠시 뒤 다시 응원하세요.');
      p.lastCheer = now;
      this.cheers = [...this.cheers.filter(c => now - c.at < 3500), { id: randomUUID(), name: p.name, emoji: msg.emoji, at: now }].slice(-8);
    } else {
      ensure(p.role === 'student' && !p.waiting, '다음 경기부터 참가할 수 있습니다.');
      if(this.ranking)result=this.ranking.action(p,msg,now);
      else {
      ensure(!this.paused, '경기가 일시정지 상태입니다.');
      ensure(this.deadline !== null && now < this.deadline, '접수 시간이 종료되었습니다.');
      if (msg.type === 'answer') {
        ensure(this.phase === 'QUIZ', '퀴즈 시간이 아닙니다.');
        const q = p.questions[p.answered];
        ensure(q && msg.questionId === q.id && msg.attemptId === q.attemptId, '현재 문항의 첫 제출만 인정됩니다.');
        ensure(q.answers.some(a => a.id === msg.answerId), '보기 중 하나를 선택하세요.');
        const correct = q.correctAnswer.id === msg.answerId;
        p.answered++;
        if (correct) p.correct++;
        result = { correct, correctText: q.correctAnswer.text, explanation: q.explanation ?? '' };
        p.lastAnswer = { questionId: q.id, ...result };
      } else {
        ensure(FORGE_COMMANDS.has(msg.type) && this.phase === 'FORGE' && !p.build.locked, '현재 공을 변경할 수 없습니다.');
        const next=structuredClone(p.build);result=forgeAction(next,msg,now);next.revision++;p.build=next;
      }
      }
    }
    if(this.settings.partyMode==='duo')this.duo.validateLeague();
    if(this.ranking?.invites.entries.size)this.ranking.invites.check();
    this.observeMilestones(p,now);
    if (msg.runId === this.runId) p.seen.set(msg.commandId, { type: msg.type, result:structuredClone(result) });
    return result;
  }
  observeMilestones(p,now){
    if(p.role!=='student')return;
    for(const [slotId,b] of (p.inventory?.slots??[p.build]).entries()){
      if(!b||!buildReady(b)||(b.lastForge&&!b.lastForge.acknowledged))continue;
      const form=signatureBuild(b)?{name:signatureName(b.classId,b.level),classId:b.classId,tier:tierOf(b.level)}:getBall(b.ballId);if(!form||form.classId!==b.classId||form.tier!==tierOf(b.level))continue;
      const hidden=signatureBuild(b)?b.hidden:CLASSES[b.classId]?.hidden;
      for(const kind of [b.level===19?'t1':null,hidden?'hidden':null].filter(Boolean)){
        const key=p.id+':'+slotId+':'+kind;if(this.announced.has(key))continue;
        const ballName=hidden&&signatureBuild(b)?signatureName(b.classId,1):form.name;
        this.announced.add(key);this.announcements.push({id:this.runId+':'+key,name:p.name,ballName,tier:tierOf(b.level),...(b.prestige?{prestige:b.prestige}:{}),kind,at:now});
      }
    }
    this.announcements=this.announcements.filter(x=>now-x.at<6500).slice(-8);
  }
  announcementsAt(now){return this.announcements.filter(x=>now-x.at<6500);}
  teacherAction(msg, now) {
    if(this.duo.reopened)ensure(msg.type==='close','먼저 편성을 확정하세요.');
    if(TEAM_COMMANDS.includes(msg.type)){
      ensure(this.teamFinal,'팀 결선이 아닙니다.');
      return this.teamFinal.command(msg,now);
    }
    switch (msg.type) {
      case 'settings': {
        ensure(this.phase === 'LOBBY', '로비에서만 설정할 수 있습니다.');
        ensure(this.settings.partyMode!=='duo'||!['forming','review'].includes(this.duo.phase),'편성 중에는 설정을 바꿀 수 없습니다.');
        const next = { ...this.settings };
        for (const key of Object.keys(next)) if (msg[key] !== undefined) next[key] = msg[key];
        ensure(modes.has(next.mode) && intIn(next.questionCount, 1, 1500) &&
          next.quizSeconds===DEFAULTS.quizSeconds && next.forgeSeconds===DEFAULTS.forgeSeconds && intIn(next.sessionMinutes,1,60) &&
          typeof next.finalTournament==='boolean'&&getPack(next.packId), '랭킹 도전·토너먼트, 문제 60초·강화 60초와 리그 시간(1~60분)을 확인하세요.');
        ensure(['solo','duo'].includes(next.partyMode)&&[30,60,90,120].includes(next.formationSeconds),'참가 방식과 짝 정하기 시간을 확인하세요.');
        if(next.partyMode==='duo')ensure(signatureBuild(this)&&this.duoEnabled!==false,'현재 서버에서 새 듀오 수업을 열 수 없습니다.');
        Object.assign(next,finalSettings(next,msg));
        ensure(typeof next.lastPick==='boolean'&&typeof next.overdrive==='boolean','특별 규칙을 확인하세요.');
        ensure(signatureBuild(this)||!(next.lastPick||next.overdrive),'특별 규칙은 최신 수업에서만 사용 가능합니다.');
        if(next.mode==='ranking'&&next.finalMode==='league_only')next.lastPick=false;
        ensure(next.finalMode!=='black_white'||signatureBuild(this),'흑백 팀 결정전은 최신 수업에서만 가능합니다.');
        next.questionCount=this.bank.count;
        if(signatureBuild(this))checkShow(next);
        this.settings = next;
        break;
      }
      case 'bank': {
        ensure(this.phase === 'LOBBY', '로비에서만 업로드할 수 있습니다.');
        const next=msg.reset===true?defaultBank():parseBank(msg.text, msg.filename);
        ensure(next.count>0&&!next.errors.length,'빈 파일 또는 문제은행 형식 오류 · '+
          next.errors.slice(0,4).map(e=>e.line+'줄 '+e.message).join(' · ')+' 기존 문제은행은 유지됩니다.');
        this.bank=next;this.settings={...this.settings,questionCount:next.count};
        break;
      }
      case 'bankPreview':
        ensure(intIn(msg.offset ?? 0, 0, 1500), '미리보기 위치가 올바르지 않습니다.');
        return bankPreview(this.bank, msg.offset);
      case 'remove': {
        ensure(this.phase === 'LOBBY', '로비에서만 참가자를 제외할 수 있습니다.');
        ensure(!['forming','review'].includes(this.duo.phase),'짝 편성 중에는 출석을 변경하세요.');
        const target = this.students.get(msg.playerId);
        ensure(target, '참가자를 찾을 수 없습니다.');
        this.students.delete(target.id);
        target.socket?.close(4003, 'removed');
        target.socket = null;
        break;
      }
      case 'start': this.startQuiz(now); break;
      case 'cupSkipResult':
        ensure(this.cup&&!this.teamFinal,'개인 결선이 아닙니다.');
        return this.cup.skip(msg);
      case 'watchMode':
        ensure(!this.teamFinal,'팀 결선은 한 경기씩 함께 봅니다.');
        if(this.cup)return this.cup.watch(msg);
        ensure(typeof msg.enabled==='boolean','자동 중계 설정을 확인하세요.');
        this.teacher.autoWatch=msg.enabled;this.teacher.pinnedMatchId=null;
        if(msg.enabled){this.teacher.watchHoldUntil=0;this.broadcastHoldUntilTick=0;
          if(this.competition)this.cacheBroadcast();else this.ranking?.autoFollow();}
        break;
      case 'advance':
        ensure(msg.confirm===true,'다음 단계 진행을 확인하세요.');
        ensure(!this.paused&&!this.choiceOnly,'일시정지 또는 선택 마무리 중입니다.');
        if(this.pickRound)ensure(msg.phaseRevision===this.phaseRevision,'현재 선택 단계를 확인하세요.');
        if(this.cup)this.cup.validate(msg);
        this.advance(now);break;
      case 'endSession':
        ensure(msg.confirm===true,'수업 종료를 확인하세요.');
        ensure(!this.choiceOnly,'선택 마무리 시간입니다.');
        if(this.teamFinal?.stage==='void'){
          this.teamFinal.validate(msg);
          this.teamFinal.abort(now,'무효 경기로 팀 결선을 종료했습니다.');break;
        }
        ensure(this.ranking&&['QUIZ','FORGE','ACTIVE'].includes(this.phase),'준비 또는 자유시간에 종료할 수 있습니다.');
        if(this.phase==='ACTIVE')this.ranking.end(now);else this.ranking.finish();break;
      case 'pause':
        ensure(!this.paused && (!['LOBBY', 'RESULTS'].includes(this.phase)||this.duo.phase==='forming'), '지금은 일시정지할 수 없습니다.');
        this.left = this.deadline === null ? 0 : Math.max(0, this.deadline - now);
        this.deadline = null;
        this.paused = true;
        this.phaseRevision++;
        if(this.ranking)this.ranking.lastAt=now;
        break;
      case 'resumeGame':
        ensure(this.paused&&!(this.ranking&&this.settings.partyMode==='duo'&&this.duo.phase!=='confirmed'),'편성을 확정하고 다시 진행하세요.');
        this.paused = false;
        this.phaseRevision++;
        this.deadline = this.phase==='LOBBY' || this.teamFinal || this.phase === 'BATTLE' ? null : now + this.left;
        this.lastTickAt = now;
        if(this.ranking)this.ranking.lastAt=now;
        break;
      case 'rematch': this.reset(now); break;
      case 'close': clearReel(this);this.duo.endLeague();this.ranking?.invites.end();this.closed = true; break;
    }
    return {};
  }
  focus(p) {
    if(this.teamFinal)return this.teamFinal.currentMatchId;
    if(this.cup)return this.cup.focus(p);
    if(this.ranking&&!this.competition)return this.ranking.focus(p);
    const active = this.competition?.active ?? [];
    if (p.role === 'teacher') return p.focus ?? active[0]?.id ?? null;
    const includes = (a, id) => a.balls.some(b => b.id === id);
    const own = active.find(a => includes(a, p.id)&&(!a.done||!this.ranking?.tournament||
      this.competition.tick-(this.duelReports.get(a.id)?.endedCompetitionTick??this.competition.tick)<270));
    return own?.id ?? (active.some(a=>a.id===p.focus)?p.focus:null) ??
      (this.ranking?.tournament?this.focus(this.teacher):null);
  }
  isPrivateRumble(p) {
    return p.role === 'student' && this.competition?.stage === 'rumble';
  }
  cacheBroadcast() {
    if(this.cup)return this.cup.follow();
    let selected=this.competition?.active.find(a=>a.id===this.teacher.focus);
    if(selected?.done&&(this.lastBroadcast?.id!==selected.id||this.lastBroadcast?.tick!==selected.tick)){
      this.lastBroadcast=arenaSnapshot(selected);
      this.broadcastHoldUntilTick=this.competition.tick+(signatureBuild(this)?270:0);
    }
    if(signatureBuild(this)&&this.teacher.autoWatch!==false&&this.competition?.stage==='tournament'&&
      (!selected||selected.done&&this.competition.tick>=this.broadcastHoldUntilTick)){
      // Preserve the selected KO and winner hold before following the next
      // live duel. A manual pin lasts through this match's ending only.
      const next=this.competition.active.find(a=>!a.done);
      if(next){this.teacher.focus=next.id;this.teacher.pinnedMatchId=null;this.lastBroadcast=null;selected=next;}
      else if(!selected)this.teacher.focus=null;
    }
    if(selected?.done && (this.lastBroadcast?.id!==selected.id||this.lastBroadcast?.tick!==selected.tick))this.lastBroadcast=arenaSnapshot(selected);
  }
  resultsFor(p) {
    if(this.teamFinal)return {league:this.ranking.leagueStandings,team:this.teamFinal.result??null,...(this.teamFinal.podium?{tournament:this.teamFinal.podium}:{})};
    if (!this.competition) return null;
    const results = this.competition.results;
    if(this.ranking?.finalsStarted)return {...results,league:this.ranking.leagueStandings};
    return this.isPrivateRumble(p) ? { tournament: results.tournament, rumble: results.rumble.filter(row => row.id === p.id) } : results;
  }
  personalRumble(p) {
    const c = this.competition;
    const arena = c?.active[0];
    const ball = arena?.balls.find(b => b.id === p.id);
    if (!ball) return null;
    const result = c.results.rumble.find(row => row.id === p.id) ?? arena.results?.find(row => row.id === p.id);
    return { id: p.id, name: p.name, ballId: ball.ballId ?? p.build.ballId, classId: ball.classId,
      path: ball.path ?? p.build.path, element: ball.element, level: ball.level, ...(ball.prestige?{prestige:ball.prestige}:{}), tier: tierOf(ball.level),
      hp: Math.max(0, Math.round(ball.hp * 10) / 10), maxHp: ball.maxHp, alive: ball.alive,
      rank: result?.rank ?? (ball.rank > 0 ? ball.rank : null),
      killedById: result?.killedById ?? ball.killedById ?? null,
      killedByName: result?.killedByName ?? ball.killedByName ?? null,
      cause: result?.cause ?? ball.cause ?? null };
  }
  frame(p,includeEnding=true) {
    if(this.teamFinal)return this.teamFinal.frame();
    if(this.ranking&&!this.competition)return this.ranking.frame(p,includeEnding);
    const c = this.competition;
    if (!c) return null;
    if (this.isPrivateRumble(p)) {
      // Rumble spectators never receive positions, projectiles or another pupil's
      // private frame. The authoritative simulation still runs on this server.
      return { battleId: c.battleId, mode: c.mode, stage: c.stage, round: c.round, roundSize: c.roundSize,
        tick: c.tick, waitTicks: c.waitTicks, done: c.done, matches: [], bracket: [], arenas: [],
        aliveCount: c.active[0]?.balls.filter(b => b.alive).length ?? 0, totalCount: c.builds.length,
        personal: this.personalRumble(p), results: this.resultsFor(p) };
    }
    const frame=competitionSnapshot(c, this.cup?null:this.focus(p));
    if(this.cup)this.cup.present(frame,p);
    else if(this.ranking?.tournament){
      const broadcast=c.active.find(a=>a.id===this.focus(this.teacher));
      frame.broadcast=broadcast?{id:broadcast.id,players:broadcast.balls.map(b=>({
        id:b.id,name:b.name,hp:Math.max(0,Math.round(b.hp*10)/10),maxHp:b.maxHp
      }))}:null;
    }
    if(p.role==='teacher'&&!frame.arenas.length&&this.lastBroadcast?.id===p.focus) {
      frame.arenas=[this.lastBroadcast];frame.selectedResult={matchId:this.lastBroadcast.id,reason:this.lastBroadcast.reason,results:this.lastBroadcast.results};
    }
    if(p.role==='teacher'){
      if(this.ranking?.tournament&&this.phase==='RESULTS'){
        frame.selectedResult=this.duelReports.get(p.focus)??[...this.duelReports.values()].at(-1);
      }
      // Recommendations have a 750 ms cache. Don't offer stale match buttons.
      frame.featured=this.featured.update(c.active,this.lastTickAt)
        .filter(row=>c.active.some(a=>a.id===row.matchId&&!a.done));
    }
    return frame;
  }
  stateOrder(){return {stateSeq:++this.stateSeq,phaseRevision:this.phaseRevision,runGeneration:this.runGeneration};}
  battlePacket(p){return {type:'battle',runId:this.runId,...this.stateOrder(),battle:this.frame(p,false)};}
  state(p, now) {
    const order=this.stateOrder(),duo=this.duo.view(p,now);
    if(this.ranking) {
      const current=this.ranking.state(p,this.duo.enabled?duo:null),isTeacher=p.role==='teacher';
      if(this.pickRound)Object.assign(current.me,this.pickRound.privateView(p.id));
      if(this.ranking.tournament&&!this.teamFinal&&!isTeacher&&this.phase==='RESULTS'){
        current.me.recentMatches=[...this.duelReports.values()].filter(m=>m.players.some(x=>x.id===p.id)).slice(-3).reverse()
          .map(m=>({...m,result:m.winnerId===p.id?'win':'loss',opponent:m.players.find(x=>x.id!==p.id)}));
      }
      return {type:'state',room:{code:this.code,runId:this.runId,...order,...(duo?{duo:this.teamFinal?{...duo,duos:[]}:duo}:{}),phase:this.phase,paused:this.paused,deadline:this.deadline,
        serverTime:now,remainingMs:this.teamFinal?this.teamFinal.remainingMs:(this.phase==='LOCKED'||this.pickRound)?(this.paused?this.left:Math.max(0,(this.deadline??now)-now)):current.ranking.remainingMs,settings:this.settings,economyVersion:ECONOMY_VERSION,...this.versions,
        ...(this.pickRound?{lastPick:this.pickRound.summary()}:{}),
        ...(this.lastPickIds?{lastPickIds:this.lastPickIds}:{}),
        choiceOnly:this.choiceOnly,choiceEndsAt:this.choiceEndsAt,
        ...(isTeacher&&this.choiceOnly?{pendingStudents:this.ranking.pendingStudents()}:{}),
        ...(this.teamFinal?{teamFinal:this.teamFinal.view(isTeacher)}:{}),
        ranking:current.ranking,battle:this.frame(p),results:this.phase==='RESULTS'?
          {...(this.competition||this.teamFinal?this.resultsFor(p):{ranking:this.ranking.finalStandings??this.ranking.standings()}),
            ...reelSummary(this),battleAwards:battleAwards(this),...(this.awards?{awards:this.awards,awardEntrants:this.awardEntrants}:{})}:null,
        cheers:(this.competition||this.teamFinal)&&this.phase==='BATTLE'?this.cheers.filter(c=>now-c.at<3500):[],
        announcements:this.announcementsAt(now),
        bankIsDefault:!!this.bank.isDefault,
        players:[...this.students.values()].map(s=>({id:s.id,name:s.name,connected:Boolean(s.socket),waiting:s.waiting,
          rating:s.rating??1000,...(s.activityPoints!=null?{activityPoints:s.activityPoints,leagueScore:s.rating+s.activityPoints}:{}),queued:Boolean(s.queue),currentMatch:s.currentMatch,
          ...(isTeacher?{correct:s.correct,answered:s.answered,
            initialAnswered:s.initialAnswered,initialQuestionCount:s.initialQuestionCount,initialCorrect:s.initialCorrect,
            initialQuizComplete:s.initialQuestionCount>0&&s.initialAnswered===s.initialQuestionCount,
            ...(this.phase==='FORGE'&&signatureBuild(this)&&!s.waiting?forgeProgress(s,this.ranking.tournament):{}),
            prestige:Math.max(0,...(s.inventory?.slots??[]).map(b=>b?.prestige??0)),
            level:Math.max(0,...(s.inventory?.slots??[]).filter(Boolean).map(b=>b.level))}:{}),
          // The frozen entrant (including temporary core) supersedes the teacher's training maximum.
          ...(signatureBuild(this)&&this.competition&&!s.waiting?
            {level:s.build.level,prestige:s.build.prestige??0,classId:s.build.classId,ballId:s.build.ballId,rulesetId:this.rulesetId,
              seed:this.cup?.seeds.get(s.id),ballName:this.competition.byId.get(s.id)?.ballName}:{})})),
        ...(isTeacher?{bank:bankPreview(this.bank)}:{})},me:{id:p.id,name:p.name,role:p.role,waiting:p.waiting,...current.me}};
    }
    const isTeacher = p.role === 'teacher';
    const players = [...this.students.values()].map(s => ({
      id: s.id, name: s.name, connected: Boolean(s.socket), waiting: s.waiting,
      locked: s.build.locked, level: s.build.level, tier: tierOf(s.build.level), classId: s.build.classId,
      ballId: s.build.ballId, path: s.build.path, element: combatElement(s.build),
      ...(isTeacher ? { answered: s.answered, correct: s.correct, best: s.build.best } : {})
    }));
    const build=publicBuild(p.build);
    return { type: 'state', room: { code: this.code, runId: this.runId, ...order,...(duo?{duo:this.teamFinal?{...duo,duos:[]}:duo}:{}), phase: this.phase, paused: this.paused,
      deadline: this.deadline, remainingMs: this.paused ? this.left : Math.max(0, (this.deadline ?? now) - now),
      serverTime: now, settings: this.settings, bankIsDefault:!!this.bank.isDefault, ...this.versions, players, ...(isTeacher ? { bank: bankPreview(this.bank) } : {}),
      battle: this.competition && this.frame(p), results: this.resultsFor(p),
      cheers: this.cheers.filter(c => now - c.at < 3500),announcements:this.announcementsAt(now) },
      me: { id: p.id, name: p.name, role: p.role, waiting: p.waiting, correct: p.correct, answered: p.answered,
        ...build, tier: tierOf(build.level), pendingForge:build.lastForge??null,
        ...(signatureBuild(this)&&!isTeacher?{achievements:{discovered:['basic',...(p.discoveredHidden??[])]}}:{}),
        question: this.phase === 'QUIZ' ? publicQuestion(p.questions[p.answered]) : null, lastAnswer: p.lastAnswer } };
  }
}

import {settingsFields,lastPickScreen,perkLabel} from './special325.js';
import {mountReel} from './showreel324.js';
import {collectNews,protectPresses} from './classroom-input.js';
import {isDuo,composing,formation,consentPanel,actDuo,tickDuo,management,bindDuoDrag} from './duo316.js';
import {guideMarkup,bindGuide} from './signature-guide.js';
import {refreshOfferClock} from './signature-forge.js';
import {displayLevelText} from './packages/content/economy.js';
import { GameConnection, getSavedSession } from "./session-network.js";
import { lobby, roster, quiz, forge, locked, waiting, phases, modes, esc, button, who } from "./session-screens.js";
import {EndPresentation,retainResult} from './end-presentation.js';
import { Broadcast } from "./session-battle.js";
import { drawEmblem, unlockAudio } from "./arena.js";
import { CLASSES } from "./packages/content/classes.js";
import { PATHS, getBall } from "./packages/content/balls.js";
import { tierOf } from "./packages/content/economy.js";
import {RankingView} from './ranking-view.js';
import {closeLab} from './replay-lab.js';
import {receiveReplay} from './classroom-replay.js';
import {attendance,bankFields,samePhase} from './classroom-live.js';
import {ForegroundReceipt,forgeChoiceAllowed,forgeDisplayMs,classroomClock} from './classroom-flow.js';
import {fillIcons} from './icons.js';
import {teacherPrep,TeacherCast,teacherControls,affectedCount,nextAction} from './teacher-v331.js';
import {reviewIds} from './signature-lab.js';
import {isTeamRoom} from './team-settings.js';
import {loadTeamArt} from './team-art.js';
import {teamResults,teamStageLabel} from './team-finals.js';
import {classResults} from './results-v331.js';

export { getSavedSession };

const screens = { LAST_PICK:lastPickScreen, LOBBY:lobby, QUIZ:quiz, FORGE:forge, LOCKED:locked, RESULTS:classResults };
const symbols = {LAST_PICK:'',ACTIVE:'✦',DRAINING:'◷',LOBBY:"⌂", QUIZ:"?", FORGE:"✧", LOCKED:"◆", BATTLE:"✹", RESULTS:"★" };

function formatClock(ms) {
  const seconds = Math.max(0,Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,"0");
}

function readOptions() {
  const motion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const defaults = {sound:false,music:true,haptics:false,volume:.6,sfxVolume:.7,musicVolume:.2,skin:'painted-core',low:false, shake:!motion, reduced:motion};
  try { return {...defaults,...JSON.parse(localStorage.getItem("ballforge-prefs") || "{}")}; }
  catch { return defaults; }
}

function nodeWith(root, selector, html) {
  const node = root.querySelector(selector);
  if (node._html !== html) {
    const prior=node.querySelector('.sf-quiz[data-question-key]');
    if(prior){
      const template=document.createElement('template');template.innerHTML=html;
      const next=template.content.querySelector('.sf-quiz[data-question-key]');
      if(next?.dataset.questionKey===prior.dataset.questionKey){
        for(const old of prior.querySelectorAll('[data-action=answer]')){const fresh=[...next.querySelectorAll('[data-action=answer]')].find(x=>x.dataset.value===old.dataset.value);if(fresh){old.disabled=fresh.disabled;old.className=fresh.className;}}
        for(const selector of ['.sf-quiz-meta','progress','.sf-feedback','[data-action=quizNext]']){
          const old=prior.querySelector(selector),fresh=next.querySelector(selector);
          if(old&&fresh){if(selector==='progress')old.value=fresh.value;else if(old.outerHTML!==fresh.outerHTML)old.replaceWith(fresh);}
          else if(fresh)prior.append(fresh);else old?.remove();
        }
        node._html=html;return false;
      }
    }
    node.innerHTML = html;
    node._html = html;
    return true;
  }
  return false;
}

export async function startSession(args) {
  if (!args?.mount || !["create","join","resume"].includes(args.mode)) throw new Error("접속 방식을 확인해 주세요.");
  const ui = new SessionUI(args);
  try {
    const identity = await ui.connection.open(args);
    ui.identity = identity;
    ui.attach();
    return ui;
  } catch (err) {
    ui.dispose(false);
    throw err;
  }
}

export class SessionUI {
  constructor(args) {
    this.args = args;
    this.root = args.mount;
    this.options = readOptions();
    this.resultsClock=new EndPresentation(()=>{
      this.render();
      if(this.attached&&!this.destroyed)window.scrollTo({top:0,behavior:'instant'});
    });
    this.settingsChanged = () => { this.options = readOptions(); this.render(); };
    this.chosenElement = "fire";
    this.busy = false;
    this.networkMessage = "";
    this.feedback = "";
    this.connection = new GameConnection(args.wsUrl, {
      message: m => this.receive(m),
      status: m => this.status(m),
      admitted: args.admitted,
      notice: m => this.notify(m),
      terminal: m => this.terminal(m)
    });
    this.qrFailed=e=>{
      if(!e.target.matches?.('img[data-qr]'))return;
      e.target.hidden=true;
      e.target.parentElement.querySelector('[data-qr-error]').hidden=false;
    };
    this.click = e => { this.onClick(e).catch(err => this.notify(err.message)); };
    this.change = e => { this.onChange(e).catch(err => this.notify(err.message)); };
    this.input = e => {
      const form = e.target.closest('[data-form="settings"]');
      if (form) this.settingsDraft = {...this.room.settings,...this.settingsDraft,...settingsFields(form)};
    };
    this.submit = e => { this.onSubmit(e).catch(err => this.notify(err.message)); };
  }

  get locked(){
    return !!(this.destroyed||this.ended||this.networkMessage||!this.connection.ready);
  }

  status(message){
    this.networkMessage=message;
    if(message){
      this.cast?.stopAutoBroadcast?.({manual:true});
      if(this.ranking){this.ranking.autoMatches=false;this.ranking.autoAwaiting=false;this.ranking.autoAttempted=null;clearTimeout(this.ranking.autoQueueTimer);this.ranking.autoQueueTimer=null;}
      this.resultsClock?.cancel();
      for(const source of [this.cast,this.ranking,this.broadcast]){
        if(!source)continue;
        source.ending?.cancel();
        source.view?.cancelFinish();
        source.views?.get(source.watchedId)?.view.cancelFinish();
        source.liveId=source.watchedId=null;
      }
      this.ack?.cancel();
      this.ranking?.ack.cancel();
      this.ranking?.auto.clear();
      if(this.attached)this.root.querySelector('dialog[open]:has(button[value="ok"])')?.close('cancel');
    }
    // A restored full state may already be present. Re-render after pending
    // commands have been reconciled, even if no player or phase has changed.
    this.render();
  }

  attach() {
    if(this.attached||this.destroyed)return;
    this.attached = true;
    this.root.classList.add("sf-session");
    this.root.innerHTML = '<div class="sf-shell"><header class="sf-top"><button type="button" class="sf-brand" data-action="exit" aria-label="게임 입장 화면"><img src="./assets/forge.svg" alt=""><i>DS</i> BALL FORGE</button><div class="sf-top-tools"><button type="button" class="bf-music-toggle" data-bgm aria-pressed="' + String(this.options.music) + '">' + (this.options.music?'♪ 음악 끄기':'♪ 음악 켜기') + '</button><button type="button" data-action="classNews" hidden>소식<b></b></button><button type="button" data-action="fieldGuide">도감</button><button type="button" data-action="prefs">환경 설정</button><button type="button" data-action="exit">입장 화면</button></div></header>' +
      '<div data-banner role="status"></div><div class="sf-status" data-head></div><div class="sf-sr-only" data-phase-announcement role="status" aria-live="polite" aria-atomic="true"></div><div class="sf-wrap"><div data-duo-overlay></div><div data-body></div><nav class="sf-operations" aria-label="교사 운영" data-ops></nav></div><div data-feedback role="status" aria-live="polite"></div></div><dialog class="sf-dialog"></dialog>';
    this.root.addEventListener("error",this.qrFailed,true);
    if(!this.teacher)this.presses=protectPresses(this);
    this.root.addEventListener("click",this.click);
    this.removeDrag=bindDuoDrag(this);
    this.root.addEventListener("input",this.input);
    this.root.addEventListener("change",this.change);
    this.root.addEventListener("submit",this.submit);
    window.addEventListener("forge-settings",this.settingsChanged);
    this.ack=new ForegroundReceipt(()=>{const r=this.me?.pendingForge;return {eligible:!this.teacher&&!this.ranking&&!this.busy&&!this.networkMessage&&this.connection.ready&&r&&!r.acknowledged&&forgeChoiceAllowed(this.room,this.me,Date.now()+(this.serverOffset||0)),node:this.root.querySelector('[data-result-id]'),key:[this.room?.runId,this.me?.slotId??0,r?.resultId].join(':'),resultId:r?.resultId,delay:forgeDisplayMs(r,this.options.reduced)};},c=>this.cmd('ackForge',{resultId:c.resultId}));
    this.timer = setInterval(() => this.updateClock(),250);
    this.render();
  }

  receive(message) {
    if(this.destroyed||this.ended)return;
    if (message.type === "battle") {
      if (!this.room || this.room.phase==='RESULTS' || message.runId && this.room.runId !== message.runId) return;
      this.lastFrame = message.battle;
      if (this.room?.phase === "BATTLE") this.broadcast?.update(this.lastFrame);
      this.ranking?.updateFrame(this.lastFrame);
      this.cast?.updateFrame(this.lastFrame);
      return;
    }
    if (message.type !== "state") return;
    const old = this.room;
    if(old&&message.room.runGeneration<old.runGeneration)return;
    if (old?.runId===message.room.runId && (old.phaseRevision>message.room.phaseRevision ||
        old.phase==='RESULTS' && message.room.phase!=='RESULTS')) return;
    this.previousPhase=old?.runId===message.room.runId?old?.phase:null;
    this.room = message.room;
    // The transport orders both packet types by stateSeq. A full state can
    // carry the only terminal arena, including when the last duel drains.
    this.lastFrame = this.room.battle ?? null;
    const revoked=(this.me?.incomingChallenge||this.me?.outgoingChallenge)&&message.me.challengeNotice;
    const matchChanged=message.me.currentMatch!==this.me?.currentMatch;
    this.me = message.me;
    if(this.resultsClock){
      if(old?.runId!==this.room.runId||this.room.phase!=='RESULTS')this.resultsClock.cancel();
      else if(!this.room.teamFinal&&old?.phase!=='RESULTS')retainResult(this,old,this.resultsClock);
    }
    if(this.attached&&old){
      const dialog=this.root.querySelector('dialog');
      if(!samePhase(old,this.room)&&dialog.querySelector('button[value="ok"]')&&dialog.open)dialog.close('cancel');
      const teamStage=this.room.teamFinal?.stage;
      const teamStarted=teamStage&&teamStage!==old.teamFinal?.stage&&['intro','countdown','live','holding'].includes(teamStage);
      // A final consent window can open while the previous replay is still playing.
      const vote=this.me.role!=='teacher'&&this.room.duo?.invite;
      if(vote){
        document.querySelector('#overlay[open]')?.close();
        if(dialog.open&&!dialog.querySelector('[data-replay-pending],.sf-replay'))dialog.close('cancel');
      }
      if((vote||matchChanged||teamStarted)&&dialog.open&&dialog.querySelector('[data-replay-pending],.sf-replay')){
        this.connection.cancelReplay?.();
        closeLab(dialog);
      }
    }
    if(old?.runId!==this.room.runId)window.forgeSeenProfiles=new Set();
    window.forgeSeenProfiles??=new Set();
    for(const b of this.me.inventory?.slots||[this.me])if(b?.classId)window.forgeSeenProfiles.add(b.classId);
    const receipt=this.me.pendingForge;
    if(receipt&&!receipt.acknowledged&&receipt.resultId!==this.shownReceipt){this.shownReceipt=receipt.resultId;this.receiptReady=false;clearTimeout(this.receiptTimer);this.receiptTimer=setTimeout(()=>{this.receiptReady=true;this.render();},forgeDisplayMs(receipt,this.options?.reduced));}
    this.teacher = this.me.role === "teacher";
    this.serverOffset = this.room.serverTime - Date.now();
    if (this.room.phase === "LOBBY") {
      // A repeated join broadcast must not replace a form while a teacher is typing.
      const formState = JSON.stringify([this.room.runId,this.room.settings,this.room.players,this.room.bank,this.me,this.room.duo,this.room.paused]);
      if (this.formState === formState) return;
      this.formState = formState;
    } else this.formState = null;
    if (old && (old.runId !== this.room.runId || old.phase !== this.room.phase)) {
      if(this.room.phase==='LAST_PICK')document.querySelector('#overlay[open]')?.close();
      this.closeReview?.();this.closeReview=null;
      this.answerFeedback = null;this.ack?.cancel();this.allCandidates=false;
      this.forgeFx = null;
      clearTimeout(this.fxTimer);
      clearTimeout(this.answerTimer);
      this.settingsDraft = this.bankError = this.lobbyKey = null;
      this.connection.cancelReplay?.();
      const dialog=this.attached&&this.root.querySelector('dialog');
      if(dialog){closeLab(dialog);if(dialog.open)dialog.close();}
      if (old.runId !== this.room.runId) {
        this.ranking?.destroy();this.ranking=null;
        this.cast?.destroy();this.cast=null;
        this.broadcast?.destroy();this.broadcast=null;
        this.duoPick=this.lastDuoNotice=null;
        this.pendingCommand=null;
        this.busy=false;
        this.protect=this.editTrait=this.receiptReady=false;
        this.shownReceipt=null;
        clearTimeout(this.receiptTimer);
        clearTimeout(this.cheerTimer);
        clearTimeout(this.toastTimer);
        this.chosenElement = "fire";
        this.firstMatchNotice=false;
        this.cheerUntil = 0;
      }
      this.feedback = "";
      if (this.attached&&!this.resultsClock?.frame) window.scrollTo({top:0,behavior:"instant"});
    }
    if(revoked&&!['ACTIVE','DRAINING'].includes(this.room.phase))return this.notify(revoked);
    this.render();
  }

  render() {
    if (!this.attached || this.destroyed) return;
    const { room, me } = this;
    const holding=!!this.resultsClock?.frame;
    this.root.querySelector('.sf-wrap').inert=!this.ended&&(this.locked||holding);
    if(holding)return;
    const replayStatus=this.root.querySelector('[data-replay-status]');
    if(replayStatus)replayStatus.textContent=this.networkMessage;
    const banner = this.networkMessage || (room?.paused ? "잠시 멈췄어요 · 현재 화면은 그대로예요" : "");
    this.root.querySelector('[data-banner]').setAttribute('aria-live',this.networkMessage?'polite':'off');
    nodeWith(this.root,"[data-banner]",banner ? '<div class="sf-banner">' + esc(banner) + '</div>' : '');
    nodeWith(this.root,"[data-feedback]",this.feedback ? '<div class="sf-toast">' + esc(this.feedback) + '</div>' : '');
    if (this.ended) {
      this.reelStop?.();
      this.closeReview?.();this.closeReview=null;
      this.cast?.destroy();this.cast=null;
      this.ranking?.destroy();this.ranking=null;
      this.broadcast?.destroy();
      this.broadcast = null;
      nodeWith(this.root,"[data-head]","");
      this.root.querySelector("[data-body]").inert=false;
      nodeWith(this.root,"[data-duo-overlay]","");
      this.root.querySelector("[data-action=classNews]").hidden=true;
      nodeWith(this.root,"[data-body]",'<section class="sf-panel sf-wait"><h2>접속 종료</h2><p>' + esc(this.ended) + '</p>' + (this.ended.includes('새로고침')?button('refresh','새로고침','sf-primary'):button("exit","입장 화면으로","sf-primary")) + '</section>');
      nodeWith(this.root,"[data-ops]","");
      return;
    }
    if (!room) {
      nodeWith(this.root,"[data-body]",'<div class="sf-panel sf-wait">방 정보를 불러오고 있습니다.</div>');
      return;
    }
    const shell=this.root.querySelector('.sf-shell');
    shell.classList.toggle('is-teacher',this.teacher);
    shell.classList.toggle('is-student',!this.teacher);
    shell.dataset.phase=room.phase;
    if(this.teacher&&!shell.querySelector('.ct-toolbar')){
      const head=shell.querySelector('[data-head]'),toolbar=document.createElement('div');
      toolbar.className='ct-toolbar';head.before(toolbar);
      toolbar.append(head,shell.querySelector('[data-ops]'));
    }
    const hasClock = !['LOBBY','RESULTS'].includes(room.phase)&&!room.battle?.cupPresentation?.finalists;
    const team=isTeamRoom(room),tf=room.teamFinal;
    const modeLabel=isDuo(room)?'듀오 · '+(team?'흑백 팀 결정전':room.settings.finalTournament?'토너먼트':'리그'):team?'리그 → 흑백 팀 결정전':room.settings.mode==='ranking'&&room.settings.finalTournament?'리그 → 토너먼트':modes[room.settings.mode];
    if(room.phase==='LOBBY'&&(team||isTeamRoom({settings:this.settingsDraft||room.settings})))loadTeamArt('teamLobby');
    shell.classList.toggle('is-team-final',!!tf);
    const phaseLabel=composing(room)?room.duo.phase==='forming'?'짝 정하기':'편성 확인':tf?teamStageLabel(tf.stage):room.battle?.cupPresentation&&room.phase!=='RESULTS'?'토너먼트':room.choiceOnly?'선택 마무리':room.phase==='FORGE'?'첫 강화':phases[room.phase];
    const phaseKey=[room.runId,room.phase,room.choiceOnly,room.paused,me.waiting,modeLabel,tf?.stage].join(':');
    if(this.phaseAnnouncementKey!==phaseKey){
      this.phaseAnnouncementKey=phaseKey;
      nodeWith(this.root,'[data-phase-announcement]',esc(modeLabel+' · '+(room.paused?'잠시 멈췄어요':me.waiting?'다음 판 대기':phaseLabel)));
    }
    const {online,waiting:late}=attendance(room);
    const role = this.teacher ? '접속 '+online.length+'명'+(late.length?' · 다음 판 대기 '+late.length+'명':'') :
      me.waiting ? "관전자" : esc(who(room,me.id,me.name||this.identity?.name||'학생'));
    nodeWith(this.root,"[data-head]",'<div class="sf-status-inner"><div class="sf-context"><b class="bf-copyable">방 ' + esc(room.code) + '</b><span>' + role + '</span><span>' + esc(modeLabel) + '</span>' + perkLabel(room.lastPickIds?.[me.id]) + '</div><div class="sf-phase"><span>' + symbols[room.phase] + '</span> ' +
      esc(room.paused?'잠시 멈췄어요':phaseLabel) + (hasClock ? ' <time data-clock></time>' : '') + '</div></div>');
    collectNews(this,room);
    const interrupt=JSON.stringify([this.locked,room.paused,room.duo?.invite?.id,me.incomingChallenge?.inviteId]);
    if(this.interrupt!==interrupt)this.presses?.cancel();
    this.interrupt=interrupt;
    const body = this.root.querySelector("[data-body]");
    const forming=composing(room);
    const voting=room.duo?.invite?.kind==='league'&&!this.teacher;
    nodeWith(this.root,'[data-duo-overlay]',voting?consentPanel(this):'');
    body.inert=!!voting||!!(room.paused&&!this.teacher);
    const previousNotice=this.lastDuoNotice,serial=this.duoNoticeSerial;
    this.duoNoticeSerial=room.duo?.noticeSerial;
    this.lastDuoNotice=room.duo?.notice;
    if(this.lastDuoNotice&&(serial!==this.duoNoticeSerial||previousNotice!==this.lastDuoNotice)&&!forming)queueMicrotask(()=>this.notify(this.lastDuoNotice));
    const liveRank=!forming&&room.settings.mode==='ranking' && ['ACTIVE','DRAINING'].includes(room.phase);
    const prep=['QUIZ','FORGE'].includes(room.phase);
    if(!liveRank && this.cast){this.cast.destroy();this.cast=null;}
    if(forming){
      this.ranking?.destroy();this.ranking=null;
      this.broadcast?.destroy();this.broadcast=null;
      this.renderScreen(body,formation);
    } else if(this.teacher && liveRank){
      if(!this.cast){body._html=null;this.cast=new TeacherCast(body,this);}
      this.cast.update();
    } else if(!this.teacher && !me.waiting && (prep || liveRank)){
      this.broadcast?.destroy();this.broadcast=null;
      if(!this.ranking){body._html=null;this.ranking=new RankingView(body,this);}
      this.ranking.update();
    } else if (room.phase === "BATTLE" || room.phase==="LOCKED"&&(tf||room.battle?.cupPresentation)) {
      this.ranking?.destroy();this.ranking=null;
      if (!this.broadcast) {
        body._html = null;
        this.broadcast = new Broadcast(body,this);
      }
      this.broadcast.update(this.lastFrame || room.battle);
    } else {
      this.ranking?.destroy();this.ranking=null;
      this.broadcast?.destroy();
      this.broadcast = null;
      const screen = tf&&room.phase==='RESULTS'?teamResults:this.teacher&&prep ? teacherPrep : me.waiting && !["RESULTS","LOBBY"].includes(room.phase) ? waiting : screens[room.phase];
      if(screen)this.renderScreen(body,screen);
    }
    // The first arrival (or last disconnect) changes the Start button but
    // should not collapse an open management menu.
    const menuOpen=room.phase==='LOBBY'&&this.renderPhase===room.phase&&this.root.querySelector('.sf-close-room')?.open;
    if(nodeWith(this.root,"[data-ops]",this.teacher ? teacherControls(room,this.busy||this.locked) : '')&&menuOpen)
      this.root.querySelector('.sf-close-room').open=true;
    this.renderPhase=room.phase;
    mountReel(this);
    this.updateClock();
    this.ack?.refresh();fillIcons(this.root);
  }

  renderScreen(body,screen){
    const {room,me}=this;
    const same=this.renderPhase===room.phase;
    const focused=body.contains(document.activeElement)?document.activeElement:null;
    const scrolls=[...body.querySelectorAll('.ct-roster ul,.sf-roster')].map(el=>el.scrollTop);
    const hostLobby=this.teacher&&room.phase==='LOBBY';
    const key=hostLobby&&JSON.stringify([room.runId,room.settings,room.bank,room.bankIsDefault,this.bankError,this.busy,this.settingsDraft?.mode,this.settingsDraft?.finalMode,this.settingsDraft?.partyMode,room.duo?.phase]);
    const people=hostLobby&&body.querySelector('.sf-people');
    if(people&&key===this.lobbyKey){
      // A number field may be mid-edit, including native composition/caret
      // state that cannot be recovered via setSelectionRange. Keep it mounted.
      if(this.rosterKey===this.formState)return;
      this.rosterKey=this.formState;
      people.outerHTML=roster(this,true);
      body._html=null;
      if(focused?.dataset.action==='remove'){
        [...body.querySelectorAll('[data-action=remove]')].find(b=>b.dataset.value===focused.dataset.value)?.focus({preventScroll:true});
      }
    }else{
      this.lobbyKey=key;
      this.rosterKey=this.formState;
      const open=[...body.querySelectorAll('details')].map(el=>el.open);
      if(!nodeWith(this.root,'[data-body]',screen(this)))return;
      const field=focused?.name;
      if(field&&['questionCount','quizSeconds','forgeSeconds','mode','sessionMinutes','finalMode','partyMode','formationSeconds','showreel','showScope','lastPick','overdrive'].includes(field))
        body.querySelector('[name="'+field+'"]')?.focus({preventScroll:true});
      if(same)body.querySelectorAll('details').forEach((el,i)=>{if(open[i])el.open=true;});
      const canvas=body.querySelector('canvas[data-emblem]');
      if(canvas)drawEmblem(canvas,{ballId:me.ballId,classId:me.classId||'basic',element:me.element||'neutral',level:me.level||0});
    }
    if(same)body.querySelectorAll('.ct-roster ul,.sf-roster').forEach((el,i)=>{if(scrolls[i])el.scrollTop=scrolls[i];});
  }

  updateClock() {
    if(this.resultsClock?.frame)return;
    if(this.attached)tickDuo(this);
    const clock = this.attached && this.root.querySelector("[data-clock]");
    if (!clock || !this.room) return;
    this.ranking?.invite?.refresh();
    this.broadcast?.refreshCheers();
    const remaining=this.remaining();
    const finals=this.root.querySelector('[data-finals-countdown]');
    if(finals)finals.textContent=this.room.paused?'잠시 멈춤':String(Math.max(1,Math.ceil((remaining??0)/1000)));
    const time = remaining==null?'':formatClock(remaining);
    if (clock.textContent !== time) clock.textContent = time;
    refreshOfferClock(this.root,(this.room.ranking?.clockMs??0)+(this.room.paused?0:Math.max(0,Date.now()+this.serverOffset-this.room.serverTime)));
    const fixed=time?time.padStart(5,'0'):'';
    for(const secondary of this.root.querySelectorAll('[data-prep-clock],[data-quiz-clock]')){
      const value=this.room.paused&&secondary.hasAttribute('data-quiz-clock')?'일시정지':fixed;
      if(secondary.textContent!==value)secondary.textContent=value;
    }
  }

  remaining(){
    const room=this.room,now=Date.now()+(this.serverOffset||0);
    if(room.choiceOnly)return Math.max(0,room.remainingMs-(room.paused?0:Math.max(0,now-room.serverTime)));
    return classroomClock(room,this.lastFrame||room.battle,now);
  }

  notify(message) {
    this.feedback = message;
    this.render();
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.feedback = "";
      if (this.attached && !this.destroyed) nodeWith(this.root,"[data-feedback]","");
    },3500);
  }

  async cmd(type, fields, done) {
    if (this.busy||this.locked)return;
    const command=this.pendingCommand={runId:this.room.runId,type};
    this.busy=true;
    if(type==='bank')this.bankError='';
    try{
      this.render();
      const data=await this.connection.request(type,fields);
      if(!this.destroyed&&!this.ended&&this.pendingCommand===command&&this.room.runId===command.runId)done?.(data);
    }catch(err){
      if(this.destroyed||this.ended||this.pendingCommand!==command)return;
      if(type==='bank'&&this.room.phase==='LOBBY')this.bankError=err.message;
      this.notify(err.message);
    }finally{
      if(this.pendingCommand===command){
        this.pendingCommand=null;
        this.busy=false;
        this.render();
      }
    }
  }

  modal(heading, html, yesLabel) {
    const start=this.room;
    if(this.destroyed||yesLabel&&this.locked)return Promise.resolve(false);
    const d = this.root.querySelector("dialog");
    const opener=document.activeElement,action=opener?.dataset?.action,value=opener?.dataset?.value;
    closeLab(d);
    d.innerHTML = '<div class="sf-modal"><h2>' + esc(heading) + '</h2><div class="sf-modal-body">' + html +
      '</div><form method="dialog" class="sf-actions"><button class="sf-button" value="cancel">' + (yesLabel ? "취소" : "닫기") + '</button>' +
      (yesLabel ? '<button class="sf-button sf-primary" value="ok">' + esc(yesLabel) + '</button>' : '') + '</form></div>';
    d.returnValue = "";
    this.presses?.cancel();
    d.showModal();
    return new Promise(resolve => d.addEventListener("close",() => {const target=opener?.isConnected?opener:[...this.root.querySelectorAll('[data-action]')].find(n=>n.dataset.action===action&&n.dataset.value===value);target?.focus({preventScroll:true});resolve(d.returnValue==="ok"&&!this.locked&&samePhase(start,this.room));},{once:true}));
  }

  async previewBank(offset = 0) {
    const start=this.room;
    const b = await this.connection.request("bankPreview",{offset});
    if(this.locked||!samePhase(start,this.room)||this.room.phase!=="LOBBY")return;
    const body = '<p>' + esc(b.filename) + ' · 총 ' + b.count + '문항</p><ol class="sf-preview" start="' + (offset + 1) + '">' + b.preview.map(q =>
      '<li><b>' + esc(q.text) + '</b><small>정답 · ' + esc(q.correctText) + '</small><p>' + q.answers.map(esc).join(' / ') + '</p></li>').join('') +
      '</ol><div class="sf-actions">' + (offset > 0 ? button("bankPage","이전 문항","",false,offset - 20) : '') +
      (offset + 20 < b.count ? button("bankPage","다음 문항","",false,offset + 20) : '') + '</div>';
    this.modal("교사용 문제 미리보기",body);
  }

  async onClick(event) {
    const control = event.target.closest("[data-action]");
    if (!control || control.disabled || !this.root.contains(control)) return;
    const action = control.dataset.action, value = control.dataset.value;
    if(action==='refresh'){location.reload();return;}
    if (action === "exit") {
      this.dispose(false);
      this.args.onExit?.();
      return;
    }
    if (["codex","demo","awakeningDemo","lobbyDemo","compare","chooseClass"].includes(action)) return;
    if(!this.teacher&&this.room?.duo?.invite&&['prefs','fieldGuide','replay','highlight'].includes(action))return this.notify('먼저 대결 요청에 응답하세요.');
    if (action === "prefs") { window.openForgeSettings?.(); return; }
    const m = this.me, r = this.room;
    if (!r || this.locked) return;
    if(action==='duoManage')return this.modal('듀오 관리',management(this));
    if(/^(formation|pair|duo)\./.test(action)){
      if(this.teacher)this.root.querySelector('dialog[open]')?.close();
      return actDuo(this,action,value);
    }
    if(action==='reviewHidden'){
      if(!this.teacher&&r.phase==='RESULTS'&&!m.waiting){
        const ids=reviewIds(m.acceptedHidden);
        if(ids.length)this.closeReview=this.args.reviewHidden(ids);
      }
      return;
    }
    if(action==='fieldGuide'){
      const known=this.teacher?[]:m.achievements?.discovered??m.discoveredHidden??[];
      const closed=this.modal('볼 도감',guideMarkup(known));
      bindGuide(this.root.querySelector('dialog'),known);
      return closed;
    }
    if(action.startsWith('team')&&this.broadcast?.team)return this.broadcast.team.action(action,value);
    if(action.startsWith('cup')&&this.broadcast?.cup){
      const cast=this.broadcast,board=cast.cup,cp=cast.latest.cupPresentation;
      if(action==='cupDetail'){
        board.detail=!board.detail;cast.update(cast.latest);board.go(cast.latest.cupPresentation.round);
        board.actions.querySelector('[data-action=cupDetail]')?.focus({preventScroll:true});return;
      }
      if(action==='cupRound')return board.go(Number(value),true);
      if(action==='cupSplit'){board.split=!board.split;return cast.update(cast.latest);}
      if(!this.teacher||r.paused||this.busy)return;
      const controlRef={phaseRevision:r.phaseRevision,stageId:cp.stageId,channelRevision:cp.channelRevision};
      if(action==='cupSkipResult'&&cp.canSkip)return this.cmd(action,{...controlRef,runId:r.runId,round:cp.round,matchId:cp.selectedMatchId});
      if(action==='cupAdvance'&&cp.canAdvance)return this.cmd('advance',{confirm:true,...controlRef});
      if(action==='cupAuto')return this.cmd('watchMode',{enabled:cp.watchMode!=='auto',...controlRef});
      if(action==='cupBracket')return this.cmd('watch',{matchId:null,...controlRef});
      if(action==='cupWatch'||action==='cupRestart'){
        const restart=action==='cupRestart';
        if(restart!==(cp.selectedMatchId===value))return;
        return this.cmd('watch',{matchId:value,restart,...controlRef});
      }
      return;
    }
    if(this.ranking && await this.ranking.action(action,value,control.dataset.quote?JSON.parse(control.dataset.quote):null))return;
    if(action==='rankWatch'&&this.cast){this.cast.stopAutoBroadcast?.({manual:true});return this.cmd('watch',{matchId:value});}
    if(action==='autoWatch'&&this.teacher){const enabled=!!this.cast?.manualLive||!(r.ranking?.autoWatch??m.autoWatch??true);if(enabled)this.cast?.resumeAutoBroadcast?.();else this.cast?.stopAutoBroadcast?.({manual:true});return this.cmd('watchMode',{enabled});}
    if(['replay','highlight'].includes(action)){this.cast?.stopAutoBroadcast?.({manual:true});return receiveReplay(this,action,value);}
    switch (action) {
      case 'chooseLastPick':
        if(!this.teacher&&r.phase==='LAST_PICK'&&!r.paused&&!m.lastPick?.chosenId&&m.lastPick?.choices.includes(value))
          await this.cmd(action,{lastPickId:value,runId:r.runId,phaseRevision:r.phaseRevision});
        break;
      case 'classNews': {
        this.unread=0;collectNews(this,r);
        const items=this.news.map(x=>'<li>'+esc(x.name)+' · Lv.'+(21-x.tier+(x.prestige??0))+' '+
          esc(x.ballName)+' · '+(x.kind==='hidden'?'히든 발견':'완성')+'</li>');
        return this.modal('수업 소식',(items.length?'<ul class="class-news-list">'+items.join('')+'</ul>':'<p>새 소식이 없습니다.</p>')+
          button('hideNews','수업 소식 숨기기'));
      }
      case 'hideNews': this.root.querySelector('dialog[open]')?.close();this.unread=0;this.options.announcements=false;try{localStorage.setItem('ballforge-prefs',JSON.stringify(this.options));}catch{}this.render();break;
      case 'allCandidates': this.allCandidates=!this.allCandidates;this.render();break;
      case 'quizNext': this.answerFeedback=null;this.render();break;
      case 'editTrait': this.editTrait=!this.editTrait;this.render();break;
      case 'chooseTrait': await this.cmd(action,{traitId:value,resultId:m.pendingForge?.resultId},()=>{this.editTrait=false;});break;
      case 'ackForge': await this.cmd(action,{resultId:value});break;
      case "copy":
        try { await navigator.clipboard.writeText(value); this.notify("학생 참가 링크를 복사했습니다."); }
        catch { this.modal("학생 참가 링크",'<input aria-label="학생 참가 링크" readonly value="' + esc(value) + '">'); }
        break;
      case "bankReset":
        if(this.teacher&&r.phase==='LOBBY'&&await this.modal('기본 문제은행으로 교체할까요?','<p>업로드한 문항 대신 영단어 50문항을 사용합니다.</p>','기본 문제로 교체'))
          await this.cmd('bank',{reset:true},()=>this.notify('기본 영단어 50문항을 불러왔어요.'));
        break;
      case "bankPreview": case "bankPage": await this.previewBank(Number(value) || 0); break;
      case "start":
        if (this.settingsDraft) { this.notify("변경한 수업 설정을 먼저 저장하세요."); break; }
        await this.cmd("start"); break;
      case "pause": case "resumeGame": case "rematch": await this.cmd(action,{phase:r.phase}); break;
      case 'endRanking':
      case 'advance': {
        if(!this.teacher||this.busy||r.paused)break;
        const label=action==='advance'?nextAction(r):r.settings.lastPick?'리그 마감 · 최강의 한 수':isTeamRoom(r)?'리그 마감 · 팀 편성':r.settings.finalTournament?'리그 마감 · 토너먼트 시작':'수업 종료';
        if(!label)break;
        const copy='<p>남은 시간 '+formatClock(this.remaining())+' · 영향받는 학생 '+affectedCount(r)+'명</p>'+
          (r.phase==='LAST_PICK'?'<p>미선택자는 첫 카드로 확정됩니다.</p>':
           action==='endRanking'&&r.settings.lastPick?'<p>진행 중인 경기와 선택을 마친 뒤 결선 증강을 선택합니다.</p>':
           action==='endRanking'?'<p>진행 중인 경기와 선택을 마친 뒤 '+(isTeamRoom(r)?'리그 순위와 출전 공을 확정하고 흑백 팀을 편성합니다.':r.settings.finalTournament?'리그 순위로 최종 토너먼트를 시작합니다.':'시상으로 넘어갑니다.')+'</p>':'');
        if(!await this.modal(label+'?',copy,label))break;
        // The class may already have advanced while the teacher checked the timer.
        if(this.room.phaseRevision!==r.phaseRevision||this.room.runId!==r.runId||this.room.phase!==r.phase||
            this.room.choiceOnly!==r.choiceOnly||this.room.paused)break;
        await this.cmd(action==='advance'?action:'endSession',{phase:r.phase,phaseRevision:r.phaseRevision,confirm:true});
        break;
      }
      case "close":
        if (await this.modal("수업 방을 닫을까요?",'<p>모든 참가자의 연결이 종료되고 이 방의 기록이 사라집니다.</p>',"방 닫기")) await this.cmd(action);
        break;
      case "remove":
        if (await this.modal("참가자 제외",'<p>' + esc(who(r,value)) + '님을 대기실에서 제외할까요?</p>',"제외")) await this.cmd(action,{playerId:value});
        break;
      case "answer": {
        const question = m.question, index = m.answered + 1;
        if (!question || this.answerFeedback) break;
        await this.cmd("answer",{questionId:question.id,attemptId:question.attemptId,answerId:value},data => {
          if (this.room.phase !== "QUIZ") return;
          this.answerFeedback = {...data,question,choice:value,index};
        });
        break;
      }
      case 'protectedEnhance':
      case "enhance":
        if (this.forgeFx) break;
        await this.cmd('enhance',{protect:action==='protectedEnhance',quote:control.dataset.quote?JSON.parse(control.dataset.quote):null},data => {
          if (this.room.phase !== "FORGE") return;
          const big = data.success && [10,15,17,19].includes(data.level);
          const extra = data.prestige===3?' · 최종 체급 선택':data.prestige?' · 체력·공격력 상승':{2:" · 볼 선택 개방",10:" · 성장 경로 개방",15:" · 고급 성장",17:" · 영역 각성 해금",19:" · 최종 완성"}[data.level];
          this.forgeFx = {style:big ? "sf-big-success" : data.success ? "sf-success" : "sf-fail",
            label:data.success ? 'Lv.' + displayLevelText(data) + ' 강화 성공' + (extra || '') : data.protected ? "보호 강화 · 레벨 유지" : '강화 실패 · 현재 Lv.' + displayLevelText(data)};
          clearTimeout(this.fxTimer);
          this.fxTimer = setTimeout(() => { this.forgeFx = null; this.render(); },big ? 1100 : 700);
        });
        break;
      case "choosePath":
        if (PATHS[value]) await this.cmd(action,{pathId:value,resultId:m.pendingForge?.resultId},() => this.notify(PATHS[value].name + ' 경로 선택 · 이번 레벨의 공을 골라주세요.'));
        break;
      case "chooseBall": {
        const chosen = getBall(value);
        if (chosen) await this.cmd(action,{ballId:value,resultId:m.pendingForge?.resultId},() => this.notify('Lv.' + (21-chosen.tier) + ' ' + chosen.name + ' 선택 완료'));
        break;
      }
      case "element": this.chosenElement = value; this.render(); break;
      case "hidden":
        if (await this.modal(value === "yes" ? "히든 공을 해금할까요?" : "현재 공을 유지할까요?",'<p>' + (value === 'yes' ? '현재 경로를 유지하며 히든 기믹으로 각성합니다. 다음 레벨에서 해금한 히든 공도 선택할 수 있습니다.' : '이번 히든 제안을 넘기고 현재 공으로 강화를 계속합니다.') + '</p>',"선택 확정")) {
          await this.cmd(action,{accept:value === "yes",resultId:m.pendingForge?.resultId},() => {
            if (value === "yes" && this.room.phase === "FORGE") {
              this.forgeFx = {style:"sf-big-success sf-awaken-hidden",label:"히든 각성 · " + (CLASSES[m.hiddenOffer]?.name || '히든 공')};
              clearTimeout(this.fxTimer);
              this.fxTimer = setTimeout(() => { this.forgeFx = null; this.render(); },1200);
            } else this.notify("일반 클래스를 유지합니다.");
          });
        }
        break;
      case "lock":
        if (await this.modal('Lv.' + displayLevelText(m) + ' 출전 확정','<p>현재 레벨의 공으로 출전합니다. 확정하면 이번 판의 강화를 마칩니다.</p>' +
          (m.pendingChoice ? '<p>아직 고르지 않은 공은 첫 번째 후보로 확정됩니다.</p>' : '') + (m.level >= 10 && !m.path ? '<p>성장 경로는 화염으로 자동 선택됩니다.</p>' : '') + (m.hiddenOffer && m.hiddenDecision == null ? '<p>미응답 히든 제안은 거절됩니다.</p>' : ''),"출전 확정")) await this.cmd(action);
        break;
      case "watch":
        await this.cmd(action,{matchId:value || null},() => this.broadcast?.focus(value));
        break;
      case "fullscreen":
        await this.root.querySelector("[data-stages]")?.requestFullscreen();
        break;
      case "fullscreenExit":
        if (document.fullscreenElement) await document.exitFullscreen();
        break;
      case "cheer": await this.cmd(action,{emoji:value},() => {
        this.cheerUntil = Date.now() + 2400;
        clearTimeout(this.cheerTimer);
        this.cheerTimer = setTimeout(() => this.broadcast?.update(this.lastFrame),2400);
      }); break;
      case "audio":
        if (!this.options.sound) await unlockAudio();
        this.options.sound = !this.options.sound;
        this.saveOptions(); break;
      case "shake": this.options.shake = !this.options.shake; this.saveOptions(); break;
      case "effects": this.options.reduced = !this.options.reduced; this.saveOptions(); break;
    }
  }

  saveOptions() {
    try { localStorage.setItem("ballforge-prefs",JSON.stringify(this.options)); }
    catch { /* The current view retains this choice until the tab closes. */ }
    this.render();
  }

  async onChange(event) {
    if(this.locked||this.busy)return;
    if(event.target.matches('[data-forge-protect]')&&!this.ranking){this.protect=event.target.checked;this.render();return;}
    if(this.teacher&&this.room.phase==='LOBBY'&&event.target.matches('[data-form=settings] select:is([name=mode],[name=finalMode],[name=partyMode])')){
      this.input(event);
      if(this.settingsDraft?.partyMode==='duo')this.settingsDraft.mode='ranking';
      this.render();return;
    }
    if (event.target.dataset.file !== "bank") return;
    const file = event.target.files?.[0];
    if(!file||!this.teacher||this.room.phase!=='LOBBY')return;
    const start=this.room;
    event.target.value='';
    let fields;
    try{fields=await bankFields(file);}
    catch(err){
      if(!this.locked&&samePhase(start,this.room)){
        this.bankError=err.message+' 기존 문제은행은 유지됩니다.';
        this.notify(this.bankError);
      }
      return;
    }
    if(!samePhase(start,this.room))return;
    await this.cmd("bank",fields,()=>this.notify("문제은행을 교체했어요."));
  }

  async onSubmit(event) {
    if (event.target.dataset.form !== "settings") return;
    event.preventDefault();
    if(this.locked||!this.teacher||this.room.phase!=='LOBBY')return;
    const cfg = settingsFields(event.target);
    if(cfg.mode==='tournament'){delete cfg.sessionMinutes;delete cfg.finalMode;}
    for (const k of ["quizSeconds","forgeSeconds","questionCount","sessionMinutes","formationSeconds"]) if(k in cfg)cfg[k] = Number(cfg[k]);
    await this.cmd("settings",cfg,() => { this.settingsDraft = null; this.notify("수업 설정을 저장했습니다."); });
  }

  terminal(message) {
    this.resultsClock?.cancel();
    this.ended = message;
    this.ack?.cancel();
    this.pendingCommand=null;
    this.feedback="";
    this.networkMessage = "";
    if(this.attached)closeLab(this.root.querySelector('dialog'));
    this.render();
  }

  dispose(forget = false) {
    this.closeReview?.();this.closeReview=null;
    this.resultsClock?.cancel();
    this.reelStop?.();
    this.destroyed = true;
    this.cast?.destroy();
    this.connection.cancelReplay?.();
    this.connection.end(forget);
    clearInterval(this.timer);
    for (const timer of [this.fxTimer,this.toastTimer,this.answerTimer,this.cheerTimer]) clearTimeout(timer);
    this.broadcast?.destroy();
    this.ranking?.destroy();
    this.ack?.destroy();
    clearTimeout(this.receiptTimer);
    if (!this.attached) return;
    closeLab(this.root.querySelector("dialog"));
    this.root.removeEventListener("error",this.qrFailed,true);
    this.presses?.destroy();
    this.root.removeEventListener("click",this.click);
    this.removeDrag?.();
    this.root.removeEventListener("input",this.input);
    this.root.removeEventListener("change",this.change);
    this.root.removeEventListener("submit",this.submit);
    window.removeEventListener("forge-settings",this.settingsChanged);
    this.root.replaceChildren();
    this.root.classList.remove("sf-session");
  }
}

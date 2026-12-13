import {guideMarkup,bindGuide} from './signature-guide.js';
import {refreshOfferClock} from './signature-forge.js';
import {publicLevel} from './packages/content/economy.js';
import { GameConnection, getSavedSession } from "./session-network.js";
import { lobby, quiz, forge, locked, results, waiting, phases, modes, esc, button, who } from "./session-screens.js";
import { Broadcast } from "./session-battle.js";
import { drawEmblem, unlockAudio } from "./arena.js";
import { CLASSES } from "./packages/content/classes.js";
import { PATHS, getBall } from "./packages/content/balls.js";
import { tierOf } from "./packages/content/economy.js";
import {RankingView} from './ranking-view.js';
import {closeLab} from './replay-lab.js';
import {ForegroundReceipt,forgeChoiceAllowed,forgeDisplayMs,classroomClock} from './classroom-flow.js';
import {fillIcons} from './icons.js';
import {EndPresentation} from './end-presentation.js';

export { getSavedSession };

const screens = { LOBBY:lobby, QUIZ:quiz, FORGE:forge, LOCKED:locked, RESULTS:results };
const nextPhase = { QUIZ:"강화 시작", FORGE:"출전 확정", LOCKED:"경기 시작" };
const symbols = {ACTIVE:'✦',DRAINING:'◷',LOBBY:"⌂", QUIZ:"?", FORGE:"✧", LOCKED:"◆", BATTLE:"✹", RESULTS:"★" };

function formatClock(ms) {
  const seconds = Math.max(0,Math.ceil(ms / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,"0");
}

function readOptions() {
  const motion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const defaults = {sound:false,music:false,haptics:false,volume:.6,sfxVolume:.7,musicVolume:.2,skin:'painted-core',low:false, shake:!motion, reduced:motion};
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

class SessionUI {
  constructor(args) {
    this.tournamentEnding = new EndPresentation(() => this.render());
    this.args = args;
    this.root = args.mount;
    this.options = readOptions();
    this.settingsChanged = () => { this.options = readOptions(); this.render(); };
    this.chosenElement = "fire";
    this.busy = false;
    this.networkMessage = "";
    this.feedback = "";
    this.connection = new GameConnection(args.wsUrl, {
      message: m => this.receive(m),
      status: m => { this.networkMessage = m; this.render(); },
      terminal: m => this.terminal(m)
    });
    this.click = e => { this.onClick(e).catch(err => this.notify(err.message)); };
    this.change = e => { this.onChange(e).catch(err => this.notify(err.message)); };
    this.input = e => {
      const form = e.target.closest('[data-form="settings"]');
      if (form) this.settingsDraft = Object.fromEntries(new FormData(form));
    };
    this.submit = e => { this.onSubmit(e).catch(err => this.notify(err.message)); };
  }

  attach() {
    this.attached = true;
    this.root.classList.add("sf-session");
    this.root.innerHTML = '<div class="sf-shell"><header class="sf-top"><button type="button" class="sf-brand" data-action="exit" aria-label="게임 입장 화면"><img src="./assets/forge.svg" alt=""><i>DS</i> BALL FORGE</button><div class="sf-top-tools"><button type="button" data-action="fieldGuide">도감</button><button type="button" data-action="prefs">환경 설정</button><button type="button" data-action="exit">입장 화면</button></div></header>' +
      '<div data-banner role="status"></div><div class="sf-status" data-head></div><div class="sf-sr-only" data-phase-announcement role="status" aria-live="polite" aria-atomic="true"></div><div class="sf-class-news" data-news aria-live="polite"></div><div class="sf-wrap"><div data-body></div><nav class="sf-operations" aria-label="교사 운영" data-ops></nav></div><div data-feedback role="status" aria-live="polite"></div></div><dialog class="sf-dialog"></dialog>';
    this.root.addEventListener("click",this.click);
    this.root.addEventListener("input",this.input);
    this.root.addEventListener("change",this.change);
    this.root.addEventListener("submit",this.submit);
    window.addEventListener("forge-settings",this.settingsChanged);
    this.ack=new ForegroundReceipt(()=>{const r=this.me?.pendingForge;return {eligible:!this.teacher&&!this.ranking&&!this.busy&&!this.networkMessage&&this.connection.ready&&r&&!r.acknowledged&&forgeChoiceAllowed(this.room,this.me,Date.now()+(this.serverOffset||0)),node:this.root.querySelector('[data-result-id]'),key:[this.room?.runId,this.me?.slotId??0,r?.resultId].join(':'),resultId:r?.resultId,delay:forgeDisplayMs(r,this.options.reduced)};},c=>this.cmd('ackForge',{resultId:c.resultId}));
    this.timer = setInterval(() => this.updateClock(),250);
    this.render();
  }

  receive(message) {
    if (message.type === "battle") {
      if(message.runId && this.room?.runId !== message.runId) return;
      this.lastFrame = message.battle;
      if (this.room?.phase === "BATTLE") this.broadcast?.update(this.lastFrame);
      this.ranking?.updateFrame(this.lastFrame);
      return;
    }
    if (message.type !== "state") return;
    const old = this.room;
    this.room = message.room;
    // The transport orders both packet types by stateSeq. A full state can
    // carry the only terminal arena, including when the last duel drains.
    this.lastFrame = this.room.battle ?? null;
    const priorMatch=this.me?.currentMatch;
    this.me = message.me;
    if(old?.runId!==this.room.runId)window.forgeSeenProfiles=new Set();
    window.forgeSeenProfiles??=new Set();
    for(const b of this.me.inventory?.slots||[this.me])if(b?.classId)window.forgeSeenProfiles.add(b.classId);
    if(this.me.currentMatch&&this.me.currentMatch!==priorMatch&&this.attached){
      // A restored match opens directly on the live tab. Don't cover it with
      // the reminder intended for players who stayed in quiz or forge.
      if(this.ranking && this.ranking.tab!=='live')this.notify('경기가 시작됐어요. 랭킹에서 볼 수 있어요.');
    }
    const receipt=this.me.pendingForge;
    if(receipt&&!receipt.acknowledged&&receipt.resultId!==this.shownReceipt){this.shownReceipt=receipt.resultId;this.receiptReady=false;clearTimeout(this.receiptTimer);this.receiptTimer=setTimeout(()=>{this.receiptReady=true;this.render();},forgeDisplayMs(receipt,this.options?.reduced));}
    this.teacher = this.me.role === "teacher";
    this.serverOffset = this.room.serverTime - Date.now();
    if(old?.runId!==this.room.runId || this.room.phase!=='RESULTS')this.tournamentEnding.cancel();
    if(old?.runId===this.room.runId && old?.phase==='BATTLE' && this.room.phase==='RESULTS' &&
       this.broadcast && !this.broadcast.finalFrame){
      const id=this.broadcast.watchedId;
      // A teacher who kept an earlier round on screen must not replay that
      // stale victory when the championship in another arena ends.
      const final=this.room.battle?.matches?.some(m=>m.id===id)
        ? this.room.battle.arenas?.find(a=>a.id===id) : null;
      if(this.tournamentEnding.start(final,id)){
        this.broadcast.update(this.room.battle);
        nodeWith(this.root,'[data-ops]','');
      }
    }
    if (this.room.phase === "LOBBY") {
      // A repeated join broadcast must not replace a form while a teacher is typing.
      const formState = JSON.stringify([this.room.runId,this.room.settings,this.room.players,this.room.bank,this.me]);
      if (this.formState === formState) return;
      this.formState = formState;
    } else this.formState = null;
    if (old && (old.runId !== this.room.runId || old.phase !== this.room.phase)) {
      this.answerFeedback = null;this.ack?.cancel();this.allCandidates=false;
      this.forgeFx = null;
      clearTimeout(this.fxTimer);
      clearTimeout(this.answerTimer);
      this.settingsDraft = null;
      this.root.querySelector("dialog[open]")?.close();
      if (old.runId !== this.room.runId) {
        this.ranking?.destroy();this.ranking=null;
        this.chosenElement = "fire";
        this.firstMatchNotice=false;
        this.cheerUntil = 0;
      }
      this.feedback = "";
      if (this.attached && !this.tournamentEnding.frame && !this.room.battle?.finalArena && !this.ranking?.ending.frame) window.scrollTo({top:0,behavior:"instant"});
    }
    this.render();
  }

  render() {
    if (!this.attached || this.destroyed) return;
    const { room, me } = this;
    const banner = this.networkMessage || (room?.paused ? "잠시 멈췄어요 · 현재 화면은 그대로예요" : "");
    this.root.querySelector('[data-banner]').setAttribute('aria-live',this.networkMessage?'polite':'off');
    nodeWith(this.root,"[data-banner]",banner ? '<div class="sf-banner">' + esc(banner) + '</div>' : '');
    nodeWith(this.root,"[data-feedback]",this.feedback ? '<div class="sf-toast">' + esc(this.feedback) + '</div>' : '');
    if (this.ended) {
      this.tournamentEnding.cancel();
      this.ranking?.destroy();this.ranking=null;
      this.broadcast?.destroy();
      this.broadcast = null;
      nodeWith(this.root,"[data-head]","");
      nodeWith(this.root,"[data-news]","");
      nodeWith(this.root,"[data-body]",'<section class="sf-panel sf-wait"><h2>접속 종료</h2><p>' + esc(this.ended) + '</p>' + (this.ended.includes('새로고침')?button('refresh','새로고침','sf-primary'):button("exit","입장 화면으로","sf-primary")) + '</section>');
      nodeWith(this.root,"[data-ops]","");
      return;
    }
    if(this.tournamentEnding.frame)return;
    if (!room) {
      nodeWith(this.root,"[data-body]",'<div class="sf-panel sf-wait">방 정보를 불러오고 있습니다.</div>');
      return;
    }
    const hasClock = !['LOBBY','RESULTS'].includes(room.phase);
    const phaseKey=[room.runId,room.phase,room.paused,me.waiting].join(':');
    if(this.phaseAnnouncementKey!==phaseKey){
      this.phaseAnnouncementKey=phaseKey;
      nodeWith(this.root,'[data-phase-announcement]',esc(modes[room.settings.mode]+' · '+(room.paused?'잠시 멈췄어요':me.waiting?'다음 판 대기':phases[room.phase])));
    }
    const role = this.teacher ? "교사" : me.waiting ? "관전자" : esc(me.name || this.identity?.name || "학생");
    nodeWith(this.root,"[data-head]",'<div class="sf-status-inner"><div class="sf-context"><b>방 ' + esc(room.code) + '</b><span>' + role + '</span><span>' + esc(modes[room.settings.mode]) + '</span></div><div class="sf-phase"><span>' + symbols[room.phase] + '</span> ' +
      esc(room.paused?'잠시 멈췄어요':phases[room.phase]) + (hasClock ? ' <time data-clock></time>' : '') + '</div></div>');
    this.updateClock();
    const news=this.options.announcements===false?[]:room.announcements||[];
    nodeWith(this.root,'[data-news]',news.length?news.map(x=>'<span>'+esc(x.name)+' · '+esc(x.ballName)+' · Lv.' + (21-x.tier)+' '+(x.kind==='hidden'?'히든 발견':'완성')+'</span>').join('')+button('hideNews','수업 소식 숨기기'):'');
    const body = this.root.querySelector("[data-body]");
    if((['QUIZ','FORGE'].includes(room.phase) || room.settings.mode==='ranking' && ['ACTIVE','DRAINING','RESULTS'].includes(room.phase)) && !me.waiting){
      this.broadcast?.destroy();this.broadcast=null;
      if(!this.ranking){body._html=null;this.ranking=new RankingView(body,this);}
      this.ranking.update();
    } else if (room.phase === "BATTLE") {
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
      const screen = me.waiting && !["RESULTS","LOBBY"].includes(room.phase) ? waiting : screens[room.phase];
      if (screen) {
        const focused = body.contains(document.activeElement) ? document.activeElement : null;
        const field = focused?.name;
        const prevDetail = body.querySelector(".sf-learning")?.open;
        const setupOpen = body.querySelector(".sf-lobby-setup")?.open;
        if (nodeWith(this.root,"[data-body]", screen(this))) {
          if (field && ["questionCount","quizSeconds","forgeSeconds","mode"].includes(field)) body.querySelector('[name="' + field + '"]')?.focus({preventScroll:true});
          if(setupOpen)body.querySelector('.sf-lobby-setup')?.setAttribute('open','');
          if (prevDetail && body.querySelector(".sf-learning")) body.querySelector(".sf-learning").open = true;
          const canvas = body.querySelector("canvas[data-emblem]");
          if (canvas) drawEmblem(canvas,{ballId:me.ballId,classId:me.classId || "basic", element:me.element || "neutral", level:me.level || 0});
        }
      }
    }
    const actions = [];
    if (this.teacher) {
      const off = this.busy || !!this.networkMessage;
      if (room.phase === "LOBBY") actions.push(button("start",'시작하기',"sf-primary",off || !room.players.length || room.bank?.count<1));
      if (room.phase === "RESULTS") actions.push(button("rematch","같은 방에서 새 판","sf-primary",off));
      if (!["LOBBY","RESULTS"].includes(room.phase)) {
        actions.push(button(room.paused ? "resumeGame" : "pause",room.paused ? "계속하기" : "일시정지","",off));
        if (nextPhase[room.phase]) actions.push(button("advance",nextPhase[room.phase],"sf-primary",off||room.paused));
      }
      actions.push('<details class="sf-close-room"><summary>방 관리</summary>'+button("close","방 닫기","sf-danger",off)+'</details>');
    }
    nodeWith(this.root,"[data-ops]",actions.join(''));
    this.ack?.refresh();fillIcons(this.root);
  }

  updateClock() {
    const clock = this.attached && this.root.querySelector("[data-clock]");
    if (!clock || !this.room) return;
    const remaining=classroomClock(this.room,this.lastFrame||this.room.battle,Date.now()+(this.serverOffset||0));
    const time = remaining==null?'':formatClock(remaining);
    if (clock.textContent !== time) clock.textContent = time;
    refreshOfferClock(this.root,(this.room.ranking?.clockMs??0)+(this.room.paused?0:Math.max(0,Date.now()+this.serverOffset-this.room.serverTime)));
    const prep=this.root.querySelector('[data-prep-clock]');if(prep)prep.textContent=time;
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
    if (this.busy || this.ended) return;
    this.busy = true;
    this.render();
    const runId = this.room.runId;
    try {
      const data = await this.connection.request(type,fields);
      if (!this.destroyed && this.room.runId === runId) done?.(data);
    } catch (err) { this.notify(err.message); }
    finally { this.busy = false; this.render(); }
  }

  modal(heading, html, yesLabel) {
    const d = this.root.querySelector("dialog");
    const opener=document.activeElement,action=opener?.dataset?.action,value=opener?.dataset?.value;
    closeLab(d);
    d.innerHTML = '<div class="sf-modal"><h2>' + esc(heading) + '</h2><div class="sf-modal-body">' + html +
      '</div><form method="dialog" class="sf-actions"><button class="sf-button" value="cancel">' + (yesLabel ? "취소" : "닫기") + '</button>' +
      (yesLabel ? '<button class="sf-button sf-primary" value="ok">' + esc(yesLabel) + '</button>' : '') + '</form></div>';
    d.returnValue = "";
    d.showModal();
    return new Promise(resolve => d.addEventListener("close",() => {const target=opener?.isConnected?opener:[...this.root.querySelectorAll('[data-action]')].find(n=>n.dataset.action===action&&n.dataset.value===value);target?.focus({preventScroll:true});resolve(d.returnValue === "ok");},{once:true}));
  }

  async previewBank(offset = 0) {
    const b = await this.connection.request("bankPreview",{offset});
    if (this.destroyed || this.room.phase !== "LOBBY") return;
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
    if (action === "prefs") { window.openForgeSettings?.(); return; }
    const m = this.me, r = this.room;
    if (!r || this.ended) return;
    if(action==='fieldGuide'){
      const known=this.teacher?[]:m.achievements?.discovered??m.discoveredHidden??[];
      const closed=this.modal('볼 도감',guideMarkup(known));
      bindGuide(this.root.querySelector('dialog'),known);
      return closed;
    }
    if(this.ranking && await this.ranking.action(action,value,control.dataset.quote?JSON.parse(control.dataset.quote):null))return;
    switch (action) {
      case 'hideNews': this.options.announcements=false;try{localStorage.setItem('ballforge-prefs',JSON.stringify(this.options));}catch{}this.render();break;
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
      case "advance":
        if(await this.modal("다음 단계로 이동할까요?",'<p>현재 단계의 남은 시간을 종료합니다. 아직 끝내지 못한 응답과 선택을 확인해 주세요.</p>',"단계 종료")) await this.cmd(action,{phase:r.phase,confirm:true});
        break;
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
          const extra = {2:" · 볼 선택 개방",10:" · 성장 경로 개방",15:" · 고급 성장",17:" · 영역 각성 해금",19:" · 최종 완성"}[data.level];
          this.forgeFx = {style:big ? "sf-big-success" : data.success ? "sf-success" : "sf-fail",
            label:data.success ? 'Lv.' + publicLevel(data.level) + ' 강화 성공' + (extra || '') : data.protected ? "보호 강화 · 레벨 유지" : '강화 실패 · 현재 Lv.' + publicLevel(data.level)};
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
        if (await this.modal('Lv.' + publicLevel(m.level) + ' 출전 확정','<p>현재 레벨의 공으로 출전합니다. 확정하면 이번 판의 강화를 마칩니다.</p>' +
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
        this.cheerUntil = Date.now() + 2500;
        clearTimeout(this.cheerTimer);
        this.cheerTimer = setTimeout(() => this.broadcast?.update(this.lastFrame),2550);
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
    if(event.target.matches('[data-forge-protect]')&&!this.ranking){this.protect=event.target.checked;this.render();return;}
    if (event.target.dataset.file !== "bank") return;
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 100000) { this.notify("문제은행 파일은 100 KB 이하로 선택하세요."); return; }
    let text;
    try { text = new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer()); }
    catch { this.notify("파일을 UTF-8 TXT 형식으로 저장해 주세요."); return; }
    await this.cmd("bank",{filename:file.name,text},() => this.notify("문제은행 검사 결과를 확인하세요."));
  }

  async onSubmit(event) {
    if (event.target.dataset.form !== "settings") return;
    event.preventDefault();
    const cfg = Object.fromEntries(new FormData(event.target));
    for (const k of ["quizSeconds","forgeSeconds","questionCount","sessionMinutes"]) if(k in cfg)cfg[k] = Number(cfg[k]);
    await this.cmd("settings",cfg,() => { this.settingsDraft = null; this.notify("수업 설정을 저장했습니다."); });
  }

  terminal(message) {
    this.ended = message;
    this.networkMessage = "";
    this.root.querySelector('dialog[open]')?.close();
    this.render();
  }

  dispose(forget = false) {
    this.destroyed = true;
    this.tournamentEnding.cancel();
    this.connection.end(forget);
    clearInterval(this.timer);
    for (const timer of [this.fxTimer,this.toastTimer,this.answerTimer,this.cheerTimer]) clearTimeout(timer);
    this.broadcast?.destroy();
    this.ranking?.destroy();
    this.ack?.destroy();
    clearTimeout(this.receiptTimer);
    if (!this.attached) return;
    this.root.querySelector("dialog[open]")?.close();
    this.root.removeEventListener("click",this.click);
    this.root.removeEventListener("input",this.input);
    this.root.removeEventListener("change",this.change);
    this.root.removeEventListener("submit",this.submit);
    window.removeEventListener("forge-settings",this.settingsChanged);
    this.root.replaceChildren();
    this.root.classList.remove("sf-session");
  }
}

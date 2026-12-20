import {TeamBoard} from './team-finals.js';
import {CupBoard} from './cup-bracket.js';
import {countdownMarkup} from './classroom-playback.js';
import {displayLevelText} from './packages/content/economy.js';
import { ArenaView } from "./arena.js";
import {featuredMarkup} from './broadcast-ui.js';
import { button, esc, who, roundName } from "./session-screens.js";
import { ballOf, portrait, statLine, pathLabel, eliminationText } from "./ball-ui.js";

const reasonName = {
  ko:"KO", health:"잔여 체력 비율", hp:"잔여 체력 비율", damage:"유효 피해 비율",
  seed:"시드 추첨", bye:"부전승", timeout:"제한시간 판정", survivor:"최후 생존",
  hpRatio:"잔여 체력 비율", damageRatio:"유효 피해 비율", byes:"부전승",
};
// Winnings are always server facts. Future brackets can show the source
// game for each seat without simulating a winner on the viewing device.
function bracketMarkup(rows,round,room,viewerId){
  const rounds=new Map();
  for(const m of rows){
    if(!rounds.has(m.round))rounds.set(m.round,[]);
    rounds.get(m.round).push(m);
  }
  const section=([n,list])=>{
    const previous=rounds.get(n-1);
    const state=n===round?'현재':n===round+1?'다음':n<round?'종료':'예정';
    const cards=list.map(m=>{
      const pair=i=>{
        const source=previous?.[m.pair*2+i];
        const id=m.ids[i]||source?.winnerId;
        if(!id)return '<span class="sf-empty-seat">'+(m.bye?'부전승':source?(source.pair+1)+'경기 승자':'대진 미정')+'</span>';
        return '<span'+(id===viewerId?' class="sf-own"':'')+'>'+esc(who(room,id))+
          (id===m.winnerId?'<b>'+(m.bye?'진출':'승')+'</b>':'')+'</span>';
      };
      const status=m.bye?'부전승':m.winnerId?(reasonName[m.reason]||m.reason||'종료'):m.state==='playing'?'진행 중':'대기';
      return '<li data-status="'+(m.bye?'bye':m.winnerId?'won':m.state==='playing'?'live':'next')+
        '" class="'+(m.ids.includes(viewerId)?'is-mine':'')+'"><div><em>'+(m.pair+1)+'경기</em><b>'+esc(status)+
        '</b></div>'+pair(0)+(m.bye?'':pair(1))+'</li>';
    });
    return '<section><h4>'+roundName(list[0].roundSize)+' <small>'+state+'</small></h4><ul class="sf-matches">'+cards.join('')+'</ul></section>';
  };
  const order=[...rounds].sort(([a],[b])=>(a<round)-(b<round)||a-b);
  return '<div class="sf-rounds">'+order.map(section).join('')+'</div>';
}
const timeLeft = arena => Math.max(0,Math.ceil((arena.limitTicks - arena.tick) / 60));

function insertIfChanged(node, html) {
  if (node._html === html) return;
  node.innerHTML = html;
  node._html = html;
}

export class Broadcast {
  constructor(root, session) {
    this.root = root;
    this.s = session;
    this.views = new Map();
    if(session.room?.teamFinal){this.team=new TeamBoard(this);return;}
    if(session.room?.battle?.cupPresentation){
      this.cup=new CupBoard(this);
      return;
    }
    root.innerHTML =
      '<div class="sf-broadcast"><div class="sf-broad-title"><div><h2 data-round>자동 대전</h2><p data-upnext></p></div><div class="sf-actions" data-options></div></div>' +
      '<div data-featured></div><div class="sf-match-tabs" data-switch></div><div class="sf-stages" data-stages><div class="match-countdown" data-match-countdown hidden></div><button type="button" class="sf-button sf-exit-full" data-action="fullscreenExit">전체 화면 닫기</button></div><div class="sf-panel sf-cheer"><div><h3>경기 응원</h3><span data-cheers aria-live="polite"></span></div><div class="sf-actions" data-react></div></div>' +
      '<details class="sf-panel sf-bracket"><summary>대진표와 경기 결과</summary><div data-bracket></div></details></div>';
    if(session.teacher){
      root.querySelector('.sf-broadcast').classList.add('sf-host-cast');
      root.querySelector('.sf-bracket').open=true;
    }
    for (const name of ["round","upnext","options","switch","stages","cheers","react","bracket"]) {
      this[name] = root.querySelector('[data-' + name + ']');
    }
  }

  update(b) {
    if(this.team){this.latest=b;return this.team.update(b);}
    if (!b) return;
    this.latest = b;
    if(this.cup){
      // A rewind can reuse the same arena ID. Discard its terminal frame,
      // interpolator, audio owner and event cursor together. Only the server
      // decides when the KO hold ends and the viewer joins the next feed.
      const {playbackId}=b.cupPresentation;
      if(this.playbackId!==playbackId){
        this.syncArenas([]);
        this.playbackId=playbackId;
      }
      return this.cup.update(b);
    }
    const countdown=this.stages.querySelector('[data-match-countdown]');
    const countdownHTML=countdownMarkup(b,this.s.room.paused);
    insertIfChanged(countdown,countdownHTML);countdown.hidden=!countdownHTML;
    const s = this.s;
    insertIfChanged(this.root.querySelector('[data-featured]'),s.teacher?featuredMarkup(b.featured,'watch'):'');
    const arenaList = b.arenas || [];
    const matches = b.matches || [];
    const rumble = b.stage === "rumble" || b.mode === "rumble" || arenaList.some(a => a.mode === "rumble");
    if (rumble && !s.teacher) {
      this.renderPersonalRumble(b);
      return;
    }
    this.stages.querySelector('.sf-rumble-personal')?.remove();
    this.root.querySelector('.sf-cheer').hidden = false;
    const names = ids => (ids || []).map(id => who(s.room,id)).join(' vs ');
    this.round.textContent = rumble ? "전원 럼블" : "토너먼트 · " + roundName(b.roundSize || 2);
    const ownMatch = m => m.ids?.includes(s.me.id);
    const current = matches.find(m=>ownMatch(m)&&!m.done);
    const recent = (b.bracket||[]).filter(m=>ownMatch(m)&&m.winnerId).at(-1);
    const channel=arenaList[0];
    const next=(b.bracket||[]).find(m=>m.round===b.round&&m.state==='waiting');
    const pending=(b.bracket||[]).filter(m=>m.round===b.round&&!m.done).length;
    const currentRound=b.roundSize||2;
    const plan=next?'다음 · '+names(next.ids):currentRound>2?'다음 · '+roundName(currentRound/2):'최종 경기';
    const upcoming = (b.bracket || []).find(m => ownMatch(m) && !m.winnerId && !matches.some(a => a.id === m.id));
    const lost = (b.bracket || []).find(m => ownMatch(m) && m.winnerId && m.winnerId !== s.me.id);
    this.upnext.textContent = rumble ? "마지막까지 살아남은 공이 우승합니다." : s.teacher
      ? (channel?.done?'중계 종료 · ':'')+plan+' · 남은 경기 '+pending+'개'
      : s.me.waiting ? "관전 중 · 다음 판부터 참가합니다."
      : current ? "나의 경기 · " + names(current.ids)
      : upcoming ? "내 차례 · " + roundName(upcoming.roundSize) + " 대기 · 다음 상대 " + (upcoming.ids.find(id=>id!==s.me.id)?who(s.room,upcoming.ids.find(id=>id!==s.me.id)):"미정")
      : lost ? roundName(lost.roundSize)+' 종료 · '+who(s.room,lost.winnerId)+'님이 승리했어요.'
      : recent ? (recent.bye?'부전승':'내 경기 승리')+' · '+(recent.roundSize===2?'우승!':roundName(recent.roundSize/2)+' 진출')
      : "다음 경기 준비 중";
    if (b.waitTicks > 0) this.upnext.textContent = "다음 경기까지 " + Math.ceil(b.waitTicks / 60) + "초 · " + this.upnext.textContent;
    insertIfChanged(this.options, (document.fullscreenEnabled ? button("fullscreen","중계 전체 화면") : "") + button("audio",s.options.sound ? "소리 켜짐" : "소리 꺼짐",s.options.sound ? "sf-selected" : "") +
      button("shake",s.options.shake ? "흔들림 켜짐" : "흔들림 꺼짐") + button("effects",s.options.reduced ? "간소 효과" : "기본 효과"));
    if (!s.teacher && this.focusId && !matches.some(m => m.id === this.focusId)) this.focusId = null;
    const active = matches.filter(m => !m.done);
    if (s.teacher) {
      if (channel) this.focusId=channel.id;
      if(b.selectedResult)this.upnext.textContent='경기 종료 · 승리 장면을 보고 다음 경기를 이어 봅니다.';
    }
    insertIfChanged(this.switch, active.length && s.teacher ?
      active.map(m => button("watch", esc(names(m.ids)), this.focusId === m.id ? "sf-selected" : "", false,m.id)).join('') : "");
    const ownArena = !s.teacher && arenaList.find(a => a.balls?.some(p => p.id === s.me.id));
    const focusArena = arenaList.find(a => a.id === this.focusId);
    const selectedArena = ownArena || focusArena || arenaList[0];
    const visible = selectedArena ? [selectedArena] : [];
    // Every viewer follows one full arena. An active player keeps their own match.
    this.options.hidden=!s.teacher&&!visible.length;
    this.syncArenas(visible);
    if(selectedArena?.done && b.done)this.upnext.textContent='대결 종료';
    if (!visible.length) {
      if (!this.stages.querySelector('.sf-between')) {
        this.stages.insertAdjacentHTML('beforeend','<div class="sf-panel sf-between"></div>');
      }
      const hint=s.teacher?b.selectedResult?'다음 경기를 준비하고 있어요':'다음 대진을 기다려요':
        lost?'대진표에서 결승까지 함께 응원해요':s.me.waiting?'관전 중':upcoming?'내 차례를 기다려요':'다음 대진을 기다려요';
      const cast=!s.teacher&&b.broadcast?.players;
      const info=cast?.length===2?'<div class="ct-cast-hp"><h3>선생님 중계</h3>'+cast.map(p=>
        '<section><b>'+esc(who(s.room,p.id,p.name))+'</b><strong>HP '+Math.max(0,Math.ceil(p.hp))+' / '+Math.ceil(p.maxHp)+
        '</strong><progress value="'+Math.max(0,p.hp)+'" max="'+p.maxHp+'" aria-label="'+esc(who(s.room,p.id,p.name))+' 체력"></progress></section>').join('')+'</div>':'';
      insertIfChanged(this.stages.querySelector('.sf-between'),'<p>'+hint+'</p>'+info);
    } else this.stages.querySelector('.sf-between')?.remove();
    const cheerOff = !!b.done || !!s.room.paused || Date.now() < (s.cheerUntil || 0);
    insertIfChanged(this.react, ["🔥","👏","⚡","💫"].map(e => button("cheer",e,"sf-emoji",cheerOff,e)).join(''));
    this.react.querySelectorAll("button").forEach(b => b.setAttribute("aria-label", b.textContent + " 응원"));
    this.refreshCheers();
    const bracket = b.bracket || [];
    const bracketNode = this.bracket.parentElement;
    bracketNode.hidden = !bracket.length;
    const spectator=!s.teacher&&!current&&(s.me.waiting||lost||upcoming||recent);
    if(spectator&&!this.spectator)bracketNode.open=true;
    this.spectator=!!spectator;
    const bracketKey = JSON.stringify([b.round,bracket]);
    if (this.bracketKey !== bracketKey) {
      this.bracketKey = bracketKey;
      insertIfChanged(this.bracket,bracketMarkup(bracket,b.round,s.room,s.me.id));
      if(this.roundAt!=null&&this.roundAt!==b.round)this.bracket.scrollTop=0;
      this.roundAt=b.round;
    }
  }

  refreshCheers(){
    const now=Date.now()+(this.s.serverOffset||0);
    const rows=(this.s.room.cheers||[]).filter(c=>c.at>now-3500).slice(-3);
    // Keep nodes alive across full-state retransmits and timer ticks. Removing
    // expired peers must never restart other participants' animations.
    for(const node of [...this.cheers.children]){
      if(!rows.some(c=>String(c.id)===node.dataset.cheerId))node.remove();
    }
    for(const c of rows){
      if([...this.cheers.children].some(n=>n.dataset.cheerId===String(c.id)))continue;
      const chip=document.createElement('span');
      chip.dataset.cheerId=c.id;
      chip.textContent=c.name+' '+c.emoji;
      this.cheers.append(chip);
    }
  }

  renderPersonalRumble(b) {
    const s = this.s;
    // Student rumble views never instantiate ArenaView or a battlefield canvas.
    this.syncArenas([]);
    this.stages.querySelector('.sf-between')?.remove();
    insertIfChanged(this.options,'');
    insertIfChanged(this.switch,'');
    this.root.querySelector('.sf-cheer').hidden = true;
    this.bracket.parentElement.hidden = true;
    this.round.textContent = '전원 럼블 · 내 공 현황';
    this.upnext.textContent = '전장 중계는 선생님 화면에서 함께 보세요.';
    let card = this.stages.querySelector('.sf-rumble-personal');
    if (!card) {
      card = document.createElement('section');
      card.className = 'sf-panel sf-rumble-personal';
      this.stages.append(card);
    }
    const personal = b.personal;
    if (!personal || s.me.waiting) {
      insertIfChanged(card,'<h3>이번 럼블은 관전 중입니다</h3><p>선생님 화면에서 경기를 함께 보고, 다음 판에 참가하세요.</p>');
      return;
    }
    const p = {...s.me,...personal}, ball = ballOf(p);
    const hp = Math.max(0,Math.ceil(p.hp || 0)), maxHp = Math.ceil(p.maxHp || 1);
    const alive = p.alive !== false;
    const progress = Math.max(0,Math.min(100,hp / maxHp * 100));
    insertIfChanged(card,'' + portrait(ball,'ball-portrait-hero') +
      '<span class="sf-rumble-state ' + (alive ? 'is-alive' : 'is-out') + '">' + (alive ? '● 생존 중' : '경기 종료') + '</span><h3>Lv.' + displayLevelText(p) + ' ' + esc(ball.name) + '</h3><p>' + esc(who(s.room,p.id,p.name)) + (p.path ? ' · ' + esc(pathLabel(p.path)) + ' 경로' : '') + '</p>' +
      '<div class="sf-health-block"><div><b>HP ' + hp + ' / ' + maxHp + '</b><span>' + Math.round(progress) + '%</span></div><progress aria-label="내 공의 남은 체력" max="' + maxHp + '" value="' + hp + '"></progress></div>' +
      (p.rank ? '<div class="sf-rumble-rank"><span>최종 등수</span><strong>' + p.rank + '<small>위</small></strong></div>' : '<p class="sf-note">생존 중에는 등수를 집계하고 있습니다.</p>') +
      '<p class="sf-personal-verdict" role="status">' + esc(eliminationText(p,s.room)) + '</p>' + statLine(ball,p.level) + '<p class="sf-core-skill">' + esc(ball.trigger || '') + '</p>');
  }

  syncArenas(list) {
    const s = this.s;
    this.finalFrame=null;this.finalStart=undefined;
    if(!list.length)this.watchedId=null;
    for (const [id, entry] of this.views) {
      if (!list.some(a => a.id === id)) {
        entry.view.destroy();
        entry.card.remove();
        this.views.delete(id);
      }
    }
    this.stages.classList.toggle("sf-split",list.length > 1);
    for (const a of list) {
      let entry = this.views.get(a.id);
      if (!entry) {
        const card = document.createElement("article");
        card.className = "sf-arena";
        card.innerHTML = '<header><h3></h3><strong></strong></header><canvas role="img" aria-label="자동 공 대전 실시간 중계"></canvas><footer aria-label="경기 점수"></footer>';
        const canvas = card.querySelector("canvas");
        this.stages.append(card);
        entry = {card, view:new ArenaView(canvas,{...s.options,playerId:s.me.id,cupPlayback:!!(this.cup||this.team)}), title:card.querySelector("h3"),
          clock:card.querySelector("header strong"), info:card.querySelector("footer"), seen:0, log:[]};
        this.views.set(a.id,entry);
      }
      entry.view.setOptions({...s.options,playerId:s.me.id});
      // A finished non-final arena may be sent repeatedly during the five
      // second intermission. Never restart its effects on those snapshots.
      if(!entry.final){
        const skip=a.done && (this.watchedId!==a.id || document.hidden);
        entry.view.update(skip?{...a,skipEndAnimation:true}:a);
        if(a.done)entry.final=a;
        else this.watchedId=a.id;
      }
      this.finalFrame=entry.final??null;
      this.finalStart=entry.view.finish?.start;
      if(this.cup||this.team)entry.view.setPlaybackPaused(!!s.room.paused||this.latest.countdownRemainingMs>0);
      const balls = a.balls || [];
      entry.card.dataset.duel=String(balls.length===2);
      entry.card.dataset.duo=String(a.mode==='duo');
      const alive = balls.filter(x => x.alive).length;
      const battleTitle = a.mode==='duo'?'A팀 '+balls.filter(p=>p.teamId==='A'&&p.alive).length+' : '+balls.filter(p=>p.teamId==='B'&&p.alive).length+' B팀':a.mode === "rumble" || balls.length > 2 ? "생존 " + alive + " / " + balls.length + "명" : balls.map(p=>who(s.room,p.id,p.name)).join(' vs ');
      if (entry.title.textContent !== battleTitle) entry.title.textContent = battleTitle;
      entry.clock.textContent = a.done?'종료':(s.room.paused ? "일시정지 · " : "") + timeLeft(a) + "초";
      for (const e of a.events || []) {
        if (e.seq <= entry.seen) continue;
        entry.seen = e.seq;
        if (e.type === "ko") entry.log = [...entry.log,who(s.room,e.targetId) + ' 탈락' + (e.sourceId || e.ownerId ? ' · ' + who(s.room,e.sourceId || e.ownerId) + ' 처치' : '')].slice(-3);
      }
      const personal = balls.find(p => p.id === s.me.id);
      const selected = a.mode==='duo'?[]:balls.length <= 2 ? balls : personal ? [personal] : [];
      const hud = selected.map(p => '<span class="sf-battle-health"><b>' + esc(who(s.room,p.id,p.name)) + '</b> Lv.' + displayLevelText(p) + ' ' + esc(p.ballName||ballOf(p).name) + ' · <strong>HP ' + Math.max(0,Math.ceil(p.hp)) + '/' + Math.ceil(p.maxHp) + '</strong></span>').join("");
      insertIfChanged(entry.info,(hud ? '<span>' + hud + '</span>' : '') + '<span>' + esc(entry.log.join(' · ')) + '</span>');
    }
  }

  focus(id) {
    this.focusId = id || null;
    this.update(this.latest);
  }
  destroy() {
    for (const e of this.views.values()) e.view.destroy();
    this.views.clear();
  }
}

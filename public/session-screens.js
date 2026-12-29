import {specialSettings,specialNotice} from './special325.js';
import {showSettings,showNotice} from './showreel324.js';
import {EMOJI} from './packages/protocol/index.js';
import {partySettings,isDuo} from './duo316.js';
import {attendance,studentLink,who} from './classroom-live.js';
import {finalLabels,finalModeFor,isTeamRoom} from './team-settings.js';
export {who};
import {displayLevelText} from './packages/content/economy.js';
import {SIGNATURE_RULESET} from './packages/content/signature-v3.js';
import {renderForge} from './forge-view.js';
import {quizTicketRules} from './packages/content/signature-economy.js';
import { ballOf, portrait, weightLine } from "./ball-ui.js";

export const phases = { LAST_PICK:"최강의 한 수", ACTIVE:"랭킹", DRAINING:"대결 마무리 중", LOBBY:"시작 대기", QUIZ:"문제 시간", FORGE:"강화 시간", LOCKED:"출전 준비", BATTLE:"자동 대결", RESULTS:"수업 결과" };
export const modes = { ranking:"랭킹 도전 · 1:1", tournament:"토너먼트 · 1:1" };
export const esc = value => String(value ?? "").replace(/[&<>"']/g, x => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[x]);
const disabled = value => value ? " disabled" : "";
export const button = (action, label, style = "", off = false, value = "") =>
  '<button type="button" class="sf-button ' + style + '" data-action="' + action + '" data-value="' + esc(value) + '"' + disabled(off) + '>' + label + '</button>';
// The four protocol values stay unchanged across live and practice games.
const cheerLabels = ['가자', '박수', '힘내', '최고'];
export const cheerLabel = value => cheerLabels[EMOJI.indexOf(value)] ?? '응원';
export const cheerControls = off => EMOJI.map(value => button('cheer', cheerLabel(value), 'sf-emoji', off, value)).join('');
const small = (title, value) => '<div class="sf-stat bf-touch-target"><span>' + title + '</span><strong>' + esc(value) + '</strong></div>';
const numbered = n => String(n).padStart(2, "0");
export const title = (over, heading, description = "") =>
  '<div class="sf-heading"><h2>' + esc(heading) + '</h2>' +
  (description ? '<p>' + esc(description) + '</p>' : '') + '</div>';

export function roster(s, allowRemove = false) {
  const {room,me}=s;
  const {online,offline,active,waiting}=attendance(room);
  const list=players=>'<ul class="sf-roster">'+players.map(p=>{
    const name=who(room,p.id,p.name);
    const info=!p.connected?'재접속 대기':p.waiting?'다음 판 대기':p.locked?ballOf(p).name+' · Lv.'+displayLevelText(p):'참가 완료';
    const remove='<button type="button" class="sf-button sf-link" data-action="remove" data-value="'+esc(p.id)+
      '" aria-label="'+esc(name)+' 제외"'+disabled(s.busy)+'>제외</button>';
    return '<li'+(!p.connected?' class="sf-offline"':'')+'>'+portrait(ballOf(p),'ball-portrait-small')+
      '<div><strong>'+esc(name)+(p.id===me.id?' <em>나</em>':'')+'</strong><small>'+esc(info)+'</small></div>'+
      (allowRemove?remove:'')+'</li>';
  }).join('')+'</ul>';
  const summary='등록 '+active.length+'명 · 접속 '+online.length+'명 · 재접속 대기 '+offline.length+'명';
  const note=allowRemove&&isTeamRoom(room)&&active.length<2?
    '<p class="sf-attendance-note">흑백 팀 결정전은 학생 2명부터 시작할 수 있어요.</p>':
    allowRemove&&active.length&&!online.length?'<p class="sf-attendance-note">학생이 한 명 이상 접속하면 시작할 수 있어요.</p>':'';
  return '<section class="sf-panel sf-people"><header class="sf-section-heading"><h3>참가자</h3><span>'+summary+'</span></header>'+
    note+(active.length?list([...offline,...online]):'<div class="sf-empty">첫 번째 학생을 기다리고 있습니다.</div>')+
    (waiting.length?'<h4>다음 판 대기 '+waiting.length+'명</h4>'+list(waiting):'')+'</section>';
}

function schedule(cfg){
  const final=finalLabels[finalModeFor(cfg)];
  return '<div class="sf-schedule"><span>문제 <b>60초</b></span><span>강화 <b>60초</b></span><span>'+
    (cfg.mode==='ranking'?'리그 <b>'+Number(cfg.sessionMinutes)+'분</b> → '+final:'대진표 · 결승')+'</span></div>';
}
const teamNote='<p class="sf-team-note" role="status"><span><strong>1개의 볼만 육성</strong>리그 순위로 흑팀과 백팀을 편성해요.</span></p>';

function settings(s) {
  const { room } = s;
  const cfg = {...room.settings,...s.settingsDraft};
  const final=finalModeFor(cfg);
  const bank = room.bank || {};
  const numeric = (key, label, min, max) => '<label>' + label + '<input type="number" name="' + key + '" value="' + esc(cfg[key]) + '" min="' + min + '" max="' + max + '" required></label>';
  return '<section class="sf-panel"><header class="sf-section-heading"><h3>수업 설정</h3></header><form class="sf-settings" data-form="settings">'+partySettings(cfg)+'<label>경기 방식<select name="mode">' +
    Object.entries(isDuo({settings:cfg})?{ranking:'듀오 랭킹 · 2:2'}:modes).map(([id, name]) => '<option value="' + id + '"' + (id === cfg.mode ? ' selected' : '') + '>' + name + '</option>').join('') +
    '</select></label>'+(cfg.mode==='ranking'?
      numeric('sessionMinutes','리그 제한시간 (분)',1,60)+
      '<label>리그 종료 후<select name="finalMode">'+Object.entries(finalLabels).map(([id,label])=>
        '<option value="'+id+'"'+(id===final?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
      (final==='black_white'?teamNote:'<p class="sf-note">준비 2분은 별도입니다. 리그 종료 후 진행 중인 경기를 마치고, 선택한 방식으로 우승자를 정해요.</p>'):
      '<p class="sf-note">문제와 강화 후 개인 토너먼트를 시작해요.</p>') +
    specialSettings(cfg)+showSettings(cfg)+'<button class="sf-button" type="submit"' + disabled(s.busy) + '>설정 저장</button></form>' +
    '<div class="sf-rule"></div><h4>문제은행 관리</h4>' +
    '<div class="sf-actions"><label class="sf-button sf-upload">TXT 업로드<input type="file" data-file="bank" accept=".txt,text/plain"' + disabled(s.busy) + '></label>' +
    button("bankPreview","문제 미리보기","",!bank.preview?.length) +
    (!room.bankIsDefault ? button("bankReset","기본 문제은행으로 초기화","",s.busy) : "") + '<a class="sf-button" href="./sample-quiz.txt" download>예시 TXT 받기</a></div><p class="sf-note">UTF-8 · 한 줄에 문제|정답|오답1|오답2|오답3</p>' +
    (s.bankError?'<p role="alert" class="sf-errors">'+esc(s.bankError)+'</p>':'')+
    (bank.errors?.length ? '<ul class="sf-errors">' + bank.errors.map(e => '<li>' + e.line + '행 · ' + esc(e.message) + '</li>').join('') + '</ul>' : '') + '</section>';
}

export function lobby(s) {
  const { room, me } = s;
  const url = studentLink(location.href,room.code,s.identity?.joinOrigin);
  const qr = new URL("/api/qr", s.connection.url.origin.replace(/^ws/, "http"));
  qr.searchParams.set("url", url.toString());
  const bankLabel=room.bankIsDefault?'중3~고1 영단어 · 50문항 문제은행':
    (room.bank?.filename||'교사 문제은행')+' · '+Number(room.bank?.count||0)+'문항';
  const team=isTeamRoom(room),theme=team?' bw-lobby':'';
  if (!s.teacher) return title("", me.waiting ? "다음 판을 기다리고 있어요" : "참가 완료") +
    '<div class="sf-grid'+theme+'"><section class="sf-panel sf-wait"><canvas data-emblem width="240" height="220" aria-label="내 기본 공"></canvas><h3 class="sf-lobby-name">'+esc(escPlainName(s))+'</h3>'+'<p>'+(isDuo(room)?'선생님이 시작하면 같이할 친구를 선택해요.':'선생님이 시작하면 문제가 나와요')+'</p>'+schedule(room.settings)+specialNotice(room.settings)+showNotice(room.settings)+(team?teamNote:'')+'</section>' + '<details class="sf-panel sf-lobby-roster"><summary>참가 '+room.players.filter(p=>!p.waiting).length+'명 · 명단 보기</summary>'+roster(s)+'</details></div>';
  return '<div class="sf-grid sf-host-lobby'+theme+'"><div class="sf-stack"><section class="sf-panel sf-invite"><div><h3>참가 코드</h3><strong class="sf-code bf-copyable">' +
    esc(String(room.code).slice(0,3)) + '<span>' + esc(String(room.code).slice(3)) + '</span>' + '</strong>' +
    (team?'<p class="sf-format-label">흑백 팀 결정전 · 공 1개</p>':'')+'<p>QR을 찍거나 참가 코드를 입력하세요.</p>' +
    button("copy","참가 링크 복사","",false,url.toString()) + '</div><p hidden data-qr-error>QR을 불러오지 못했어요. 코드나 링크로 참가하세요.</p><img data-qr alt="학생 참가용 QR 코드" src="' + esc(qr.href) + '" width="176" height="176"></section>' +
    '<section class="sf-panel sf-lobby-setup"><h3>'+esc(isDuo(room)?'듀오 랭킹 · 2:2':modes[room.settings.mode])+'</h3>' +
    schedule(room.settings)+specialNotice(room.settings)+showNotice(room.settings) +
    '<p class="sf-bank-label">'+esc(bankLabel)+'</p><details open><summary>수업 설정·문제은행</summary>'+settings(s)+'</details></section></div>'+
    roster(s,true) + '</div>';
}

function escPlainName(s) { return who(s.room,s.me.id,s.identity?.name || "학생"); }

function teacherProgress(s) {
  const active = s.room.players.filter(p => !p.waiting);
  const quiz = s.room.phase === "QUIZ";
  const done = active.filter(p => quiz ? p.answered >= s.room.settings.questionCount : p.locked).length;
  return title(quiz ? "QUIZ" : "FORGE", quiz ? "학급 퀴즈 진행" : "학급 강화 현황") +
    '<div class="sf-metrics">' + small(quiz ? "모든 문항 제출" : "출전 확정", done + ' / ' + active.length) +
    small(quiz ? "미응답" : "강화 중", active.filter(p => quiz ? !p.answered : !p.locked).length + '명') +
    small("재접속 대기", active.filter(p => !p.connected).length + '명') + '</div>' + roster(s);
}

export function quiz(s) {
  if (s.teacher) return teacherProgress(s);
  const { room, me } = s;
  const {start,perCorrect}=quizTicketRules(room.settings.overdrive);
  const feed = s.answerFeedback;
  const q = feed?.question || me.question;
  const count = room.settings.questionCount;
  const answered = me.answered || 0;
  if (!q) return title("QUIZ", "퀴즈를 모두 풀었습니다") + '<div class="sf-panel sf-wait"><div class="sf-large-symbol">✓</div><h3>정답 ' +
    me.correct + '개</h3><p>' + (me.streakBonusTotal?'연속 보상 +'+me.streakBonusTotal+'장 포함 · ':'') +
    '<b>강화권 ' + (me.inventory?.tickets ?? start + me.correct * perCorrect + (me.streakBonusTotal || 0)) + '장</b>으로 시작합니다.</p></div>';
  const ix = Math.min(count, feed?.index || answered + 1);
  return title("", "문제를 풀어 강화권을 모아요") + '<section class="sf-panel sf-quiz" data-question-key="'+esc(q.attemptId||q.id)+'"><div class="sf-quiz-meta"><b>문항 ' + numbered(ix) +
    ' <span>/ ' + numbered(count) + '</span></b><span>정답 ' + me.correct + '개</span></div><progress aria-label="제출한 문항" value="' + answered + '" max="' + count + '"></progress>' +
    '<h3>' + esc(q.text) + '</h3><div class="sf-answers">' + q.answers.map((a,i) =>
      button("answer", '<span>' + 'ABCD'[i] + '</span>' + esc(a.text), 'sf-answer' + (feed?.correctText === a.text ? ' sf-correct' : feed?.choice === a.id ? ' sf-wrong' : ''),
        s.busy || room.paused || !!feed, a.id)).join('') + '</div>' + (feed ? '<p class="sf-feedback" role="status"><b>' +
    (feed.correct ? '정답! +' + (feed.awarded??perCorrect) : '정답은 ' + esc(feed.correctText) + '입니다.') + '</b> ' + esc(feed.explanation === '정답은 ‘' + feed.correctText + '’입니다.' ? '' : feed.explanation || "") + '</p>'+button('quizNext','다음 문제','sf-primary',room.paused) :
    '<p class="sf-note">문항별로 한 번만 답을 제출할 수 있습니다.</p>') + '</section>';
}

export function forge(s) { return s.teacher ? teacherProgress(s) : renderForge(s); }

export const roundName = n => n>2?n+'강':'결승';
const entrantName = p => p.ballName || ballOf(p).name;
const describe = p => 'Lv.'+displayLevelText(p)+' '+entrantName(p);

function entrantCard(p,me,room) {
  const ball=ballOf(p);
  const stats=p.rulesetId===SIGNATURE_RULESET?weightLine(p,{compact:true,party:!!room.duo}):'';
  return '<div class="sf-entry'+(me.id===p.id?' is-mine':'')+'">'+portrait(ball)+
    '<div><strong>'+esc(who(room,p.id,p.name))+(me.id===p.id?' · 나':'')+'</strong><span>'+esc(describe(p))+'</span>'+
    stats+'</div></div>';
}

export function locked(s) {
  const {room,me}=s;
  const active=room.players.filter(p=>!p.waiting);
  const bracket=(room.battle?.bracket||[]).filter(m=>m.round===1);
  const mine=m=>m.ids.includes(me.id);
  const order=bracket.filter(mine).concat(bracket.filter(m=>!mine(m)));
  const own=me.tournamentSelection;
  const choice=own?.preview?own.preview.label+' · '+own.preview.ballName+' · '+own.preview.reason:!own?'':own.slotId===null?'선택을 마친 공이 없어 이번 판은 기본 공으로 출전해요.':
    '슬롯 '+(own.slotId+1)+(own.automatic?' · 자동 선택':' · 직접 선택');
  const entrants=new Map(active.map(p=>[p.id,p]));
  const rows=order.length?order:[{ids:active.map(p=>p.id)}];
  return (room.ranking?.finalsStarted?'<div class="league-finals-heading"><h2>최종 토너먼트</h2><p>리그 순위를 시드로 사용해요. 내 공으로 우승에 도전하세요.</p><strong data-finals-countdown>3</strong></div>':'')+'<section class="sf-draw-board"><header class="sf-section-heading"><h2>'+
    (bracket.length?roundName(bracket[0].roundSize)+' · 첫 대진':'단독 출전')+
    '</h2><span>출전 '+active.length+'명 · 부전승 '+bracket.filter(m=>m.bye).length+'명</span></header>'+
    (choice?'<p class="sf-pick-summary">'+esc(choice)+'</p>':'')+
    '<div class="sf-lineup">'+rows.map(m=>'<article class="sf-panel'+(mine(m)?' is-mine':'')+'"><h3>'+
      (bracket.length?(m.pair+1)+'경기':'출전자')+(mine(m)?' · 내 경기':'')+
      (m.bye?'<b>부전승</b>':'')+'</h3>'+m.ids.map(id=>entrants.has(id)?entrantCard(entrants.get(id),me,room):'').join('')+
      (m.bye?'<p>다음 라운드 진출</p>':'')+'</article>').join('')+'</div></section>';
}

export function waiting(s) {
  return title("SPECTATOR", "다음 판 참가 대기", "현재 경기가 시작되어 관전자로 입장했습니다. 같은 방에서 새 판이 열리면 참가합니다.") + roster(s);
}

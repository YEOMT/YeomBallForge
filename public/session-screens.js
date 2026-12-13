import {publicLevel} from './packages/content/economy.js';
import {SIGNATURE_RULESET} from './packages/content/signature-v3.js';
import {renderForge} from './forge-view.js';
import { BASE_TICKETS } from "./packages/content/economy.js";
import { ballOf, portrait, weightLine, eliminationText } from "./ball-ui.js";

export const phases = { ACTIVE:"랭킹", DRAINING:"대결 마무리 중", LOBBY:"시작 대기", QUIZ:"문제 시간", FORGE:"강화 시간", LOCKED:"출전 준비", BATTLE:"자동 대결", RESULTS:"수업 결과" };
export const modes = { ranking:"랭킹 도전 · 1:1", tournament:"토너먼트 · 1:1" };
export const esc = value => String(value ?? "").replace(/[&<>"']/g, x => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[x]);
const disabled = value => value ? " disabled" : "";
export const button = (action, label, style = "", off = false, value = "") =>
  '<button type="button" class="sf-button ' + style + '" data-action="' + action + '" data-value="' + esc(value) + '"' + disabled(off) + '>' + label + '</button>';
const small = (title, value) => '<div class="sf-stat"><span>' + title + '</span><strong>' + esc(value) + '</strong></div>';
const numbered = n => String(n).padStart(2, "0");
export const who = (room, id) => room.players.find(p => p.id === id)?.name || "참가자";
export const title = (over, heading, description = "") =>
  '<div class="sf-heading"><h2>' + esc(heading) + '</h2>' +
  (description ? '<p>' + esc(description) + '</p>' : '') + '</div>';

export function roster(s, allowRemove = false) {
  const { room, me } = s;
  const active = room.players.filter(p => !p.waiting);
  return '<section class="sf-panel sf-people"><header class="sf-section-heading"><h3>참가자</h3><span>' + active.length + ' / 30명 · 연결 ' + active.filter(p=>p.connected).length + '명</span></header>' +
    (room.players.length ? '<ul class="sf-roster">' + room.players.map(p => {
      const info = p.waiting ? "다음 판 대기" : !p.connected ? "재접속 대기" : room.phase === "QUIZ" && s.teacher
        ? '응답 ' + (p.answered || 0) + ' · 정답 ' + (p.correct || 0)
        : room.phase === "FORGE" ? (p.locked ? "출전 확정" : "강화 중") + ' · Lv.' + publicLevel(p.level) : p.locked ? ballOf(p).name + ' · Lv.' + publicLevel(p.level) : "참가 완료";
      return '<li>' + portrait(ballOf(p),'ball-portrait-small') + '<div><strong>' + esc(p.name) +
        (p.id === me.id ? ' <em>나</em>' : '') + '</strong><small>' + esc(info) + '</small></div>' +
        (allowRemove ? button("remove", "제외", "sf-link", s.busy, p.id) : '') + '</li>';
    }).join('') + '</ul>' : '<div class="sf-empty">첫 번째 학생을 기다리고 있습니다.</div>') + '</section>';
}

function settings(s) {
  const { room } = s;
  const cfg = s.settingsDraft || room.settings;
  const bank = room.bank || {};
  const numeric = (key, label, min, max) => '<label>' + label + '<input type="number" name="' + key + '" value="' + esc(cfg[key]) + '" min="' + min + '" max="' + max + '" required></label>';
  return '<section class="sf-panel"><header class="sf-section-heading"><h3>수업 설정</h3></header><form class="sf-settings" data-form="settings"><label>경기 방식<select name="mode">' +
    Object.entries(modes).map(([id, name]) => '<option value="' + id + '"' + (id === cfg.mode ? ' selected' : '') + '>' + name + '</option>').join('') +
    '</select></label>'+numeric("sessionMinutes","랭킹 자유시간 (분)",5,30)+'<p class="sf-note">문제 60초 → 강화 60초 → 대결</p>' +
    '<button class="sf-button" type="submit"' + disabled(s.busy) + '>설정 저장</button></form>' +
    '<div class="sf-rule"></div><h4>문제은행 관리</h4>' +
    '<div class="sf-actions"><label class="sf-button sf-upload">TXT 업로드<input type="file" data-file="bank" accept=".txt,text/plain"' + disabled(s.busy) + '></label>' +
    button("bankPreview","문제 미리보기","",!bank.preview?.length) +
    (!room.bankIsDefault ? button("bankReset","기본 문제은행으로 초기화","",s.busy) : "") + '<a class="sf-button" href="./sample-quiz.txt" download>예시 TXT 받기</a></div><p class="sf-note">UTF-8 · 한 줄에 문제|정답|오답1|오답2|오답3</p>' +
    (bank.errors?.length ? '<ul class="sf-errors">' + bank.errors.map(e => '<li>' + e.line + '행 · ' + esc(e.message) + '</li>').join('') + '</ul>' : '') + '</section>';
}

export function lobby(s) {
  const { room, me } = s;
  const url = new URL(location.href);
  if (s.identity?.joinOrigin && ["localhost","127.0.0.1","[::1]"].includes(url.hostname)) {
    const origin = new URL(s.identity.joinOrigin);
    url.protocol = origin.protocol;
    url.host = origin.host;
  }
  url.search = '';
  url.hash = '';
  url.searchParams.set("code", room.code);
  const qr = new URL("/api/qr", s.connection.url.origin.replace(/^ws/, "http"));
  qr.searchParams.set("url", url.toString());
  const bankLabel=room.bankIsDefault?'중3~고1 영단어 · 50문항 문제은행':
    (room.bank?.filename||'교사 문제은행')+' · '+Number(room.bank?.count||0)+'문항';
  if (!s.teacher) return title("", me.waiting ? "다음 판을 기다리고 있어요" : escPlainName(s) + "님, 반가워요") +
    '<div class="sf-grid"><section class="sf-panel sf-wait"><canvas data-emblem width="240" height="220" aria-label="내 기본 공"></canvas><h3 class="sf-lobby-name">'+esc(escPlainName(s))+'</h3>'+'<p>선생님이 시작하면 출발해요.</p>'+'</section>' + '<details class="sf-panel sf-lobby-roster"><summary>참가 '+room.players.filter(p=>!p.waiting).length+'명 · 명단 보기</summary>'+roster(s)+'</details></div>';
  return '<div class="sf-grid sf-host-lobby"><div class="sf-stack"><section class="sf-panel sf-invite"><div><h3>참가 코드</h3><strong class="sf-code">' +
    esc(String(room.code).slice(0,3)) + ' ' + esc(String(room.code).slice(3)) + '</strong><p>QR을 찍거나 참가 코드를 입력하세요.</p>' +
    button("copy","참가 링크 복사","",false,url.toString()) + '</div><img alt="학생 참가용 QR 코드" src="' + esc(qr.href) + '" width="176" height="176"></section>' +
    '<section class="sf-panel sf-lobby-setup"><h3>'+esc(modes[room.settings.mode])+'</h3>' +
    '<div class="sf-schedule"><span>문제 <b>60초</b></span><span>강화 <b>60초</b></span><span>'+
    (room.settings.mode==='ranking'?'자유 대결 <b>'+Number(room.settings.sessionMinutes)+'분</b>':'대진표 · 결승')+'</span></div>' +
    '<p class="sf-bank-label">'+esc(bankLabel)+'</p><details><summary>수업 설정·문제은행</summary>'+settings(s)+'</details></section></div>'+
    roster(s,true) + '</div>';
}

function escPlainName(s) { return s.room.players.find(p => p.id === s.me.id)?.name || s.identity?.name || "학생"; }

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
  const feed = s.answerFeedback;
  const q = feed?.question || me.question;
  const count = room.settings.questionCount;
  const answered = me.answered || 0;
  if (!q) return title("QUIZ", "퀴즈를 모두 풀었습니다") + '<div class="sf-panel sf-wait"><div class="sf-large-symbol">✓</div><h3>정답 ' +
    me.correct + '개</h3><p>기본 ' + BASE_TICKETS + '장 + 정답 ' + me.correct + '개 × 2장 = <b>강화권 ' + (BASE_TICKETS + me.correct * 2) + '장</b>으로 시작합니다.</p></div>';
  const ix = Math.min(count, feed?.index || answered + 1);
  return title("", "문제를 풀어 강화권을 모아요") + '<section class="sf-panel sf-quiz" data-question-key="'+esc(q.attemptId||q.id)+'"><div class="sf-quiz-meta"><b>문항 ' + numbered(ix) +
    ' <span>/ ' + numbered(count) + '</span></b><span>정답 ' + me.correct + '개</span></div><progress aria-label="제출한 문항" value="' + answered + '" max="' + count + '"></progress>' +
    '<h3>' + esc(q.text) + '</h3><div class="sf-answers">' + q.answers.map((a,i) =>
      button("answer", '<span>' + 'ABCD'[i] + '</span>' + esc(a.text), 'sf-answer' + (feed?.correctText === a.text ? ' sf-correct' : feed?.choice === a.id ? ' sf-wrong' : ''),
        s.busy || room.paused || !!feed, a.id)).join('') + '</div>' + (feed ? '<p class="sf-feedback" role="status"><b>' +
    (feed.correct ? '정답! +2' : '정답은 ' + esc(feed.correctText) + '입니다.') + '</b> ' + esc(feed.explanation === '정답은 ‘' + feed.correctText + '’입니다.' ? '' : feed.explanation || "") + '</p>'+button('quizNext','다음 문제','sf-primary',room.paused) :
    '<p class="sf-note">문항별로 한 번만 답을 제출할 수 있습니다.</p>') + '</section>';
}

export function forge(s) { return s.teacher ? teacherProgress(s) : renderForge(s); }

export const roundName = n => n>2?n+'강':'결승';
const entrantName = p => p.ballName || ballOf(p).name;
const describe = p => 'Lv.'+publicLevel(p.level)+' '+entrantName(p);

function entrantCard(p,me) {
  const ball=ballOf(p);
  const stats=p.rulesetId===SIGNATURE_RULESET?weightLine(p,{compact:true}):'';
  return '<div class="sf-entry'+(me.id===p.id?' is-mine':'')+'">'+portrait(ball)+
    '<div><strong>'+esc(p.name)+(me.id===p.id?' · 나':'')+'</strong><span>'+esc(describe(p))+'</span>'+
    stats+'</div></div>';
}

export function locked(s) {
  const {room,me}=s;
  const active=room.players.filter(p=>!p.waiting);
  const bracket=(room.battle?.bracket||[]).filter(m=>m.round===1);
  const mine=m=>m.ids.includes(me.id);
  const order=bracket.filter(mine).concat(bracket.filter(m=>!mine(m)));
  const own=me.tournamentSelection;
  const choice=!own?'':own.slotId===null?'선택을 마친 공이 없어 이번 판은 기본 공으로 출전해요.':
    '슬롯 '+(own.slotId+1)+(own.automatic?' · 자동 선택':' · 직접 선택');
  const entrants=new Map(active.map(p=>[p.id,p]));
  const rows=order.length?order:[{ids:active.map(p=>p.id)}];
  return '<section class="sf-draw-board"><header class="sf-section-heading"><h2>'+
    (bracket.length?roundName(bracket[0].roundSize)+' · 첫 대진':'단독 출전')+
    '</h2><span>출전 '+active.length+'명 · 부전승 '+bracket.filter(m=>m.bye).length+'명</span></header>'+
    (choice?'<p class="sf-pick-summary">'+esc(choice)+'</p>':'')+
    '<div class="sf-lineup">'+rows.map(m=>'<article class="sf-panel'+(mine(m)?' is-mine':'')+'"><h3>'+
      (bracket.length?(m.pair+1)+'경기':'출전자')+(mine(m)?' · 내 경기':'')+
      (m.bye?'<b>부전승</b>':'')+'</h3>'+m.ids.map(id=>entrants.has(id)?entrantCard(entrants.get(id),me):'').join('')+
      (m.bye?'<p>다음 라운드 진출</p>':'')+'</article>').join('')+'</div></section>';
}

export function waiting(s) {
  return title("SPECTATOR", "다음 판 참가 대기", "현재 경기가 시작되어 관전자로 입장했습니다. 같은 방에서 새 판이 열리면 참가합니다.") + roster(s);
}

export function results(s) {
  const { room, me } = s;
  const scores = room.results || room.battle?.results || {};
  const placement=scores.tournament?.find(p=>p.id===me.id)?.rank;
  const table = (kind,label) => {
    const list = scores[kind];
    if (!Array.isArray(list) || !list.length) return "";
    const leaders = list.filter(p => p.rank === 1);
    const winners = leaders.map(p => p.name || who(room,p.id)).join(", ");
    const reason = leaders[0]?.reason;
    const champion=leaders.length===1&&room.players?.find(p=>p.id===leaders[0].id);
    const form=champion&&(leaders[0]?.ballName||entrantName(champion));
    const trophy=champion?.ballId||champion?.classId?portrait(ballOf(champion),'ball-portrait-small result-icon'):'✦ ';
    return '<section class="sf-panel sf-results"><h3>' + label + '</h3><p class="sf-champion">' + trophy + esc(form||winners) + (form?' 우승!<small>플레이어 · '+esc(winners)+'</small>':'') + '</p>' + (reason ? '<p class="sf-verdict">' + esc(reason) + '</p>' : '') + '<div class="sf-table-wrap"><table><caption class="sf-sr">' + label +
      ' 순위표</caption><thead><tr><th>순위</th><th>참가자</th><th>유효 피해</th><th>처치</th>' + (kind === 'rumble' ? '<th>탈락 기록</th>' : '') + '</tr></thead><tbody>' +
      list.map(p => '<tr' + (p.id === me.id ? ' class="sf-own"' : '') + '><td>' + p.rank + '위</td><td>' + esc(p.name || who(room,p.id)) +
        (p.id === me.id ? ' · 나' : '') + (p.ballName?'<small>Lv.'+publicLevel(p.level)+' '+esc(p.ballName)+'</small>':'')+'</td><td>' + Math.round(p.damage || 0) + '</td><td>' + (p.kills || 0) + '</td>' + (kind === 'rumble' ? '<td>' + esc(eliminationText(p,room)) + '</td>' : '') + '</tr>').join('') + '</tbody></table></div></section>';
  };
  return title("RESULTS", "경기 결과") + (!s.teacher && !me.waiting ? '<section class="sf-panel sf-personal"><h3>' + esc(escPlainName(s)) + '님의 기록'+(placement?' · '+placement+'위':'')+'</h3><div class="sf-metrics">' +
    small("출전 공", 'Lv.' + publicLevel(me.level) + ' ' + entrantName(me)) + small("최고 레벨",'Lv.' + publicLevel(Math.max(me.best??0,...(me.inventory?.slots??[]).map(b=>b?.best??0)))) + small("퀴즈 정답",(me.initialCorrect??me.correct??0)+'개 · 응답 '+(me.initialAnswered??me.answered??0)+'개') + '</div>' +
    '</section>' : '') +
    '<div class="sf-result-grid">' + table("tournament","토너먼트") + '</div>' +
    (s.teacher ? '<details class="sf-panel sf-learning"><summary>학습·강화 기록</summary><div class="sf-table-wrap"><table><thead><tr><th>참가자</th><th>응답</th><th>정답</th><th>출전 공</th></tr></thead><tbody>' +
    room.players.filter(p=>!p.waiting).map(p=>'<tr><td>' + esc(p.name) + '</td><td>' + (p.answered || 0) + '</td><td>' + (p.correct || 0) + '</td><td>Lv.' + publicLevel(p.level) + ' ' + esc(entrantName(p)) + '</td></tr>').join('') + '</tbody></table></div></details>' : '');
}

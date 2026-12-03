import {publicLevel} from './packages/content/economy.js';
import {renderForge} from './forge-view.js';
import {PACK_LIST} from './packages/content/packs.js';
import { CLASSES, ELEMENTS } from "./packages/content/classes.js";
import { BASE_TICKETS, MAX_LEVEL, nextChance, tierOf } from "./packages/content/economy.js";
import { getBallChoices } from "./packages/content/balls.js";
import { ballOf, ballCard, portrait, pathCards, pathLabel, statLine, eliminationText } from "./ball-ui.js";

export const phases = { ACTIVE:"랭킹", DRAINING:"대결 마무리 중", LOBBY:"시작 대기", QUIZ:"문제 시간", FORGE:"강화 시간", LOCKED:"출전 준비", BATTLE:"자동 대결", RESULTS:"수업 결과" };
export const modes = { ranking:"랭킹 도전", combined:"토너먼트 + 전원 럼블", tournament:"토너먼트", rumble:"전원 럼블" };
export const esc = value => String(value ?? "").replace(/[&<>"']/g, x => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[x]);
const disabled = value => value ? " disabled" : "";
export const button = (action, label, style = "", off = false, value = "") =>
  '<button type="button" class="sf-button ' + style + '" data-action="' + action + '" data-value="' + esc(value) + '"' + disabled(off) + '>' + label + '</button>';
const small = (title, value) => '<div class="sf-stat"><span>' + title + '</span><strong>' + esc(value) + '</strong></div>';
const classOf = p => CLASSES[p?.classId] || CLASSES.basic;
const numbered = n => String(n).padStart(2, "0");
export const who = (room, id) => room.players.find(p => p.id === id)?.name || "참가자";
export const title = (over, heading, description = "") =>
  '<div class="sf-heading"><h2>' + esc(heading) + '</h2>' +
  (description ? '<p>' + esc(description) + '</p>' : '') + '</div>';

export function roster(s, allowRemove = false) {
  const { room, me } = s;
  const active = room.players.filter(p => !p.waiting);
  return '<section class="sf-panel"><header class="sf-section-heading"><h3>참가자</h3><span>' + active.length + ' / 30명</span></header>' +
    (room.players.length ? '<ul class="sf-roster">' + room.players.map(p => {
      const cl = classOf(p);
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
    '</select></label>'+numeric("sessionMinutes","랭킹 수업 (분)",5,30)+'<details class="sf-advanced"><summary>고급 설정 · 공 구성과 공동 단계</summary><label>수업 공 구성<select name="packId">'+PACK_LIST.map(p=>'<option value="'+p.id+'"'+(p.id===cfg.packId?' selected':'')+'>'+p.name+'</option>').join('')+'</select></label><div class="sf-fields">' + numeric("questionCount","일회 퀴즈 문항 수",1,20) + numeric("quizSeconds","퀴즈 시간 (초)",1,600) + numeric("forgeSeconds","강화 시간 (초)",1,600) +
    '</div></details><button class="sf-button" type="submit"' + disabled(s.busy) + '>설정 저장</button></form>' +
    '<div class="sf-rule"></div><h4>문제은행</h4><p class="sf-note">' + esc(bank.filename || "기본 문제은행") + ' · 정상 ' + Number(bank.count || 0) + '문항 · 오류 ' + (bank.errors?.length || 0) + '건</p>' +
    '<div class="sf-actions"><label class="sf-button sf-upload">TXT 업로드<input type="file" data-file="bank" accept=".txt,text/plain"' + disabled(s.busy) + '></label>' +
    button("bankPreview","문제 미리보기","",!bank.preview?.length) + '<a class="sf-button" href="./sample-quiz.txt" download>예시 TXT 받기</a></div><p class="sf-note">UTF-8 · 한 줄에 문제|정답|오답1|오답2|오답3</p>' +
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
  const flow='<div class="class-flow"><span><i data-icon="book"></i><b>문제</b></span>→<span><i data-icon="hammer"></i><b>강화</b></span>→<span><i data-icon="swords"></i><b>자동 대결</b></span></div>';
  if (!s.teacher) return title("", me.waiting ? "다음 판을 기다리고 있어요" : escPlainName(s) + "님, 반가워요") +
    '<div class="sf-grid"><section class="sf-panel sf-wait"><canvas data-emblem width="240" height="220" aria-label="내 기본 공"></canvas><h3 class="sf-lobby-name">'+esc(escPlainName(s))+'</h3>'+'<p>선생님이 시작하면 출발해요.</p>'+button('lobbyDemo','어떻게 대결하나요?')+'</section>' + '<details class="sf-panel sf-lobby-roster"><summary>참가 '+room.players.filter(p=>!p.waiting).length+'명 · 명단 보기</summary>'+roster(s)+'</details></div>';
  return title("", "우리 반 준비 중", "입장을 확인하고 시작해 주세요.") +
    '<div class="sf-grid"><div class="sf-stack"><section class="sf-panel sf-invite"><div><h3>참가 코드</h3><strong class="sf-code">' +
    esc(String(room.code).slice(0,3)) + ' ' + esc(String(room.code).slice(3)) + '</strong><p>학생 기기에서 QR을 스캔하거나 참가 코드를 입력하세요.</p>' +
    button("copy","참가 링크 복사","","", url.toString()) +button('lobbyDemo','짧은 대결 시연')+ '</div><img alt="학생 참가용 QR 코드" src="' + esc(qr.href) + '" width="160" height="160"></section>' +
    roster(s,true) + '</div>' + '<section class="sf-panel sf-lobby-setup"><h3>'+esc(modes[room.settings.mode])+'</h3><p>'+esc(room.settings.mode==='ranking'?room.settings.sessionMinutes+'분':room.settings.questionCount+'문항')+' · '+esc(room.bank?.filename||'기본 문제은행')+'</p><details><summary>수업 설정·문제은행</summary>'+settings(s)+'</details></section></div>';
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

export function locked(s) {
  const active = s.room.players.filter(p => !p.waiting);
  const bracket = (s.room.battle?.bracket || []).filter(m => m.round === 1);
  const own = bracket.find(m => m.ids.includes(s.me.id));
  const opponent = own?.ids.find(id => id !== s.me.id);
  const pairing = own ? own.bye ? "1라운드 부전승" : who(s.room,opponent) + "님과 1라운드 대결"
    : active.length === 1 ? "단독 출전" : "전원 럼블 · " + active.length + "명 동시 출전";
  const draw = !s.teacher ? '<section class="sf-panel sf-opponent"><h3>' + esc(pairing) + '</h3></section>'
    : bracket.length ? '<section class="sf-panel sf-draw"><h3>첫 라운드 대진</h3><ul>' +
      bracket.map(m => '<li><b>' + esc(m.ids.map(id => who(s.room,id)).join(" vs ")) + '</b>' + (m.bye ? ' · 부전승' : '') + '</li>').join('') +
      '</ul></section>' : '';
  return title("LINEUP", "출전할 공이 확정됐습니다", modes[s.room.settings.mode]) +
    draw + '<div class="sf-lineup">' + active.map(p => '<article class="sf-panel">' + portrait(ballOf(p)) + '<h3>' + esc(p.name) + '</h3><p>Lv.' + publicLevel(p.level) + ' ' + esc(ballOf(p).name) + '</p></article>').join('') + '</div>';
}

export function waiting(s) {
  return title("SPECTATOR", "다음 판 참가 대기", "현재 경기가 시작되어 관전자로 입장했습니다. 같은 방에서 새 판이 열리면 참가합니다.") + roster(s);
}

export function results(s) {
  const { room, me } = s;
  const scores = room.results || room.battle?.results || {};
  const table = (kind,label) => {
    const list = scores[kind];
    if (!Array.isArray(list) || !list.length) return "";
    const leaders = list.filter(p => p.rank === 1);
    const winners = leaders.map(p => p.name || who(room,p.id)).join(", ");
    const reason = leaders[0]?.reason;
    return '<section class="sf-panel sf-results"><h3>' + label + '</h3><p class="sf-champion">✦ ' + esc(winners) + '</p>' + (reason ? '<p class="sf-verdict">' + esc(reason) + '</p>' : '') + '<div class="sf-table-wrap"><table><caption class="sf-sr">' + label +
      ' 순위표</caption><thead><tr><th>순위</th><th>참가자</th><th>유효 피해</th><th>처치</th>' + (kind === 'rumble' ? '<th>탈락 기록</th>' : '') + '</tr></thead><tbody>' +
      list.map(p => '<tr' + (p.id === me.id ? ' class="sf-own"' : '') + '><td>' + p.rank + '위</td><td>' + esc(p.name || who(room,p.id)) +
        (p.id === me.id ? ' · 나' : '') + '</td><td>' + Math.round(p.damage || 0) + '</td><td>' + (p.kills || 0) + '</td>' + (kind === 'rumble' ? '<td>' + esc(eliminationText(p,room)) + '</td>' : '') + '</tr>').join('') + '</tbody></table></div></section>';
  };
  return title("RESULTS", "경기 결과") + (!s.teacher && !me.waiting ? '<section class="sf-panel sf-personal"><h3>' + esc(escPlainName(s)) + '님의 기록</h3><div class="sf-metrics">' +
    small("출전 공", 'Lv.' + publicLevel(me.level) + ' ' + ballOf(me).name) + small("최고 레벨",'Lv.' + publicLevel(me.best)) + small("퀴즈 정답",me.correct + ' / ' + room.settings.questionCount) + '</div>' +
    (scores.rumble?.find(p=>p.id===me.id) ? '<p class="sf-personal-verdict">럼블 ' + scores.rumble.find(p=>p.id===me.id).rank + '위 · ' + esc(eliminationText(scores.rumble.find(p=>p.id===me.id),room)) + '</p>' : '') + '</section>' : '') +
    '<div class="sf-result-grid">' + table("tournament","토너먼트") + (s.teacher ? table("rumble","전원 럼블") : '') + '</div>' +
    (s.teacher ? '<details class="sf-panel sf-learning"><summary>학습·강화 기록</summary><div class="sf-table-wrap"><table><thead><tr><th>참가자</th><th>응답</th><th>정답</th><th>출전 공</th></tr></thead><tbody>' +
    room.players.filter(p=>!p.waiting).map(p=>'<tr><td>' + esc(p.name) + '</td><td>' + (p.answered || 0) + '</td><td>' + (p.correct || 0) + '</td><td>Lv.' + publicLevel(p.level) + ' ' + esc(ballOf(p).name) + '</td></tr>').join('') + '</tbody></table></div></details>' : '');
}

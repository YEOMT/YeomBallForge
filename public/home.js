import {partySettings} from './duo316.js';
import {createOpening} from './opening324.js';
import {startBackgroundMusic} from './background-music.js';
import {HIDDEN_OFFER_SIZE,SIGNATURE_LEVELS,SIGNATURE_ECONOMY} from './packages/content/signature-economy.js';
import {bindGuide,guideMarkup} from './signature-guide.js';
import {fillIcons} from './icons.js';
import {unlockAudio} from './arena.js';
import {htmlEsc} from './ball-ui.js';
import {SIGNATURE_CLASSES as classes,SIGNATURE_META} from './packages/content/signature-v3.js';
import {probeServer,getSavedSession,savedStudent,forgetStudent} from './session-network.js';
import {closeLab} from './replay-lab.js';

const home = document.querySelector('#home'), mount = document.querySelector('#session');
const dialog = document.querySelector('#overlay'), body = document.querySelector('#dialog-content');

// Delegate only native menus/drag on play controls. Leave pointer/click,
// form controls, links, selectable help and scrolling to the browser.
const labDialog=document.createElement('dialog');
labDialog.className='bf-lab';
document.body.append(labDialog);
// An ACK can unlock the same button before the matching state patch
// arrives. Treat only repeated touch commits as one tap. Never consume a
// new choice, a keyboard/AT click or a scroll gesture.
const commits=new Set(['enhance','protectedEnhance','riskPay','rerollClass','sigConfirm','selectBattleSlot',
  'selectSlot','createBall','start','advance','cheer','growthBattleSlot','growthSlot','teamReveal','teamStartMatch','teamNext']);
for(const root of [home,dialog,mount,labDialog]){
  let pointer,last;
  root.addEventListener('pointerdown',e=>{pointer=e.pointerType;},{capture:true,passive:true});
  root.addEventListener('click',e=>{
    const touch=(e.pointerType||pointer)==='touch';
    pointer=null;
    const button=e.target.closest?.('button[data-action]');
    if(!touch||!e.detail||!button||button.disabled||!commits.has(button.dataset.action))return;
    const key=button.dataset.action+'/'+(button.dataset.value??'');
    const now=performance.now();
    // A confirmation can be replaced by a paid action at the same point.
    if(last&&now-last.at<330&&(last.key===key||Math.hypot(last.x-e.clientX,last.y-e.clientY)<22)){
      last.at=now;
      e.preventDefault();e.stopImmediatePropagation();
      return;
    }
    last={key,at:now,x:e.clientX,y:e.clientY};
  },true);
  for(const type of ['contextmenu','dragstart','selectstart'])root.addEventListener(type,event=>{
    const el=event.target;
    if(!el.closest||el.closest('a,input,textarea,select,[contenteditable],.bf-copyable'))return;
    if(el.closest('button,summary,[role=tab],.bf-touch-target,.bf-game-canvas,.ball-portrait,.entry-badge,.sig-wallet,[data-result-id]'))
      event.preventDefault();
  });
}

// Some mobile keyboards shrink only the visual viewport. Never reposition
// during an accessibility pinch or keep the offset for the next dialog.
function fitEntry(){
  const v=window.visualViewport;
  const keyboard=dialog.open&&dialog.querySelector('.entry-form')&&v?.scale===1&&innerHeight-v.height>100;
  dialog.toggleAttribute('data-keyboard',!!keyboard);
  if(keyboard){
    dialog.style.setProperty('--entry-top',(v.offsetTop+6)+'px');
    dialog.style.setProperty('--entry-height',Math.max(0,v.height-12)+'px');
  }else{
    dialog.style.removeProperty('--entry-top');
    dialog.style.removeProperty('--entry-height');
  }
}
window.visualViewport?.addEventListener('resize',fitEntry);
window.visualViewport?.addEventListener('scroll',fitEntry);
dialog.addEventListener('close',fitEntry);
const requested=new URLSearchParams(location.search).get('code');
let queryCode=/^\d{6}$/.test(requested)?requested:'',connecting=false;
function admitted({role,code}){
  // A different QR may have opened this tab. On approval even a reload
  // before the first state must point at the newly accepted seat.
  if(queryCode&&(role==='teacher'||code!==queryCode)){
    queryCode=role==='student'?code:'';
    history.replaceState(null,'',location.pathname+(queryCode?'?code='+queryCode:''));
  }
}
const previewOnly = window.BALLFORGE_CONFIG?.requiresBackend && !window.BALLFORGE_CONFIG?.wsUrl;
let practiceCleanup, practiceEpoch = 0, diagnosis;
dialog.addEventListener('close',()=>diagnosis?.abort());

function preferences() {
  try {return JSON.parse(localStorage.getItem('ballforge-prefs')) || {};} catch { return {}; }
}
function clearPractice() {
  closeLab(labDialog);
  practiceEpoch++; practiceCleanup?.(); practiceCleanup = null;
}
function overlay(title, content, wide=false) {
  clearPractice();
  diagnosis?.abort();
  document.querySelector('#dialog-title').textContent=title;
  body.innerHTML=content;
  dialog.classList.toggle('wide',wide);
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;fitEntry();
}
function returnHome() {
  mount.hidden=true; home.hidden=false; mount.replaceChildren(); window.scrollTo(0,0);
  opening.activate();refreshSaved();
}
async function connect(args) {
  const settings=window.BALLFORGE_CONFIG || {};
  if(settings.requiresBackend && !settings.wsUrl) throw new Error('공개 수업 서버 연결을 기다리고 있습니다. 선생님이 실행한 교실 서버 주소로 접속해 주세요.');
  if(connecting||!mount.hidden)throw new Error('참가 정보를 확인하고 있어요.');
  connecting=true;
  try{
    const {startSession}=await import('./session.js');
    const session=await startSession({...args,mount,onExit:returnHome,wsUrl:settings.wsUrl,reviewHidden,admitted});
    dialog.close(); home.hidden=true; mount.hidden=false; window.scrollTo(0,0);
    // During attach the mount is still hidden. A restored receipt needs
    // a visible layout before its foreground reading timer can start.
    requestAnimationFrame(()=>{if(!session.destroyed)session.ranking?.ack.refresh();});
  }finally{connecting=false;}
}
function entry(mode) {
  if(connecting||!mount.hidden)return;
  const student=mode==='join';
  if(previewOnly){
    overlay('서버 설정 필요','<div class="guide"><p>실시간 수업 서버가 설정되지 않았습니다. '+
      (student?'선생님이 공유한 수업 서버의 QR 또는 주소를 열어 주세요.':'서버를 연결하면 최대 30명이 함께 참가할 수 있습니다.')+
      '</p><button id="try-practice" class="primary">혼자 연습</button></div>');
    const source=document.querySelector('#source').cloneNode(true);
    source.removeAttribute('id');
    body.querySelector('.guide').append(source);
    body.querySelector('#try-practice').onclick=practice;
    return;
  }
  const studentInputs=`<div data-code-entry ${queryCode?'hidden':''}><label>방 코드
    <input name="code" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" placeholder="000000" required></label></div>
    ${queryCode?'<p class="entry-room"><span class="bf-copyable">수업 '+htmlEsc(queryCode)+'</span> <button type="button" data-other-room>다른 방</button></p>':''}
    <label>이름<input name="name" maxlength="16" autocomplete="off" placeholder="친구들이 알아볼 이름" required></label>
    <button type="button" class="secondary" data-forget hidden>이 기기에서 참가 기록 지우기</button>`;
  const label=student?'참가하기':'방 만들기';
  overlay(label,`<form class="entry-form">
    ${student?studentInputs:'<p>방을 만든 사람만 진행 가능</p>'+partySettings({},false,true)}
    <div class="entry-status"><p role="status" data-server-status></p><button type="button" class="secondary" data-recheck hidden></button></div>
    <button class="primary" type="submit">${label}</button></form>`);
  const form=body.querySelector('form'),submit=form.querySelector('[type=submit]');
  const status=form.querySelector('[data-server-status]'),retry=form.querySelector('[data-recheck]');
  const code=form.elements.code,forget=form.querySelector('[data-forget]'),party=form.elements.partyMode;
  const close=document.querySelector('#dismiss');
  let seat;
  function message(text='',bad=false){
    retry.hidden=true;
    status.classList.toggle('error',bad);
    status.textContent=text;
  }
  function failure(error){
    const mismatch=error.code==='VERSION_MISMATCH';
    message(mismatch?'새로고침 필요':error.code==='CONNECTION_FAILED'?'서버 연결 실패':error.message,true);
    if(mismatch||error.code==='CONNECTION_FAILED'){
      submit.disabled=true;
      retry.textContent=mismatch?'새로고침':'다시 확인';
      retry.onclick=mismatch?()=>location.reload():check;
      retry.hidden=false;
    }
  }
  async function check(){
    const controller=diagnosis=new AbortController();
    submit.disabled=true;
    message('연결 확인 중');
    try{
      await probeServer(window.BALLFORGE_CONFIG?.wsUrl,controller.signal);
      if(controller.signal.aborted)return;
      message('수업 서버 연결됨');
      submit.disabled=false;
    }catch(error){
      if(!controller.signal.aborted)failure(error);
    }
  }
  function syncParty(){
    const solo=party.value!=='duo';
    form.querySelector('.d316-intro').hidden=solo;
    form.elements.formationSeconds.disabled=solo;
  }
  function refreshSeat(){
    seat=savedStudent(code.value);
    form.elements.name.disabled=!!seat;
    form.elements.name.parentElement.hidden=!!seat;
    forget.hidden=!seat;
    submit.textContent=seat?'내 공으로 이어하기':label;
  }
  if(student){
    code.oninput=refreshSeat;
    code.value=queryCode;
    refreshSeat();
    (seat?submit:queryCode?form.elements.name:code).focus();
    forget.onclick=()=>{
      if(!seat||connecting||!confirm('이 방의 참가 기록을 지우면 기존 공으로 돌아올 수 없습니다. 지울까요?'))return;
      forgetStudent(seat);
      refreshSeat();refreshSaved();form.elements.name.focus();
    };
    form.querySelector('[data-other-room]')?.addEventListener('click',()=>{
      form.querySelector('[data-code-entry]').hidden=false;
      form.querySelector('.entry-room').hidden=true;
      code.value='';refreshSeat();code.focus();
    });
  }else{
    form.onchange=syncParty;
    syncParty();
    form.querySelector('input:checked').focus();
    check();
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(submit.disabled||connecting)return;
    const saved=getSavedSession();
    if(saved&&saved.token!==seat?.token&&!confirm('계속하면 이 탭의 기존 방 연결 정보가 바뀝니다. 계속할까요?'))return;
    const args=student?
      (seat?{mode:'resume',code:code.value}:{mode,code:code.value,name:form.elements.name.value}):
      {mode,finalTournament:true,partyMode:party.value,...(party.value==='duo'?{formationSeconds:Number(form.elements.formationSeconds.value)}:{})};
    const inputs=[...form.querySelectorAll('input,select,button:not([type=submit])')].filter(el=>!el.disabled);
    for(const el of inputs)el.disabled=true;
    close.disabled=submit.disabled=true;
    submit.textContent=student?'연결 중':'만드는 중';
    message();
    try{
      await connect(args);
    }catch(error){
      submit.disabled=false;
      if(error.code==='RECOVERY_REQUIRED'){
        dialog.close();
        await refreshSaved();
        document.querySelector('#restore-msg').textContent=error.message;
      }else failure(error);
    }finally{
      for(const el of inputs)el.disabled=false;
      close.disabled=false;
      submit.textContent=label;
      if(student)refreshSeat();
    }
  };
}
function guide() {
  overlay('플레이 가이드','<div class="guide"><ol><li><b>듀오 · 짝과 함께 2대2</b><p>직접 짝을 정하거나 자동 배정을 기다려요. 강화권은 짝에게 보낼 수 있고 리그 점수는 함께 모아요. 리그는 네 명 수락, 결선은 선생님이 시작해요. 아군과 부딪혀도 체력이 줄지 않아요. 골든볼은 세 번째 골을 내준 상대 한 명만 탈락시켜요.</p></li><li><b>랭킹 수업: 문제와 전투를 자유롭게</b><p>교사가 시작하면 문제 60초, 강화 60초를 진행하고 첫 순위를 발표합니다. 기본 10장으로 시작합니다. 정답은 2장, 3·5·7·10연속부터 각각 매번 3·4·5·6장을 받아요. 오답이면 연속 기록이 끝납니다. 자유시간에는 문제·강화·랭킹을 오갈 수 있습니다. 같은 문항의 재보상에는 90초와 다른 문항 학습 조건이 있습니다.</p></li><li><b>내 공과 강화권</b><p>흑백 팀 결정전에서는 공 한 개를 키웁니다. 다른 모드에서는 두 칸의 공이 강화권을 함께 사용합니다. 빈 칸에 Lv.1 공을 무료로 만들 수 있어요. 패배해도 공은 파괴되지 않습니다.</p></li><li><b>Lv.1 → Lv.23 MAX, 비용과 위험을 확인하세요</b><p>성공·실패 모두 표시된 강화권을 사용합니다. 보호 강화는 실패해도 레벨을 유지합니다. 일반 실패 시 최대 10레벨이 내려가며 직업과 선택은 남아 있습니다. 현재 Lv.9 이상에서 처음으로 Lv.9 아래로 떨어지면 안전장치가 작동해 Lv.9에서 멈춥니다. 한 학생당 한 번 적용됩니다.</p><details class="guide-prices"><summary>목표별 성공률과 강화권</summary><table><thead><tr><th>목표</th><th>성공률</th><th>일반</th><th>보호</th></tr></thead><tbody>'+SIGNATURE_LEVELS.map(row=>'<tr><td>Lv.'+row.to+'</td><td>'+row.chancePct+'%</td><td>'+row.normal+'장</td><td>'+(row.protectedTotal?row.protectedTotal+'장':'—')+'</td></tr>').join('')+'</tbody></table></details><p>보호 칸은 한 번에 내는 총액입니다.</p></li><li><b>내 공의 성장</b><p>Lv.2에 기본볼과 무작위 5종 중 선택합니다. 기본볼 외 5종을 무료로 한 번 다시 뽑을 수 있어요. Lv.3·6·9·12·15·18에는 세 방향의 증강을 섞어 고르고, Lv.16에 각성, Lv.20에 초월을 선택합니다. 기본볼은 고유 공격 없이 모든 선택이 상시 적용됩니다. Lv.21부터 체력과 공격력이 오르고 Lv.23 MAX에서는 철벽·강타·균형 중 하나를 선택합니다. 일반 공이 Lv.5 이상으로 강화에 성공하면 총 '+Number((SIGNATURE_ECONOMY.hiddenChance*100).toFixed(2))+'% 확률로 히든 공 '+Object.values(classes).filter(c=>c.hidden).length+'종 중 '+HIDDEN_OFFER_SIZE+'개를 제안받아요. 현재 공을 유지하거나 하나를 고르세요. 전직하면 Lv.2부터 다시 성장합니다. 남은 강화권만 유지되고 투자한 강화권은 환급되지 않아요. 직업을 바꾸려면 Lv.1 초기화로 이 공에 투자한 강화권의 60%를 돌려받고 다시 강화하세요.</p></li><li><b>같은 계열 4회 선택 시 특화</b><p>Lv.3·6·9·12·15·18 증강 중 A·B·C 한 계열을 4번 선택하면 전용 효과가 생깁니다. 각성·초월·체급은 별도로 선택합니다.</p></li><li><b>리그점수 = 실력 + 참가</b><p>공식 리그 경기를 마치면 두 사람 모두 참가 3점을 받습니다. 같은 상대는 5판, 전체 90점까지입니다. 강한 상대에게 이길수록 실력 점수가 더 오릅니다. 학생은 자기 경기를, 교사는 선택 경기 하나를 관전합니다. 최근 3경기의 원본 재생에는 재화·승점이 없습니다. 개인 토너먼트에서는 두 공 중 하나를 골라 출전합니다.</p></li><li><b>흑백 팀 결정전</b><p>리그 순위에 따라 팀을 나눕니다. 팀에서 출전 공의 레벨이 가장 높은 사람이 대장입니다. 경기는 일반전부터 대장전까지 한 판씩 열리고 각 경기의 배점은 시작 전에 공개됩니다. 동점이면 대장전 승리 팀이 우승합니다.</p></li></ol><button id="practice" class="primary">혼자 연습하기</button></div>');
  document.querySelector('#practice').onclick=()=>practice();
}
function art(classId){
  if(!mount.hidden)return;
  overlay('볼 도감',guideMarkup(),true);
  bindGuide(body);
  if(classId)body.querySelector('[data-guide-job="'+classId+'"]')?.click();
}
function practice() {
  if(!mount.hidden)return;
  return openPractice();
}
function reviewHidden(ids) {
  if(mount.hidden||!ids.length)return;
  openPractice(ids);
  const epoch=practiceEpoch;
  return ()=>{
    if(epoch===practiceEpoch){clearPractice();dialog.close();}
  };
}
async function openPractice(acceptedHidden=[]) {
  overlay('혼자 연습하기','<div class="practice-mount"><p class="muted">연습실을 열고 있습니다.</p></div>',true);
  const epoch = practiceEpoch, target = body.querySelector('.practice-mount');
  try{
    const {startPractice}=await import('./practice.js');
    if(!dialog.open || !target.isConnected || epoch !== practiceEpoch)return;
    practiceCleanup=startPractice(target,{preferences,acceptedHidden});
  }catch(error){if(target.isConnected)target.innerHTML='<p class="error">연습실을 열 수 없습니다. '+htmlEsc(error.message)+'</p>';}
}
// Classroom entry never opens a preview or lab; home practice starts real duels.
function codex() { if(mount.hidden)practice(); }
function settings(){
  const p={sound:false,music:true,haptics:false,announcements:true,volume:.6,sfxVolume:.7,musicVolume:.2,skin:'painted-core',low:false,shake:true,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,...preferences()};
  overlay('환경 설정','<div class="prefs"></div>');
  const wrapper=body.querySelector('.prefs');
  const save=()=>{try{localStorage.setItem('ballforge-prefs',JSON.stringify(p));}catch{}window.dispatchEvent(new Event('forge-settings'));};
  for(const [key,label] of Object.entries({sound:'효과음 재생',music:'음악 재생',haptics:'전투 진동',announcements:'Lv.20·히든 수업 소식',shake:'강한 타격 시 화면 흔들림',reduced:'모션 줄이기',low:'저사양 모드'})){
    if(key==='haptics' && typeof navigator.vibrate!=='function') continue;
    const item=document.createElement('label'), input=document.createElement('input');input.type='checkbox';input.checked=p[key];item.append(input,label);wrapper.append(item);
    input.onchange=()=>{p[key]=input.checked;if(['sound','music'].includes(key)&&input.checked)unlockAudio();save();};
  }
  for(const [key,label] of Object.entries({volume:'전체 음량',sfxVolume:'효과음 음량',musicVolume:'음악 음량'})){
    const item=document.createElement('label'),input=document.createElement('input');input.type='range';input.min=0;input.max=1;input.step=.05;input.value=p[key];item.append(label,input);wrapper.append(item);input.oninput=()=>{p[key]=Number(input.value);save();};
  }
  const item=document.createElement('label'),select=document.createElement('select');select.innerHTML='<option value="painted-core">클래스 아트</option><option value="orb">재질 구체</option><option value="portrait">초상화</option><option value="hybrid">구체 + 초상화</option>';select.value=p.skin;item.append('공 외형',select);wrapper.append(item);select.onchange=()=>{p.skin=select.value;save();};
}
window.openForgeCodex=codex; window.openForgeSettings=settings; window.openForgePractice=practice;
startBackgroundMusic();
fillIcons(); const actions={art,join:()=>entry('join'),create:()=>entry('create'),guide,codex,settings,practice};
const connectionStatus=document.querySelector('[data-connection-status]');
connectionStatus.textContent=previewOnly?'서버 설정 필요':'6자리 코드나 QR로 참가하세요.';
document.querySelector('[data-version]').textContent='v'+SIGNATURE_META.buildVersion;
const opening=createOpening(home,preferences,art);
for(const b of document.querySelectorAll('[data-open]'))b.onclick=()=>actions[b.dataset.open]();
document.querySelector('#dismiss').onclick=()=>{if(!connecting)dialog.close();};
document.querySelector('#nav-lobby').onclick=()=>window.scrollTo(0,0);
dialog.addEventListener('close',clearPractice);
dialog.addEventListener('close',()=>opening.activate());
dialog.addEventListener('cancel',event=>{if(connecting)event.preventDefault();});
dialog.addEventListener('keydown',event=>{
  if(event.key!=='Tab')return;
  const links=[...dialog.querySelectorAll('button,input,select,textarea,summary,a[href],[tabindex]')]
    .filter(el=>el.tabIndex>=0&&!el.disabled&&el.getClientRects().length);
  const first=links[0],last=links.at(-1);
  if(!first||event.shiftKey&&document.activeElement===first||!event.shiftKey&&document.activeElement===last){
    event.preventDefault();
    (event.shiftKey?last:first)?.focus();
  }
});
dialog.addEventListener('click',e=>{
  if(e.target!==dialog||connecting)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
});
async function refreshSaved(auto=false) {
  const saved=getSavedSession();
  const box=document.querySelector('#restore'), btn=document.querySelector('#resume'), msg=document.querySelector('#restore-msg');
  box.hidden=!saved||!!(queryCode&&queryCode!==saved.code); if(box.hidden)return false;
  msg.textContent='';
  btn.textContent='방 '+saved.code+' 다시 연결';btn.onclick=async()=>{btn.disabled=true;try{await connect({mode:'resume'});}catch(e){
    msg.textContent=e.code==='CONNECTION_FAILED'?'서버 연결 실패':e.message;
    if(e.code==='VERSION_MISMATCH'){msg.textContent='새로고침 필요';btn.textContent='새로고침';btn.onclick=()=>location.reload();}
    else if(e.code==='SESSION_EXPIRED'){btn.textContent='참가 화면 열기';btn.onclick=()=>entry('join');}
  }finally{btn.disabled=false;}};
  if(auto){await btn.onclick();return true;}
  return !mount.hidden;
}
refreshSaved(true).then(resumed=>{
  if(!resumed&&queryCode)entry('join');
}).catch(()=>{connectionStatus.textContent='서버 연결 실패';}).finally(()=>opening.activate());

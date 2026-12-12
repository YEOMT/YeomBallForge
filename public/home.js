import {roster as artRoster} from './visual-map-v32.js';
import {bindGuide,guideMarkup} from './signature-guide.js';
import {fillIcons} from './icons.js';
import {unlockAudio} from './arena.js';
import {portrait, htmlEsc} from './ball-ui.js';
import {SIGNATURE_CLASSES as classes} from './packages/content/signature-v3.js';
import {closeLab} from './replay-lab.js';
const home = document.querySelector('#home'), mount = document.querySelector('#session');
const dialog = document.querySelector('#overlay'), body = document.querySelector('#dialog-content');
const queryCode = new URLSearchParams(location.search).get('code') || '';
const previewOnly = window.BALLFORGE_CONFIG?.requiresBackend && !window.BALLFORGE_CONFIG?.wsUrl;
let practiceCleanup, practiceEpoch = 0;
const labDialog=document.createElement('dialog');document.body.append(labDialog);
function preferences() {
  try {return JSON.parse(localStorage.getItem('ballforge-prefs')) || {};} catch { return {}; }
}
function clearPractice() {
  closeLab(labDialog);
  practiceEpoch++; practiceCleanup?.(); practiceCleanup = null;
}
function overlay(title, content, wide=false) {
  clearPractice();
  document.querySelector('#dialog-title').textContent=title;
  body.innerHTML=content;
  dialog.classList.toggle('wide',wide);
  if(!dialog.open) dialog.showModal();
}
function returnHome() {
  mount.hidden=true; home.hidden=false; mount.replaceChildren(); window.scrollTo(0,0);
  refreshSaved();
}
async function connect(args) {
  const settings=window.BALLFORGE_CONFIG || {};
  if(settings.requiresBackend && !settings.wsUrl) throw new Error('공개 수업 서버 연결을 기다리고 있습니다. 선생님이 실행한 교실 서버 주소로 접속해 주세요.');
  const {startSession}=await import('./session.js');
  await startSession({...args,mount,onExit:returnHome,wsUrl:settings.wsUrl});
  dialog.close(); home.hidden=true; mount.hidden=false; window.scrollTo(0,0);
}
function entry(mode) {
  const student=mode==='join';
  if(previewOnly){
    overlay(student?'수업에 참가하려면':'수업 방을 열려면','<div class="guide"><p>이 페이지의 실시간 수업 서버 연결이 아직 설정되지 않았습니다. '+(student?'선생님이 공유한 수업 서버의 QR 또는 주소를 열어 주세요.':'수업 서버를 연결하면 방 코드로 최대 30명이 함께 참가할 수 있습니다.')+'</p><p>지금은 이 기기에서 퀴즈, 강화, 공 선택과 CPU 대전을 모두 연습할 수 있습니다.</p><button id="try-practice" class="primary">혼자 연습하기</button><a href="https://github.com/YEOMT/YeomBallForge" target="_blank" rel="noreferrer">GitHub에서 게임 소스 보기</a></div>');
    document.querySelector('#try-practice').onclick=practice;return;
  }
  overlay(student?'학생으로 참가':'교사 방 만들기','<form class="entry-form">'+(student?
    '<div data-code-entry '+(/^\d{6}$/.test(queryCode)?'hidden':'')+'><label>방 코드<input name="code" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="off" placeholder="000000" required></label></div>'+(/^\d{6}$/.test(queryCode)?'<p class="entry-room">수업 '+htmlEsc(queryCode)+' <button type="button" data-other-room>다른 방</button></p>':'')+'<label>이름<input name="name" maxlength="16" autocomplete="off" placeholder="친구들이 알아볼 이름" required></label>':
    '<label>교사 비밀번호<input name="password" type="password" autocomplete="current-password" placeholder="교사 비밀번호 입력" required></label><p>방을 만든 뒤 학생에게 QR 또는 6자리 방 코드를 공유하세요.</p>')+
    '<p class="error" role="alert"></p><button class="primary" type="submit">'+(student?'참가하기':'새 방 만들기')+'</button></form>');
  const form=body.querySelector('form');
  if(student && /^\d{6}$/.test(queryCode)) {form.elements.code.value=queryCode; form.elements.name.focus();}
  form.querySelector('[data-other-room]')?.addEventListener('click',()=>{form.querySelector('[data-code-entry]').hidden=false;form.elements.code.focus();});
  form.onsubmit=async event=>{
    event.preventDefault(); const submit=form.querySelector('[type=submit]'); submit.disabled=true;
    body.querySelector('.error').textContent='';
    try {await connect({mode,...Object.fromEntries(new FormData(form))});}
    catch(error){const box=form.querySelector('.error');box.textContent=error.message;if(error.code==='VERSION_MISMATCH'){const reload=document.createElement('button');reload.type='button';reload.className='secondary';reload.textContent='새로고침';reload.onclick=()=>location.reload();box.append(reload);}}
    finally{submit.disabled=false;}
  };
}
function guide() {
  overlay('플레이 가이드','<div class="guide"><ol><li><b>랭킹 수업: 문제와 전투를 자유롭게</b><p>교사가 시작하면 문제 60초, 강화 60초를 진행하고 첫 순위를 발표합니다. 기본 10장과 정답마다 2장으로 공을 키우고, 자유시간에는 문제·강화·랭킹을 오갈 수 있습니다. 같은 문항의 재보상에는 90초와 다른 문항 학습 조건이 있습니다.</p></li><li><b>공 2칸과 하나의 지갑</b><p>Lv.1 공은 빈 슬롯에 무료로 만들 수 있습니다. 좋은 공은 잠가 보관하고 다른 공을 육성하세요. 패배해도 공은 파괴되지 않습니다.</p></li><li><b>Lv.1 → Lv.20, 비용과 위험을 확인하세요</b><p>목표 Lv.2~6은 1장, Lv.7~19는 2장, Lv.20은 3장입니다. 보호 강화는 정확히 두 배이며 성공·실패 모두 비용을 사용합니다. 일반 강화는 버튼 아래에서 실패 시 도달할 레벨을 확인하세요. 레벨이 내려가도 직업과 선택은 남고 다시 올라가면 자동으로 활성화됩니다.</p></li><li><b>내 공의 성장</b><p>Lv.2에 12종 중 직업을 확정합니다. Lv.3·6·9·12·15·18에는 세 방향의 증강을 섞어 고르고, Lv.16에 두 영역 중 하나로 각성합니다. Lv.20에는 초월 기술을 고릅니다. 일반 공이 Lv.5 이상으로 강화에 성공하면 5% 확률로 히든 공 5종 중 하나를 제안받아요. 첫 정식 대전 후에는 직업을 한 번 바꿀 수 있어요.</p></li><li><b>완료된 정식 경기만 Elo 반영</b><p>학생은 자기 경기를, 교사는 선택 경기 하나를 관전합니다. 최근 3경기의 원본 재생에는 재화·승점이 없습니다. 토너먼트에서도 두 공 중 하나를 골라 출전합니다.</p></li></ol><button id="practice" class="primary">혼자 연습하기</button></div>');
  document.querySelector('#practice').onclick=()=>practice();
}
function art(){
  if(!mount.hidden)return;
  const grid=(hidden,level=9)=>artRoster.filter(row=>classes[row.classId].hidden===hidden).map(row=>
    '<figure style="--accent:'+row.accent+'">'+portrait({classId:row.classId,level},'art-card')+
    '<figcaption>'+htmlEsc(row.name)+'<small>'+'Lv.'+(level+1)+' · '+htmlEsc(classes[row.classId].n[level===19?4:level===15?3:2])+'</small></figcaption></figure>').join('');
  overlay('볼 아트 갤러리','<section class="art-shelf">'+
    '<div class="art-toolbar"><div role="group" aria-label="이미지 크기">'+[32,40,48,64].map(n=>
      '<button data-size="'+n+'" aria-pressed="'+(n===64)+'">'+n+' px</button>').join('')+
    '</div><button data-paper aria-pressed="false">밝은 배경</button></div>'+
    '<div class="art-stage" role="group" aria-label="진화 단계">'+['기본','각성','초월'].map((name,i)=>'<button data-stage="'+[9,15,19][i]+'" aria-pressed="'+(i===0)+'">'+name+'</button>').join('')+'</div>'+
    guideMarkup()+'<h3>일반 <small>12</small></h3><div class="art-grid">'+grid(false)+'</div>'+
    '<h3>히든 <small>05</small></h3><div class="art-grid art-rare">'+grid(true)+'</div></section>',true);
  const shelf=body.querySelector('.art-shelf');
  bindGuide(shelf);
  for(const stage of shelf.querySelectorAll('[data-stage]'))stage.onclick=()=>{
    for(const b of shelf.querySelectorAll('[data-stage]'))b.setAttribute('aria-pressed',String(b===stage));
    for(const target of shelf.querySelectorAll('.art-grid'))
      target.innerHTML=grid(target.classList.contains('art-rare'),Number(stage.dataset.stage));
  };
  for(const size of shelf.querySelectorAll('[data-size]'))size.onclick=()=>{
    shelf.style.setProperty('--diameter',size.dataset.size+'px');
    for(const b of shelf.querySelectorAll('[data-size]'))b.setAttribute('aria-pressed',String(b===size));
  };
  const paper=shelf.querySelector('[data-paper]');
  paper.onclick=()=>paper.setAttribute('aria-pressed',String(shelf.classList.toggle('paper')));
}
async function practice() {
  if(!mount.hidden)return;
  overlay('혼자 연습하기','<div class="practice-mount"><p class="muted">연습실을 열고 있습니다.</p></div>',true);
  const epoch = practiceEpoch, target = body.querySelector('.practice-mount');
  try{
    const {startPractice}=await import('./practice.js');
    if(!dialog.open || !target.isConnected || epoch !== practiceEpoch)return;
    practiceCleanup=startPractice(target,{preferences});
  }catch(error){if(target.isConnected)target.innerHTML='<p class="error">연습실을 열 수 없습니다. '+htmlEsc(error.message)+'</p>';}
}
// Classroom entry never opens a preview or lab; home practice starts real duels.
function codex() { if(mount.hidden)practice(); }
function settings(){
  const p={sound:false,music:false,haptics:false,announcements:true,volume:.6,sfxVolume:.7,musicVolume:.2,skin:'painted-core',low:false,shake:true,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,...preferences()};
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
fillIcons(); const actions={art,join:()=>entry('join'),create:()=>entry('create'),guide,codex,settings,practice};
const connectionStatus=document.querySelector('[data-connection-status]');
if(connectionStatus)connectionStatus.textContent=previewOnly?'수업 서버 연결 필요':'선생님의 방 코드로 참가하세요';
if(previewOnly){const primary=document.querySelector('.hero-play');primary.dataset.open='practice';primary.textContent='혼자 연습하기';document.querySelector('.hero-practice-note').hidden=true;document.querySelector('.hero-create').textContent='교사 연결 안내';}
const rosterPreview=document.querySelector('[data-roster-preview]');
if(rosterPreview)rosterPreview.innerHTML=['crimson','blade','portal','summoner'].map(classId=>'<button class="home-ball" data-open="codex">'+portrait({classId,level:1})+'<span>'+htmlEsc(classes[classId].n[0])+'</span><small>'+htmlEsc(classes[classId].desc)+'</small></button>').join('');
for(const b of document.querySelectorAll('[data-open]')) b.onclick=()=>actions[b.dataset.open]();
document.querySelector('#dismiss').onclick=()=>dialog.close();
document.querySelector('#nav-lobby').onclick=()=>window.scrollTo(0,0);
dialog.addEventListener('close',clearPractice);
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
async function refreshSaved(auto=false) {
  const saved=(await import('./session-network.js')).getSavedSession();
  const box=document.querySelector('#restore'), btn=document.querySelector('#resume'), msg=document.querySelector('#restore-msg');
  box.hidden=!saved; if(!saved)return false;
  btn.textContent='방 '+saved.code+' 다시 연결';btn.onclick=async()=>{btn.disabled=true;try{await connect({mode:'resume'});}catch(e){msg.textContent=e.message;}finally{btn.disabled=false;}};
  if(auto && (!queryCode||queryCode===saved.code))await btn.onclick();
  return !mount.hidden;
}
refreshSaved(true).then(resumed=>{if(!resumed&&/^\d{6}$/.test(queryCode))entry('join');}).catch(()=>{if(/^\d{6}$/.test(queryCode))entry('join');});

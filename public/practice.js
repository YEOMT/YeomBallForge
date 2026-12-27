import {damageBars} from './battle-awards.js';
import {battleMoments} from './packages/sim/moments324.js';
import {challengeHint} from './matchup322.js';
import {SIGNATURE_META,SIGNATURE_RULESET,SIGNATURE_CLASSES} from './packages/content/signature-v3.js';
import {signaturePreset,migrateRetiredBomb} from './packages/content/signature-build.js';
import {installOfferGuard,resetSummary,signatureCommand,signatureDraft,refreshOfferClock,pending,riskKey,eligibleEntry} from './signature-forge.js';
import {signatureSide,labBuild,labPreview,reviewIds} from './signature-lab.js';
import {quizMarkup,QuizAdvance,toggleAuto} from './quiz-v331.js';
import {ForegroundReceipt,forgeDisplayMs} from './classroom-flow.js';
import {displayLevelText} from './packages/content/economy.js';
import {buildReady} from './packages/content/forge.js';
import {createBall,deleteBall,resetInventoryBall,setStorageLock,selectBall,selectBattleBall,inventoryBuild,freezeBattleBuild,releaseBattleBuild} from './packages/content/inventory.js';
import {createPracticeLesson,tickPracticeLesson,practiceEligibility,practiceQuestion,practiceAnswer,practiceReceipt,acknowledgePracticeForge,practiceForge,practiceForgeView,finishPracticeLesson} from './packages/content/practice-loop.js';
import {createArena,stepArena,arenaSnapshot} from './packages/sim/arena.js';
import {clarityReport} from './clarity-report.js';
import {digits} from './clarity-themes.js';
import {summarizeEvents,matchMoment,claritySummary,moveText} from './packages/sim/replay.js';
import { createCompetition, stepCompetition, competitionSnapshot } from './packages/sim/index.js';
import { drawEmblem, unlockAudio } from './arena.js';
import { Broadcast } from './session-battle.js';
import { EndPresentation } from './end-presentation.js';
import { button, esc } from './session-screens.js';
import { ballOf, ballCard, portrait } from './ball-ui.js';
import {renderForge} from './forge-view.js';
import {openReplay,openComparison,closeLab} from './replay-lab.js';

import {DEFAULT_PRACTICE_QUESTIONS as QUESTIONS} from './packages/content/default-quiz.js';
const clock = ms => Math.floor(Math.max(0,Math.ceil(ms / 1000)) / 60) + ':' + String(Math.max(0,Math.ceil(ms / 1000)) % 60).padStart(2,'0');

// One owner per run. Capture the actual duel instead of running a second
// simulation on playback. Keep the same 20 Hz frames as growth practice.
function recordStart(arena,seed,builds) {
  return {matchId:arena.id,practice:true,frames:[arenaSnapshot(arena)],events:[],
    snapshot:{...SIGNATURE_META,seed,rulesetVersion:SIGNATURE_META.combatVersion,frozenBuilds:structuredClone(builds)}};
}
function recordTick(record,arena){
  for(const e of arena.tickEvents)record.events.push(structuredClone(e));
  if(arena.tick%3===0||arena.done){
    const frame=arenaSnapshot(arena,{sinceTick:record.frames.at(-1)?.tick});
    frame.events=[];
    record.frames.push(frame);
  }
  if(!arena.done)return;
  const builds=record.snapshot.frozenBuilds;
  record.summary={
    damageChart:arena.balls.map(b=>({id:b.id,name:b.name,element:b.element,damage:Math.round(b.damage||0),
    moments:battleMoments(arena,b),
    ...(b.riskDamage?{riskDamage:Math.round(b.riskDamage)}:{}),
    ...(['three-outs','self-bomb','ally-bomb'].includes(b.cause)?{ruleLoss:b.cause}:{})})),
    clarity:claritySummary(record.events,builds,arena.tick),
    status:'complete',durationTicks:arena.tick,reason:arena.reason,reasonCode:arena.outcome.reason,
    winnerId:arena.outcome.winnerId,tieRule:arena.outcome.tieRule,
    ...(arena.outcome.goals?{goals:arena.outcome.goals,decisionTick:arena.outcome.decisionTick}:{}),
    results:structuredClone(arena.results),participants:builds.map(({id,name})=>({id,name})),
    players:builds.map(({id,name})=>{
      const {hp,maxHp}=arena.index.get(id);
      return {id,name,hp,maxHp,...summarizeEvents(record.events,id,builds)};
    })
  };
}
function practiceReport(record){
  const own='practice-me',m=record.summary;
  const {method,scene,attack}=matchMoment(m,own,digits);
  const result=m.winnerId===own?'승리':'패배';
  return '<h3 data-verdict>'+esc(method+' '+result)+'</h3><p>'+esc(scene)+'</p>'+
    (attack?'<strong class="practice-move">'+esc(attack)+'</strong>':'')+
    damageBars(m.damageChart,own)+clarityReport(m,own)+
    '<details class="practice-details"><summary>전투 기록 · '+(m.durationTicks/60).toFixed(1)+'초</summary>'+
    m.players.map(p=>'<h4>'+esc(p.name)+(digits(p.damage)?' · 피해 '+digits(p.damage):'')+'</h4>'+
      p.details.map(move=>'<p>'+esc(moveText({...move,hits:move.count},digits))+'</p>').join('')).join('')+'</details>';
}

function newLabSeed(previous){
  const draw=()=>Math.floor(Math.random()*0x100000000);
  let seed=draw();
  for(let tries=0;seed===previous&&tries<4;tries++)seed=draw();
  return seed===previous?(seed+1)>>>0:seed;
}

export function startPractice(root, {preferences = () => ({}),acceptedHidden=[]} = {}) {
  const review=reviewIds(acceptedHidden);
  const autoNext=new QuizAdvance(root),title=root.closest('dialog')?.querySelector('#dialog-title');
  let state,frame=0,refresh=0,broadcast,competition,fxTimer,destroyed=false,practiceArena;
  const labDialog=document.createElement('dialog');document.body.append(labDialog);
  let speed = 1, last = 0, debt = 0, lastSnapshot = -10;
  let options = {sound:false,shake:!matchMedia('(prefers-reduced-motion: reduce)').matches,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,...preferences()};
  root.classList.add('sf-session','practice-app');
  const ending=new EndPresentation(()=>{
    if(destroyed)return;
    if(state.phase==='battle'){state.phase='results';stopBattle();}
    render();
  });

  const ack=new ForegroundReceipt(()=>{
    if(destroyed||state?.phase!=='growth'||state.growthTab!=='forge')return;
    const slotId=state.lesson.inventory.growSlotId,receipt=practiceReceipt(state.lesson,slotId);
    return {eligible:receipt&&!receipt.acknowledged,node:root.querySelector('[data-result-id]'),
      allowedDialog:root.closest('dialog'),key:[state.runId,slotId,receipt?.resultId].join(':'),
      slotId,resultId:receipt?.resultId,delay:forgeDisplayMs(receipt,options.reduced)};
  },c=>{acknowledgePracticeForge(state.lesson,c.slotId,c.resultId,Date.now());render();});
  function reset() {
    autoNext.clear();stopBattle();closeLab(labDialog);clearTimeout(fxTimer);practiceArena=null;competition=null;
    state={runId:Date.now(),phase:review.length?'lab':'intro',notice:'',leftLevel:17,rightLevel:17,
      left:review[0]||'mace',right:'blade',acceptedHidden:review};
    render();
  }
  function stopBattle() {
    ending.reset();
    cancelAnimationFrame(frame); broadcast?.destroy(); broadcast = null;
  }
  function header(){
    const quiz=state.phase==='growth'&&state.growthTab==='quiz';
    const labels={intro:'혼자 연습',lab:'볼 연구실',battle:'연습 대결',results:'연습 결과'};
    if(title)title.textContent=labels[state.phase]||'혼자 연습';
    if(quiz||!state.deadline)return '';
    return '<div class="practice-label"><b>'+(state.lesson?.phase==='FORGE'?'첫 강화':'자유 연습')+'</b><time data-practice-clock>'+clock(state.deadline-Date.now())+'</time></div>';
  }
  function render() {
    if (destroyed) return;
    cancelAnimationFrame(refresh);
    refresh=requestAnimationFrame(()=>{if(!destroyed)ack.refresh();});
    if(state.phase!=='growth')autoNext.clear();
    if (state.phase === 'intro') renderIntro();
    else if(state.phase==='growth')renderGrowth();
    else if(state.phase==='lab')renderLab();
    else if (state.phase === 'results') renderResults();
  }
  function renderIntro() {
    root.innerHTML=header()+'<section class="practice-intro"><h3>나만의 공을 키워요</h3>'+
      '<div class="practice-steps"><span>문제 60초</span><i>→</i><span>강화 60초</span><i>→</i><span>자유 대결</span></div>'+
      button('beginGrowth','수업 순서 연습','sf-primary')+'</section>'+
      '<section class="practice-lab-teaser"><div><h4>볼 연구실</h4><p>원하는 공으로 바로 대결해요.</p></div>'+
      button('openLab','볼 연구실 열기')+'</section><p class="sf-note">연습은 수업 순위와 강화권에 영향을 주지 않아요.</p>';
  }
  function beginGrowth(){
    stopBattle();state.phase='growth';state.growthTab='quiz';state.lesson=createPracticeLesson(QUESTIONS,'local-'+Date.now(),{now:Date.now(),rulesetId:SIGNATURE_RULESET});
    state.deadline=state.lesson.deadline;state.history=[];state.notice='';render();
  }
  function nextQuestion(id){
    if(destroyed||state.phase!=='growth'||state.growthTab!=='quiz')return;
    const lesson=state.lesson;
    if(id&&(lesson.current?.attemptId!==id||!lesson.current.result))return;
    autoNext.beforeAdvance();autoNext.clear();
    practiceQuestion(lesson,Date.now(),true);
    render();
  }
  function growthQuiz(){
    const lesson=state.lesson,q=practiceQuestion(lesson,Date.now());
    if(!q){
      autoNext.clear();
      const at=Math.min(...lesson.ledger.map((_,i)=>practiceEligibility(lesson,i,Date.now())).filter(x=>x.otherAnswered>=x.otherRequired).map(x=>x.at));
      state.reviewAt=Number.isFinite(at)?at:null;
      return '<section class="sf-panel sf-quiz"><h3>복습하거나 공을 육성하세요</h3><p>같은 문항은 마지막 응답 후 90초와 다른 문항 '+Math.min(4,QUESTIONS.length-1)+'개 응답을 모두 만족하면 다시 보상을 받을 수 있습니다.</p><p data-practice-review-clock>'+reviewClock()+'</p>'+button('growthQuestion','보상 가능한 문항 확인','sf-primary',lesson.phase!=='ACTIVE')+'<details><summary>최근 문항 복습 · 보상 없음</summary>'+lesson.history.slice(-3).map(i=>'<p>'+esc(QUESTIONS[i][0])+'<br>'+esc(QUESTIONS[i][3])+'</p>').join('')+'</details></section>';
    }
    const f=q.result;
    autoNext.sync(f?.correct?q.attemptId:null,true,()=>nextQuestion(q.attemptId));
    return quizMarkup({
      q:{...q,answers:q.answers.map((text,id)=>({id,text}))},
      feedback:f?{...f,choice:f.answer,correctText:q.answers[f.correctAnswer]}:null,
      answerAction:'growthAnswer',nextAction:'growthQuestion',number:lesson.answered+(f?0:1),
      total:lesson.phase==='QUIZ'?lesson.initialCount:null,correct:lesson.correct,
      streak:lesson.quizStreak,tickets:lesson.inventory.tickets,clock:clock(lesson.deadline-Date.now())
    });
  }
  function reviewClock(){return state.lesson.phase!=='ACTIVE'?'신규 보상 지급이 종료됐습니다.':state.reviewAt?'다음 보상 문항까지 '+Math.max(0,Math.ceil((state.reviewAt-Date.now())/1000))+'초':'다른 문항 응답 조건을 먼저 완료하세요.';}
  function growthInventory(){
    const inv=state.lesson.inventory,active=['FORGE','ACTIVE'].includes(state.lesson.phase);
    return '<div class="practice-slot-bar">'+inv.slots.map((b,i)=>'<section class="sf-panel"><h3>슬롯 '+(i+1)+(inv.growSlotId===i?' · 육성':'')+'</h3>'+(b?ballCard(ballOf(b),{compact:true,discovery:true})+'<p>'+esc(b.locked?'CPU 경기 출전 중':b.storageLocked?'보관 잠금 중':'육성 가능')+'</p><div class="sf-actions">'+button('growthSlot','육성하기','sf-primary',false,i)+button('growthStore',b.storageLocked?'보관 잠금 해제':'주력 공 보관','',b.locked||!active||!buildReady(b),i)+button('growthDelete','슬롯 비우기','',b.locked||b.storageLocked||!active,i)+'</div>': '<p>무료 Lv.1 공을 만들 수 있습니다. 티켓을 추가 지급하지 않습니다.</p>'+button('growthCreate','+ 새 공','sf-primary',!active,i))+'</section>').join('')+'</div>';
  }
  function growthBattleEntry(){
    const inv=state.lesson.inventory,id=inv.battleSlotId,b=Number.isInteger(id)?inv.slots[id]:null,active=state.lesson.phase==='ACTIVE',receipt=b?practiceReceipt(state.lesson,id):null;
    const intro=b?portrait(ballOf(b))+'<h4>슬롯 '+(id+1)+' · Lv.'+displayLevelText(b)+' '+esc(ballOf(b).name)+'</h4>':
      '<p>출전할 공을 골라주세요.</p>';
    const action=b&&pending(b)?button('growthSlot','다음 선택 완료','sf-primary',!active,id):
      button('growthBattle',state.history.length?'한 번 더':'CPU와 대결','sf-primary',!active||!eligibleEntry(b)||Boolean(receipt&&!receipt.acknowledged));
    return '<section class="sf-panel rank-entry"><h3>'+(pending(b)?'선택 필요':'출전 공')+'</h3>'+intro+action+growthPicks(inv)+'</section>';
  }
  function growthPicks(inv){
    const picks=inv.slots.map((x,i)=>{
      if(!x)return '<div class="rank-empty">빈 슬롯 '+(i+1)+'</div>';
      const receipt=practiceReceipt(state.lesson,i);
      const ready=eligibleEntry(x)&&(!receipt||receipt.acknowledged),selected=ready&&i===inv.battleSlotId;
      const label=x.locked?'경기 잠금':!ready?'선택 필요':selected?'출전 중':'이 공으로 출전';
      return button('growthBattleSlot',portrait(ballOf(x))+'<strong>'+esc(ballOf(x).profileName||ballOf(x).name)+
        '</strong><small>Lv.'+displayLevelText(x)+(x.storageLocked?' · 보관 잠금':'')+'</small><span>'+label+'</span>',
        selected?'sf-selected':'',!ready,i);
    });
    return '<div class="rank-battle-picks">'+picks.join('')+'</div>';
  }
  function growthResults(){
    const record=state.history[0];if(!record)return '';
    const active=state.lesson.phase==='ACTIVE';
    return '<section class="sf-panel practice-result">'+practiceReport(record)+
      (active?'<div class="sf-actions">'+button('growthTab','공 육성','',false,'forge')+button('growthTab','문제 풀기','',false,'quiz')+'</div>':'')+'</section>'+
      '<details class="practice-details"><summary>최근 CPU 대결</summary>'+
      button('growthCompare','상대와 비교 연습')+state.history.map((r,i)=>{
        const m=matchMoment(r.summary,'practice-me',digits);
        return '<div class="sf-actions"><span>'+esc(m.scene)+'</span>'+button('growthReplay','기록 재생','',false,i)+'</div>';
      }).join('')+'</details>';
  }
  function renderGrowth(){
    // Keep the existing canvas through a settings refresh or lesson timer
    // boundary. Deliberately leaving the battle tab dismisses this ending.
    if(ending.frame){
      if(state.growthTab==='battle'){updateGrowthBattle();return;}
      ending.reset();
    }
    broadcast?.destroy();broadcast=null;
    const lesson=state.lesson,inv=lesson.inventory,selected=inv.slots[inv.selectedSlotId];
    syncLessonPhase();
    // Only local, editable practice slots are eligible. The helper waits
    // for any unsettled receipt, offer or match before converting a slot.
    for(const slot of inv.slots){
      if(slot?.classId==='sig_bomb')state.notice=migrateRetiredBomb(slot,Date.now())||state.notice;
    }
    if(state.growthTab!=='quiz')autoNext.clear();
    let body='';
    if(state.growthTab==='quiz')body=growthQuiz();
    else if(state.growthTab==='inventory')body=growthInventory();
    else if(state.growthTab==='battle')body=practiceArena&&!practiceArena.done?
      '<div class="practice-broadcast"></div>':growthResults()+(lesson.phase==='ACTIVE'?growthBattleEntry():'');
    else if(selected){
      const me=practiceForgeView(lesson),receipt=me.pendingForge;
      const ready=!receipt||receipt.acknowledged;
      if(state.confirmRisk!==riskKey(me))state.confirmRisk=null;
      body=renderForge({me,draft:state.draft,isEntry:inv.battleSlotId===inv.growSlotId,confirmRisk:state.confirmRisk,options,room:{paused:false,phase:lesson.phase,
        remainingMs:lesson.phase==='DRAINING'?state.deadline-Date.now():null},
        busy:false,receiptReady:!receipt||Date.now()>=receipt.readyAt},{ranking:true});
      if(lesson.phase==='ACTIVE'&&ready&&selected.level===19&&buildReady(selected)&&!selected.locked)
        body+=button('growthBattleSlot','이 공으로 대결','sf-primary',false,inv.growSlotId);
      if(!pending(me)&&lesson.phase==='FORGE'&&(inv.slots.filter(Boolean).length>1||inv.battleSlotId==null))
        body+='<section class="sf-panel"><h4>어떤 공으로 출전할까요?</h4>'+growthPicks(inv)+'</section>';
      if(!pending(me))body+='<details class="practice-details"><summary>보관함</summary>'+growthInventory()+'</details>';
    }else body=growthInventory();
    const tabs=lesson.phase==='ACTIVE'?'<nav class="rank-tabs" aria-label="연습 활동">'+
      [['quiz','문제'],['forge','강화'],['battle','대결']].map(([id,name])=>
        button('growthTab',name,'rank-tab-'+id+(state.growthTab===id?' sf-selected':''),false,id)).join('')+'</nav>':'';
    const choiceScroll=root.querySelector('.sig-classes')?.scrollTop;
    root.innerHTML=header()+tabs+body+(state.notice?'<p class="practice-notice" role="status">'+esc(state.notice)+'</p>':'')+
      (lesson.phase==='RESULTS'?button('restartPractice','새 연습 수업','sf-primary'):'');
    if(state.growthTab==='forge'&&selected){
      refreshOfferClock(root,Date.now());
      offerGuard.sync();
      const canvas=root.querySelector('[data-emblem]');
      if(canvas)drawEmblem(canvas,selected);
    }
    const view=[lesson.phase,state.growthTab,selected?.instanceId,root.querySelector('[data-decision]')?.dataset.decision,
      root.querySelector('[data-result-id]')?.dataset.resultId,practiceArena?.done].join('/');
    if(view!==state.view)root.closest('#dialog-content')?.scrollTo(0,0);
    if(view===state.view&&choiceScroll)root.querySelector('.sig-classes')?.scrollTo(0,choiceScroll);
    state.view=view;
    if(state.growthTab==='battle'&&practiceArena&&!practiceArena.done){broadcast=new Broadcast(root.querySelector('.practice-broadcast'),state.session);updateGrowthBattle();}
  }
  function syncLessonPhase(){
    const lesson=state.lesson,previous=state.lessonPhase;
    tickPracticeLesson(lesson,Date.now());
    state.deadline=lesson.phase==='DRAINING'?lesson.phaseStartedAt+45000:lesson.phase==='RESULTS'?null:lesson.deadline;
    if(previous===lesson.phase)return false;
    state.lessonPhase=lesson.phase;
    state.notice='';
    if(lesson.phase==='QUIZ')state.growthTab='quiz';
    if(lesson.phase==='FORGE')state.growthTab='forge';
    if(lesson.phase==='ACTIVE'){
      const b=lesson.inventory.slots[lesson.inventory.growSlotId];
      const r=practiceReceipt(lesson);
      state.growthTab=(b&&pending(b))||r&&!r.acknowledged?'forge':'battle';
    }
    if(lesson.phase==='DRAINING'){
      state.notice='진행 중인 경기와 남은 선택을 마쳐요.';
      if(state.growthTab==='quiz')state.growthTab=practiceArena?'battle':'forge';
    }
    return true;
  }
  function updateGrowthBattle(){
    if(!broadcast||!practiceArena)return;
    broadcast.update({battleId:practiceArena.id,mode:'tournament',stage:'tournament',round:1,roundSize:2,tick:practiceArena.tick,done:practiceArena.done,waitTicks:0,arenas:[arenaSnapshot(practiceArena)],matches:[{id:practiceArena.id,ids:state.builds.map(b=>b.id),done:practiceArena.done}],bracket:[],results:{tournament:practiceArena.results}});
    broadcast.round.textContent='CPU 연습 경기';
    broadcast.upnext.textContent='';
  }
  function startGrowthBattle(){
    const lesson=state.lesson,inv=lesson.inventory,id=inv.battleSlotId,receipt=practiceReceipt(lesson,id);
    if(lesson.phase!=='ACTIVE'||practiceArena&&!practiceArena.done)throw Error('현재 새 CPU 경기를 시작할 수 없습니다.');
    if(receipt&&!receipt.acknowledged)throw Error('강화 결과부터 확인하세요.');
    if(!Number.isInteger(id)||!inv.slots[id])throw Error('출전 공을 먼저 선택하세요.');
    if(inv.slots[id].classId==='sig_bomb')throw Error('이전 공의 결과와 선택을 먼저 확인하세요.');
    const own={...freezeBattleBuild(inv,id),id:'practice-me',name:'나의 공'};
    const pool=Object.values(SIGNATURE_CLASSES).filter(c=>!c.hidden),choice=pool[Math.floor(Math.random()*pool.length)];
    const opponent={...signaturePreset(choice.id,own.level,'bca',Math.random()<.5?'a':'b',own.prestige,own.finalBulkPick),id:'practice-cpu-1',name:'CPU 연습 상대'};
    const seed=Math.floor(Math.random()*0xffffffff),builds=[own,opponent];
    practiceArena=createArena(builds,{id:'cpu-'+(++lesson.serial),seed,outcomePolicy:'ranking',limitTicks:2400});
    state.builds=builds;state.battleSlot=id;state.battleInstance=own.instanceId;
    state.session={teacher:true,me:own,options,room:{players:builds,paused:false,cheers:[]},serverOffset:0};
    state.record=recordStart(practiceArena,seed,builds);
    state.growthTab='battle';state.notice='';closeLab(labDialog);
    last=performance.now();debt=0;render();frame=requestAnimationFrame(growthLoop);
  }
  function growthLoop(now){
    if(destroyed||state.phase!=='growth'||!practiceArena||practiceArena.done)return;
    debt+=Math.min(100,now-last);last=now;
    while(debt>=1000/60&&!practiceArena.done){
      stepArena(practiceArena);debt-=1000/60;
      recordTick(state.record,practiceArena);
    }
    updateGrowthBattle();
    if(practiceArena.done){
      state.history.unshift(state.record);state.history.length=Math.min(3,state.history.length);
      releaseBattleBuild(state.lesson.inventory,state.battleSlot,state.battleInstance);
      if(state.growthTab==='battle'){
        if(!ending.start(broadcast?.finalFrame,broadcast?.watchedId,broadcast?.finalStart))render();
      }
    }else frame=requestAnimationFrame(growthLoop);
  }
  function renderLab() {
    const open=root.querySelector('.lab-settings')?.open;
    root.innerHTML=header()+'<section class="practice-lab sig-lab">'+
      '<div class="lab-versus">'+labPreview(state,'left')+labPreview(state,'right')+'</div>'+
      challengeHint(labBuild(state,'left'),labBuild(state,'right'))+
      '<div class="sf-actions">'+button('labBattle',state.labEdited?'이 조합으로 시작':'추천 조합으로 시작','sf-primary')+'</div>'+
      '<details class="lab-settings"'+(open?' open':'')+'><summary>직업·단계 설정과 고정 시드</summary>'+
      '<div class="lab-seed"><label><input type="checkbox" data-practice-setting="useSeed" '+(state.useSeed?'checked':'')+'> 고정 시드</label>'+
      (state.useSeed?'<input type="number" aria-label="시드 번호" required min="0" max="4294967295" step="1" data-practice-setting="labSeed" value="'+(state.labSeed??1)+'">':'')+'</div>'+
      '<div class="practice-lab-grid practice-config">'+signatureSide(state,'left')+signatureSide(state,'right')+'</div></details>'+
      '<div class="sf-actions">'+(state.lastLab?button('labReplay','그대로 다시 보기'):'')+(review.length?'':button('restartPractice','연습 처음으로'))+'</div></section>';
  }
  function startLabBattle(repeat=false){
    const fixed=!repeat&&state.useSeed;
    const input=root.querySelector('[data-practice-setting="labSeed"]');
    if(fixed&&!input?.reportValidity())return;
    stopBattle();
    const builds=repeat?structuredClone(state.lastLab.snapshot.frozenBuilds):[
      {...labBuild(state,'left'),id:'practice-me',name:'내 공'},
      {...labBuild(state,'right'),id:'practice-cpu-1',name:'상대 공'}];
    state.phase='battle';
    const seed=fixed?input.valueAsNumber:newLabSeed(state.lastLab?.snapshot.seed);
    competition=createCompetition(builds,'tournament',seed,'practice-'+seed);
    state.labRecord=recordStart(competition.active[0],seed,competition.builds);
    state.session = {teacher:true,me:builds[0],options,room:{players:builds,paused:false,cheers:[]},serverOffset:0};
    root.innerHTML = header() + '<div class="practice-live-toolbar"><p>시드 '+seed+'</p><label>재생 속도<select data-practice-setting="speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label></div><div class="practice-broadcast"></div><div class="sf-actions practice-battle-actions">' + button('restartPractice','연습 처음으로') + '</div>';
    speed = 1;
    // The launch button may have been below the fold in the setup form.
    root.closest('#dialog-content')?.scrollTo(0,0);
    broadcast = new Broadcast(root.querySelector('.practice-broadcast'),state.session);
    if(options.sound)unlockAudio();
    last = performance.now(); debt = 0; lastSnapshot = -10;
    updateBattle(); frame = requestAnimationFrame(loop);
  }
  function updateBattle() {
    const snapshot = competitionSnapshot(competition);
    const own = snapshot.arenas.find(arena=>arena.balls.some(ball=>ball.id === 'practice-me'));
    if(own && !snapshot.arenas.some(arena=>arena.id === broadcast.focusId))broadcast.focusId = own.id;
    broadcast.update(snapshot);
  }
  function loop(now) {
    if (destroyed || state.phase !== 'battle') return;
    debt += Math.min(100,now-last) * speed; last = now;
    while(debt>=1000/60&&!competition.done){
      stepCompetition(competition);debt-=1000/60;
      recordTick(state.labRecord,competition.active[0]);
    }
    if(competition.tick - lastSnapshot >= 6 || competition.done) { updateBattle(); lastSnapshot = competition.tick; }
    if(competition.done) {
      state.lastLab=state.labRecord;state.labRecord=null;
      if(!ending.start(broadcast.finalFrame,broadcast.watchedId,broadcast.finalStart)){
        state.phase='results';stopBattle();render();
      }
    } else frame = requestAnimationFrame(loop);
  }
  function renderResults() {
    const record=state.lastLab,{snapshot,summary}=record;
    const winner=snapshot.frozenBuilds.find(b=>b.id===summary.winnerId);
    root.innerHTML=header()+'<section class="practice-result">'+portrait(winner,'ball-portrait-hero')+
      practiceReport(record)+'<div class="sf-actions">'+
      button('rematchPractice','같은 공으로 한 판 더','sf-primary')+button('labReplay','그대로 다시 보기')+
      button('openLab','조합 바꾸기')+'</div>'+
      '<div class="practice-pair">'+snapshot.frozenBuilds.map(b=>
        '<p>'+esc(b.name)+' · Lv.'+displayLevelText(b)+' '+esc(ballOf(b).name)+' · 피해 '+(digits(summary.players.find(p=>p.id===b.id).damage)||'—')+'</p>'
      ).join('')+'</div><p class="sf-note" data-result-seed="'+snapshot.seed+'">전투 시간 '+Number((summary.durationTicks/60).toFixed(1))+'초</p></section>';
    root.closest('#dialog-content')?.scrollTo(0,0);
  }
  async function onClick(event) {
    const control = event.target.closest('[data-action]');
    if(!control || control.disabled || !root.contains(control)) return;
    let action = control.dataset.action;
    const value = control.dataset.value;
    try {
      if(action === 'beginGrowth')beginGrowth();
      else if(action === 'restartPractice')reset();
      else if(action === 'openLab') { stopBattle(); state.phase='lab';state.deadline=null;render(); }
      else if(action==='labBattle')startLabBattle();
      else if(action==='labReplay'&&state.lastLab)await openReplay(labDialog,state.lastLab,{...options,allowLocalPractice:true});
      else if(action==='rematchPractice')startLabBattle(true);
      else if(state.phase==='growth'){
        const lesson=state.lesson,inv=lesson.inventory,slotId=inv.selectedSlotId;
        if(action==='askRisk'||action==='cancelRisk'){
          const quote=control.dataset.quote&&JSON.parse(control.dataset.quote);
          state.confirmRisk=action==='askRisk'&&quote?riskKey(practiceForgeView(lesson),quote):null;
          render();return;
        }
        if(action==='riskPay'){
          const quote=control.dataset.quote&&JSON.parse(control.dataset.quote);
          const valid=state.confirmRisk&&quote&&state.confirmRisk===riskKey(practiceForgeView(lesson),quote);
          state.confirmRisk=null;
          if(!valid){render();return;}
          action='enhance';
        }else if(action==='enhance'&&riskKey(practiceForgeView(lesson)))return;
        else state.confirmRisk=null;
        if(action==='growthTab'){if(['QUIZ','FORGE'].includes(lesson.phase))return;state.growthTab=value;}
        else if(action==='growthAnswer'){practiceAnswer(lesson,lesson.current?.attemptId,Number(value),Date.now());}
        else if(action==='quizAuto')toggleAuto();
        else if(action==='growthQuestion'){nextQuestion(value);return;}
        else if(action==='rankTab'){if(['QUIZ','FORGE'].includes(lesson.phase))return;state.growthTab=value==='live'?'battle':value;}
        else if(action==='growthBattleSlot'){const x=inv.slots[Number(value)];selectBattleBall(inv,Number(value),x.instanceId,x.revision);if(lesson.phase==='ACTIVE')state.growthTab='battle';}
        else if(action==='growthSlot'){state.draft=null;selectBall(inv,Number(value));state.growthTab='forge';}
        else if(action==='rerollClass'){
          practiceForge(lesson,slotId,action,{},Date.now());state.draft=null;
        }else if(action==='sigPreview'){
          state.draft=signatureDraft(inv.slots[slotId],action,value);
        }else if(action==='sigConfirm'){
          const command=signatureCommand(inv.slots[slotId],state.draft);
          if(command)practiceForge(lesson,slotId,...command,Date.now());
          state.draft=null;state.notice='';
        }else if(action==='growthCreate'){
          if(!['FORGE','ACTIVE'].includes(lesson.phase))throw Error('지금은 공을 관리할 수 없습니다.');
          createBall(inv,Number(value));selectBall(inv,Number(value));state.growthTab='forge';
        }else if(action==='growthStore'){
          if(!['FORGE','ACTIVE'].includes(lesson.phase))throw Error('지금은 공을 관리할 수 없습니다.');
          setStorageLock(inv,Number(value),!inv.slots[Number(value)].storageLocked);
        }else if(action==='resetBall'||action==='growthDelete'){
          if(action==='resetBall'&&Number(value)!==slotId)return;
          if(!['FORGE','ACTIVE'].includes(lesson.phase))throw Error('지금은 공을 관리할 수 없습니다.');
          if(practiceReceipt(lesson,Number(value))&&!practiceReceipt(lesson,Number(value)).acknowledged)throw Error('강화 결과부터 확인하세요.');
          if(!confirm(action==='resetBall'?['Lv.1로 초기화할까요?',...resetSummary(inv.slots[slotId])].join('\n'):'이 슬롯의 공을 삭제할까요? 다시 만들어도 히든 판정은 초기화되지 않습니다.'))return;
          if(action==='resetBall'){resetInventoryBall(inv,slotId);state.draft=null;}else deleteBall(inv,Number(value));
          delete lesson.receipts[Number(value)];
        }else if(action==='growthBattle'){startGrowthBattle();return;}
        else if(action==='growthReplay'){await openReplay(labDialog,state.history[Number(value)],{...options,allowLocalPractice:true});return;}
        else if(action==='growthCompare'){
          if(!state.history[0]||!inv.slots[slotId])throw Error('보관 공과 최근 CPU 경기 기록이 필요합니다.');
          openComparison(labDialog,state.history[0],inventoryBuild(inv,slotId),'practice-me',options);return;
        }else if(action==='ackForge'){acknowledgePracticeForge(lesson,slotId,value,Date.now());state.notice='';}
        else if(action==='hidden'){
          practiceForge(lesson,slotId,'hidden',{accept:value!=='no',...(value==='no'?{}:{classId:value}),offerId:inv.slots[slotId].hiddenOffer?.offerId},Date.now());
          state.notice='';state.draft=null;
        }
        else if(['enhance','protectedEnhance'].includes(action)){
          const result=practiceForge(lesson,slotId,action,{quote:JSON.parse(control.dataset.quote||'null')},Date.now());
          state.notice='';
          clearTimeout(fxTimer);fxTimer=setTimeout(()=>{if(!destroyed&&state.phase==='growth'&&state.growthTab==='forge')render();},forgeDisplayMs(result,options.reduced)+10);
        }else if(action==='fullscreen'){await root.querySelector('[data-stages]')?.requestFullscreen();return;}
        else if(action==='fullscreenExit'&&document.fullscreenElement){await document.exitFullscreen();return;}
        else if(action==='audio'){options.sound=!options.sound;if(options.sound)await unlockAudio();}
        else if(action==='shake')options.shake=!options.shake;
        else if(action==='effects')options.reduced=!options.reduced;
        else if(action==='cheer'&&state.session)state.session.room.cheers=[{name:'나',emoji:value,at:Date.now()}];
        render();
      }
      else if(state.phase === 'battle') {
        if(action === 'watch')broadcast.focus(value);
        else if(action === 'fullscreen')await root.querySelector('[data-stages]')?.requestFullscreen();
        else if(action === 'fullscreenExit' && document.fullscreenElement)await document.exitFullscreen();
        else if(action === 'audio') {options.sound=!options.sound;if(options.sound)await unlockAudio();updateBattle();}
        else if(action === 'shake') {options.shake=!options.shake;updateBattle();}
        else if(action === 'effects') {options.reduced=!options.reduced;updateBattle();}
        else if(action === 'cheer') {state.session.room.cheers=[{name:'나',emoji:value,at:Date.now()}];updateBattle();}
      }
    } catch(error) {state.notice=error.message;if(state.phase !== 'battle')render();}
  }
  function onChange(event) {
    const key=event.target.dataset.practiceSetting;
    if(!key)return;
    if(key === 'speed') {speed=Number(event.target.value);return;}
    if(key==='labSeed'){state.labSeed=event.target.valueAsNumber;return;}
    if(state.phase==='lab'&&key!=='useSeed')state.labEdited=true;
    state[key]=key==='useSeed'?event.target.checked:event.target.value;
    render();
    if(state.phase==='lab')root.querySelector('[data-practice-setting="'+key+'"]')?.focus({preventScroll:true});
  }
  const timer=setInterval(()=>{
    if(destroyed||state?.phase!=='growth'||!state.deadline)return;
    if(syncLessonPhase()){render();return;}
    refreshOfferClock(root,Date.now());
    const b=state.lesson.inventory.slots[state.lesson.inventory.growSlotId];
    if(state.growthTab==='forge'&&root.querySelector('[data-offer-end]')&&!b?.hiddenOffer)render();
    const remaining=state.deadline-Date.now(),node=root.querySelector('[data-practice-clock],[data-quiz-clock]');
    if(node)node.textContent=clock(remaining);
    const review=root.querySelector('[data-practice-review-clock]');
    if(review)review.textContent=reviewClock();
    if(remaining<=0&&state.lesson.phase==='DRAINING'){
      if(practiceArena&&!practiceArena.done){
        cancelAnimationFrame(frame);
        releaseBattleBuild(state.lesson.inventory,state.battleSlot,state.battleInstance);
        practiceArena=null;state.notice='시간 내 끝나지 않은 CPU 경기는 무효 처리했습니다.';
      }else state.notice='연습 종료';
      finishPracticeLesson(state.lesson);
      state.deadline=null;state.lessonPhase='RESULTS';state.growthTab='battle';
      render();
    }
  },250);
  const offerGuard=installOfferGuard(root);
  root.addEventListener('click',onClick);root.addEventListener('change',onChange);
  reset();
  return ()=>{
    destroyed=true;offerGuard.destroy();cancelAnimationFrame(refresh);autoNext.destroy();ack.destroy();
    stopBattle();closeLab(labDialog);labDialog.remove();clearInterval(timer);clearTimeout(fxTimer);
    root.removeEventListener('click',onClick);root.removeEventListener('change',onChange);
    root.replaceChildren();root.classList.remove('practice-app','sf-session');
  };
}

import {displayLevelText} from './packages/content/economy.js';
import {SIGNATURE_META,SIGNATURE_RULESET} from './packages/content/signature-v3.js';
import {createArena,stepArena,arenaSnapshot} from './packages/sim/arena.js';
import {createDemoArena} from './packages/sim/demo.js';
import {getBall,BALL_CATALOG} from './packages/content/balls.js';
import {compatibleTraits} from './packages/content/traits.js';
import {CLASSES} from './packages/content/classes.js';
import {DOMAINS} from './packages/content/domains.js';
import {prepareDomainDemo} from './packages/sim/domains.js';
import {attackName,matchMoment} from './packages/sim/replay.js';
import {damageBars} from './battle-awards.js';
import {resolveCast,castIdentity} from './packages/sim/attack-names.js';
import {digits} from './clarity-themes.js';
import {ArenaView} from './arena.js';
import {htmlEsc as esc} from './ball-ui.js';
import {rankChangeText} from './classroom-flow.js';
import {createReplayFrameReader} from './packages/replay/frame-codec.js';

const active=new WeakMap();
const generations=new WeakMap();
const reservations=new WeakMap();
const pendingReaders=new WeakMap();
const begin=dialog=>{reservations.get(dialog)?.dispose();pendingReaders.get(dialog)?.close();pendingReaders.delete(dialog);const token=(generations.get(dialog)||0)+1;generations.set(dialog,token);return token;};
// Reserve before the network wait: an older reply must not replace a newer
// demo, comparison, replay request, or a dialog the user has closed.
export function reserveLab(dialog){
  const token=begin(dialog);let disposed=false;
  const current=()=>!disposed&&generations.get(dialog)===token;
  const onClose=()=>{if(!dialog.open&&current())begin(dialog);};
  const request={current,dispose(){if(disposed)return;disposed=true;dialog.removeEventListener('close',onClose);if(reservations.get(dialog)===request)reservations.delete(dialog);}};
  reservations.set(dialog,request);dialog.addEventListener('close',onClose);return request;
}
function prepare(dialog,title,intro,extra=''){
  active.get(dialog)?.();
  dialog.classList.add('sf-dialog','sf-replay-dialog');
  dialog.innerHTML=`<section class="sf-modal sf-replay"><header><div><h2>${esc(title)}</h2></div><form method="dialog"><button class="sf-button" value="close">닫기</button></form></header><p class="sf-note">${esc(intro)}</p>${extra}<canvas width="960" height="640" aria-label="기록 또는 연습 경기"></canvas><div class="replay-controls"><button type="button" class="sf-button" data-replay-toggle>일시정지</button><label>속도 <select data-replay-speed><option value="0.5">0.5배</option><option value="1" selected>1배</option><option value="2">2배</option></select></label><input type="range" data-replay-seek min="0" max="1" value="0" step="1" aria-label="재생 위치"><time data-replay-time></time><button type="button" class="sf-button" data-replay-last>마지막 4초</button></div><p role="status" data-replay-status></p><details><summary>실제 판정 기록</summary><div class="replay-event-list" data-replay-events></div></details></section>`;
  // Reuse an open dialog: close() queues an event that could otherwise dispose
  // the replacement player after it has already opened.
  if(!dialog.open)dialog.showModal();
  return dialog.querySelector('.sf-replay');
}
function playback(dialog,root,record,options={},reader=createReplayFrameReader(record,{allowLocalPractice:options.allowLocalPractice===true})){
  const ticks=reader.ticks;
  const canvas=root.querySelector('canvas'),range=root.querySelector('[data-replay-seek]'),toggle=root.querySelector('[data-replay-toggle]'),clock=root.querySelector('[data-replay-time]');
  if(options.clip)root.querySelector('[data-replay-speed]').value='0.5';
  const first=ticks[0],lastTick=ticks.at(-1),start=Math.max(first,options.clip?.fromTick??first),end=Math.min(lastTick,options.clip?.toTick??lastTick);if(end<=start){reader.close();throw new Error('기록의 재생 구간을 확인하세요.');}let tick=start,last=performance.now(),speed=Number(root.querySelector('[data-replay-speed]').value)||1,paused=false,index=-1,raf,view;
  const events=record.events||[];
  let consumed=-1;
  let disposed=false,version=0,wanted=null,reading=false,started=false,settleReady,wakeRead;
  const ready=new Promise(resolve=>{settleReady=resolve;});
  function resetView(){version++;wanted=null;wakeRead?.();view?.destroy();reader.releaseExcept(-1);view=new ArenaView(canvas,{...options,replay:true,replayFrameLimit:2,playbackRate:speed});index=-1;}
  resetView();range.max=end;range.min=start;
  // Keep one read in flight and only the newest requested position. A seek or
  // replacement cannot let an older decode paint over the new player.
  async function readWanted(){
    if(reading||disposed)return;reading=true;
    try{
      while(wanted&&!disposed){
        const request=wanted;let frame;
        while(!disposed&&request===wanted&&!view.releaseReplayFrames())await new Promise(resolve=>{const timer=setTimeout(()=>{wakeRead=null;resolve();},16);wakeRead=()=>{clearTimeout(timer);wakeRead=null;resolve();};});
        if(disposed)return;if(request!==wanted)continue;
        reader.releaseExcept(index);
        try{frame=await reader.get(request.index);}catch(error){if(disposed)return;if(request.version!==version)continue;throw error;}
        if(disposed)return;if(request.version!==version)continue;
        // Seeking rebuilds the entire cast history without replaying old FX.
        // Positions remain the last recorded frame; the event clock can land
        // between two compressed snapshots.
        const rebuild=index<0&&frame.abilityRevision>=5;
        const from=index>=0?consumed:rebuild?-1:ticks[request.index];
        consumed=rebuild?request.tick:frame.tick;
        view.update({...frame,skipEndAnimation:frame.skipEndAnimation||rebuild&&frame.done,readoutTick:consumed,events:events.filter(e=>e.tick>from&&e.tick<=consumed)});
        index=request.index;if(wanted===request)wanted=null;started=true;settleReady(true);
      }
    }catch(error){
      cleanup();root.querySelector('h2').textContent='원본 재생 불가';root.querySelector('.sf-note').textContent=error.message;
      canvas.hidden=true;root.querySelector('.replay-controls').hidden=true;
    }finally{reading=false;}
  }
  function show(){
    let lo=0,hi=ticks.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(ticks[mid]<=tick)lo=mid;else hi=mid-1;}
    if(lo!==index&&(!wanted||wanted.index!==lo||wanted.version!==version)){wanted={index:lo,version,tick:Math.floor(tick)};void readWanted();}
    range.value=tick;clock.textContent=`${(tick/60).toFixed(1)} / ${(end/60).toFixed(1)}초`;
  }
  function loop(now){if(disposed)return;const delta=Math.min(100,now-last);last=now;if(started&&!paused)tick=Math.min(end,tick+delta*.06*speed);show();if(tick>=end){paused=true;toggle.textContent='다시 재생';}raf=requestAnimationFrame(loop);}
  toggle.onclick=()=>{if(tick>=end){tick=start;resetView();}paused=!paused;toggle.textContent=paused?'재생':'일시정지';};
  root.querySelector('[data-replay-speed]').onchange=e=>{speed=Number(e.target.value);view.setOptions({playbackRate:speed});};
  range.oninput=()=>{tick=Number(range.value);resetView();show();};
  root.querySelector('[data-replay-last]').onclick=()=>{tick=Math.max(start,end-240);paused=false;toggle.textContent='일시정지';resetView();show();};
  const detail=root.querySelector('[data-replay-events]');
  const builds=record.snapshot?.frozenBuilds??[];
  const participant=id=>builds.find(b=>b.id===id)?.name||id||'전장';
  const seen=new Set(),ledger=[];
  for(const e of events){
    const time=(e.tick/60).toFixed(2)+'초',source=participant(e.sourceId||e.source);
    const cast=resolveCast(e,builds);
    if(cast){
      const key=castIdentity(e,builds);
      if(!seen.has(key))ledger.push([time,source,cast.name+'!'].join(' · '));
      seen.add(key);
    }
    if(!['hit','part-hit','block','heal','ko'].includes(e.type))continue;
    const block=e.type==='block',target=participant(e.targetId||e.target);
    const title=block?({absorb:'흡수',evade:'회피'}[e.kind]||'방어'):
      e.type==='heal'?'회복':e.type==='part-hit'?'부품':attackName(e,builds);
    const value=digits(block?e.blocked:e.type==='heal'?e.healing:e.damage);
    const amount=!value||e.type==='ko'?'':block?value:e.type==='heal'?'+'+value:'피해 '+value;
    const ids=e.type==='heal'?source:block?target+' → '+source:source+' → '+target;
    ledger.push([time,title,ids,amount].filter(Boolean).join(' · '));
  }
  detail.textContent=ledger.join('\n')||'피해·방어 사건 없음';
  const onClose=()=>{if(!dialog.open)cleanup();};
  const cleanup=()=>{if(disposed)return;disposed=true;version++;wanted=null;wakeRead?.();reader.close();cancelAnimationFrame(raf);view.destroy();settleReady(false);dialog.removeEventListener('close',onClose);if(active.get(dialog)===cleanup)active.delete(dialog);};
  active.set(dialog,cleanup);dialog.addEventListener('close',onClose);show();raf=requestAnimationFrame(loop);
  cleanup.ready=ready;
  return cleanup;
}
export async function openReplay(dialog,record,options={}){
  const token=begin(dialog),current=()=>generations.get(dialog)===token;
  let reader,transferred=false;
  const canceled=()=>{if(!dialog.open&&current()){reader?.close();begin(dialog);}};
  dialog.addEventListener('close',canceled);
  try{
    active.get(dialog)?.();
    const loading=prepare(dialog,'원본 기록 읽는 중','보존된 경기 기록을 읽고 있어요.');loading.querySelector('canvas').hidden=true;loading.querySelector('.replay-controls').hidden=true;
    if(record.unavailableReason)throw new Error(record.unavailableReason);
    reader=createReplayFrameReader(record,{allowLocalPractice:options.allowLocalPractice===true});
    pendingReaders.set(dialog,reader);
    if(record.finalHash&&crypto.subtle){
      const final=await reader.get(reader.length-1);
      if(!current())return;
      const data=JSON.stringify({frame:final,events:record.events,outcome:final.outcome??undefined});
      const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data)))].map(n=>n.toString(16).padStart(2,'0')).join('');
      if(hash!==record.finalHash)throw new Error('경기 기록 무결성 검사에 실패했습니다. 다른 시뮬레이션을 원본으로 표시하지 않습니다.');
    }
    if(!current())return;
    const clip=options.highlightId?record.summary?.highlights?.find(h=>h.id===options.highlightId):null;
    if(options.highlightId&&!clip)throw new Error('보존된 원본 하이라이트 구간이 없습니다.');
    const lineup=(record.snapshot?.frozenBuilds||[]).filter(b=>b.ballName)
      .map(b=>'<span>'+esc(b.name)+' · Lv.'+displayLevelText(b)+' '+esc(b.ballName)+'</span>').join('');
    const ranks=(lineup?'<div class="replay-lineup">'+lineup+'</div>':'')+(record.summary?.players||[]).filter(p=>rankChangeText(p)).map(p=>`<p data-record-rank>${esc(record.summary.participants?.find(x=>x.id===p.id)?.name||'참가자')} · ${esc(rankChangeText(p))}</p>`).join('');
    const team=record.team;
    const won=record.summary?.winnerTeamId;
    const winners=won?record.summary.participants.filter(p=>p.teamId===won).map(p=>esc(p.name)).join(' × '):'';
    const score=team?.kind==='cup'||won&&!team?'<p class="bw-replay-score">'+
      (team?'듀오 토너먼트 · '+esc(team.order)+'경기':'듀오 리그')+' · '+winners+' 승리</p>':team?'<p class="bw-replay-score">흑백 팀 결정전 · '+esc(team.order)+'경기 · '+(team.winnerTeam==='black'?'흑팀':'백팀')+
      ' 승리 +'+esc(team.points)+'점 · 흑 '+esc(team.score.black)+' : '+esc(team.score.white)+' 백</p>':'';
    const root=prepare(dialog,clip?'원본 하이라이트 · '+clip.label:record.practice?'연습 기록':'최근 경기 · 원본 기록 재생',record.practice?'시드 '+record.snapshot.seed:'서버가 보존한 상태와 사건을 재생합니다. 재추첨·승점·강화권 지급은 없습니다.',score+ranks);
    root.querySelector('[data-replay-status]').textContent=won?(record.summary.comeback?'혼자서 역전!':record.summary.reason==='decision_time'?'시간 판정':'듀오 승리'):record.summary?.draw?'무승부':matchMoment(record.summary,undefined,digits).scene||'확정 결과';
    // Keep final statistics separate from the sampled combat HUD. Seeking or
    // restarting must never infer or recalculate a missing historical stat.
    const chart=record.summary?.damageChart??options.damageChart;
    if(!clip&&chart?.some(row=>row.moments))root.insertAdjacentHTML('beforeend',
      '<details class="replay324"><summary>경기 결과와 활약</summary>'+
      damageBars(chart,options.playerId??(record.practice?'practice-me':undefined))+'</details>');
    pendingReaders.delete(dialog);const stop=playback(dialog,root,record,{...options,clip},reader);transferred=true;await stop.ready;
  }catch(e){if(!current())return;const root=prepare(dialog,'원본 재생 불가',e.message);root.querySelector('canvas').hidden=true;root.querySelector('.replay-controls').hidden=true;}
  finally{if(!transferred)reader?.close();if(pendingReaders.get(dialog)===reader)pendingReaders.delete(dialog);dialog.removeEventListener('close',canceled);}
}
export function simulateRecord(builds,{seed=261126,ticks=2400,prepareState}={}){
  const arena=createArena(structuredClone(builds),{mode:'duel',seed,id:`lab-${seed}`,outcomePolicy:'ranking'});
  prepareState?.(arena);
  const frames=[arenaSnapshot(arena)],events=[];let seq=0;
  while(!arena.done&&arena.tick<ticks){stepArena(arena);for(const e of arena.events)if(e.seq>seq){events.push(structuredClone(e));seq=e.seq;}if(arena.tick%3===0)frames.push(arenaSnapshot(arena));}
  if(frames.at(-1).tick!==arena.tick)frames.push(arenaSnapshot(arena));
  for(const f of frames)f.events=[];
  return {frames,events,snapshot:{...(builds[0]?.rulesetId===SIGNATURE_RULESET?SIGNATURE_META:{}),frozenBuilds:structuredClone(builds),seed},summary:{reason:arena.reason,results:arena.results},practice:true};
}
export async function openDemo(dialog,ballId,options={}){
  const ball=getBall(ballId);if(!ball)return;
  begin(dialog);
  const b={id:'demo',name:ball.name,ballId:ball.id,classId:ball.classId,level:20-ball.tier,element:ball.element,path:ball.path,traitId:null};
  const arena=createDemoArena(b,{awakening:Boolean(options.awakening)});const demoTicks=options.awakening?600:360;arena.limitTicks=demoTicks;const frames=[arenaSnapshot(arena)],events=[];let seq=0;
  while(!arena.done&&arena.tick<demoTicks){stepArena(arena);for(const e of arena.events)if(e.seq>seq){events.push(structuredClone(e));seq=e.seq;}if(arena.tick%3===0)frames.push(arenaSnapshot(arena));}
  if(frames.at(-1).tick!==arena.tick)frames.push(arenaSnapshot(arena));
  for(const f of frames)f.events=[];
  const record={frames,events,practice:true};
  const root=prepare(dialog,(options.awakening?'10초 영역 각성 시연 · ':'6초 능력 시연 · ')+ball.name,'같은 전투 규칙으로 상대와 시작 위치·첫 준비시간을 배치한 시연입니다. 평소 발동 시간이나 승률을 보장하지 않습니다.');
  const profile=options.awakening?DOMAINS[b.classId]:CLASSES[b.classId];
  root.querySelector('[data-replay-status]').textContent=(options.awakening?profile?.['grade'+(21-ball.tier)]:profile?.trigger||'')+' · 준비한 상황: '+arena.demo.setup.join(', ')+' · 대응법: '+(profile?.counterplay||profile?.weakness||'');
  await playback(dialog,root,record,{...options,allowLocalPractice:true}).ready;
}
export function openComparison(dialog,record,build,playerId,options={}){
  if(record.snapshot?.rulesetId===SIGNATURE_RULESET&&record.snapshot.abilityRevision!==SIGNATURE_META.abilityRevision)
    throw new Error('이전 버전 경기는 원본 기록 재생만 가능합니다.');
  const opponent=record.snapshot?.frozenBuilds?.find(p=>p.id!==playerId);
  if(!opponent)throw new Error('마지막 상대의 출전 스냅샷이 없습니다.');
  begin(dialog);
  const original=structuredClone(build),signature=original.rulesetId===SIGNATURE_RULESET,choices=!signature&&original.level>=10?compatibleTraits(original):[];
  const root=prepare(dialog,'비경쟁 · 마지막 상대 비교 연습','상대는 지난 경기의 저장 빌드입니다. 같은 시드라도 빌드 변경은 전투를 바꾸며 다음 경기 승률을 예측하지 않습니다.',`<div class="lab-config">${signature?'':`<label>연습 전용 특성<select data-lab-trait><option value="">특성 없음</option>${choices.map(t=>`<option value="${esc(t.id)}" ${t.id===original.traitId?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label>`}<label>재현 시드<input type="number" data-lab-seed min="0" max="4294967295" value="${record.snapshot.seed}" step="1"></label><button type="button" class="sf-button sf-primary" data-lab-run>이 조합으로 연습</button></div>`);
  let stop;
  function run(){
    const seed=Number(root.querySelector('[data-lab-seed]').value);if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)return;
    stop?.();const copy={...structuredClone(original),id:playerId,traitId:root.querySelector('[data-lab-trait]')?.value||null};
    const trial=simulateRecord([copy,structuredClone(opponent)],{seed});
    stop=playback(dialog,root,trial,{...options,allowLocalPractice:true});
    root.querySelector('[data-replay-status]').textContent='연습 결과 · '+(trial.summary.results?.map(x=>`${x.name||x.id} ${x.rank}위`).join(' / ')||trial.summary.reason||'종료')+' · 실제 보관 공과 레이팅은 변경되지 않았습니다.';
  }
  root.querySelector('[data-lab-run]').onclick=run;run();
}
export function closeLab(dialog){begin(dialog);active.get(dialog)?.();if(dialog.open)dialog.close();}

export function openDomainDuel(dialog,ballId,options={}){
  const selected=getBall(ballId);if(!selected)return;
  begin(dialog);
  const choices=BALL_CATALOG.filter(b=>b.tier===selected.tier),initial=choices.find(b=>b.classId!==selected.classId)||selected;
  const root=prepare(dialog,'영역 대결 체험','자연 시작과 게이지를 미리 채운 시연을 구분합니다. 보관 공·강화권·랭킹은 바뀌지 않아요.',`<div class="lab-config"><label>상대 공<select data-domain-opponent>${choices.map(b=>`<option value="${b.id}" ${b.id===initial.id?'selected':''}>${esc(b.profileName||b.name)}</option>`).join('')}</select></label><label>시작 방식<select data-domain-setup><option value="prepared">양쪽 영역 준비 시연</option><option value="natural">자연 시작</option></select></label><label>재현 시드<input data-domain-seed type="number" min="0" max="4294967295" value="240001"></label><button class="sf-button sf-primary" data-domain-run>대결 체험</button></div>`);
  let stop;
  const run=()=>{
    const seed=Number(root.querySelector('[data-domain-seed]').value);if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)return;
    stop?.();const prepared=root.querySelector('[data-domain-setup]').value==='prepared',other=getBall(root.querySelector('[data-domain-opponent]').value);
    const builds=[selected,other].map((b,i)=>({id:'domain-demo-'+i,name:b.profileName||b.name,classId:b.classId,ballId:b.id,level:b.level,path:b.path,element:b.element,traitId:compatibleTraits(b.classId)[0]?.id??null}));
    const record=simulateRecord(builds,{seed,prepareState:prepared?a=>prepareDomainDemo(a,{both:true}):undefined});
    stop=playback(dialog,root,record,{...options,allowLocalPractice:true});root.querySelector('[data-replay-status]').textContent=(prepared?'준비 시연 · 양쪽 게이지를 미리 충전':'자연 시작 · 생존 시간과 실제 행동으로 충전')+' · Lv.'+(21-selected.tier);
  };
  root.querySelector('[data-domain-run]').onclick=run;run();
}

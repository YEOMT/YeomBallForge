import {createReplayFrameReader} from './packages/replay/frame-codec.js';
import {SIGNATURE_CLASSES} from './packages/content/signature-v3.js';
import {htmlEsc as esc} from './ball-ui.js';

const labels={cup:'개인 토너먼트',duoCup:'듀오 토너먼트',blackWhite:'흑백팀전',league:'개인 리그',duo:'듀오 리그'};
function mode(c){
  if(!c.final)return labels[c.mode];
  return c.mode==='blackWhite'?'흑백 대장전':c.mode==='cup'?'개인 결승':'듀오 결승';
}
export function showSettings(cfg){
  if(!cfg.showreel)return '';
  const select=(k,label,items)=>'<label>'+label+'<select name="'+k+'">'+
    Object.entries(items).map(([id,text])=>'<option value="'+id+'"'+(cfg[k]===id?' selected':'')+'>'+text+'</option>').join('')+'</select></label>';
  return select('showreel','명장면',{off:'끄기',best1:'베스트 1',top3:'TOP 3'})+
    select('showScope','공개 범위',{finals:'결선만',allOfficial:'공식전 전체'});
}
export function showNotice(cfg){
  return cfg.showreel&&cfg.showreel!=='off'?'<span class="reel-notice">'+
    (cfg.showScope==='finals'?'결선':'공식전')+' 명장면 공개</span>':'';
}
function card(c,teacher){
  const actors=c.publicActors.map(p=>esc(p.name)+' · '+esc(SIGNATURE_CLASSES[p.classId]?.n[0]??'')).join(' / ');
  return '<article data-card="'+c.rank+'"><strong>'+c.rank+'</strong><div><small>'+mode(c)+
    ' · '+(c.focusTick/60).toFixed(1)+'초</small><h4>'+esc(c.title)+'</h4><p>'+actors+'</p></div>'+
    (c.available?'<button class="sf-button" type="button" data-moment="'+c.rank+'">'+(teacher?'다시 보기':'보기')+'</button>':'')+'</article>';
}
export function momentList(room,teacher){
  const cards=room.results?.moments;
  if(!cards?.length)return '';
  return '<section class="sf-panel show324"><header><h3>오늘의 명장면</h3><small>BEST '+cards.length+
    '</small></header><div data-scene hidden></div><div data-cards>'+cards.map(c=>card(c,teacher)).join('')+'</div></section>';
}

function playback(s,el,queue,auto){
  const scene=el.querySelector('[data-scene]'),list=el.querySelector('[data-cards]');
  let reader,view,timer,raf,n=0,finished=false;
  const release=()=>{
    n++;clearTimeout(timer);cancelAnimationFrame(raf);reader?.close();view?.destroy();
    reader=view=null;s.connection.cancelMoment?.();
  };
  function close(){
    if(finished)return;
    finished=true;release();clearTimeout(limit);scene.hidden=true;list.hidden=false;scene.replaceChildren();
    if(s.reelStop===close)s.reelStop=null;
  }
  const limit=setTimeout(close,auto?20000:9500);
  s.reelStop=close;
  function next(){
    if(finished)return;
    if(!queue.length)return close();
    release();
    const current=n,c=queue.shift();
    scene.hidden=false;list.hidden=true;
    scene.innerHTML=card({...c,available:false})+
      '<div class="show-stage"><canvas hidden></canvas><p role="status">장면 준비 중</p><progress max="1" value="0"></progress></div>'+
      '<footer>'+(queue.length?'<button type="button" class="sf-button sf-primary" data-next>다음 장면</button>':'')+
      '<button type="button" class="sf-button" data-end>'+(s.teacher?'시상 바로 보기':'닫기')+'</button></footer>';
    scene.querySelector('[data-end]').onclick=close;
    const skip=scene.querySelector('[data-next]');if(skip)skip.onclick=next;
    const canvas=scene.querySelector('canvas'),status=scene.querySelector('[role=status]');
    const bar=scene.querySelector('progress');
    function fallback(){
      if(n!==current)return;
      release();canvas.hidden=true;status.hidden=false;status.textContent='장면 기록만 표시';
      timer=setTimeout(next,1350);
    }
    if(!c.available)return fallback();
    timer=setTimeout(fallback,auto?1400:3000);
    async function launch(){
      const [record,{ArenaView}]=await Promise.all([s.connection.request('momentReplay',{clipId:c.clipId}),import('./arena.js')]);
      if(n!==current)return;
      const {fromTick,toTick}=c;
      if(record.matchId!==c.clipId||record.fromTick!==fromTick||record.toTick!==toTick||toTick-fromTick>360)return fallback();
      reader=createReplayFrameReader(record);
      const ticks=reader.ticks;
      // Leave the last frame (often the KO) on screen before the 6s hard
      // cut. Without this margin a timeout can win the race with the last RAF.
      const span=toTick-fromTick;
      const rate=span/Math.max(1,Math.min(span/.06,5450));
      let prev=fromTick-1,index=-1,start;
      const loop=async now=>{
        if(n!==current)return;
        try{
          const tick=start==null?fromTick:Math.min(toTick,fromTick+Math.floor((now-start)*rate));
          let i=Math.max(index,0);
          while(i+1<ticks.length&&ticks[i+1]<=tick)i++;
          if(index!==i&&(!view||view.releaseReplayFrames())){
            reader.releaseExcept(index);
            const frame=await reader.get(i);
            if(n!==current)return;
            if(!view){
              clearTimeout(timer);status.hidden=true;canvas.hidden=false;
              view=new ArenaView(canvas,{...s.options,replay:true,replayFrameLimit:2,sound:false});
              start=performance.now();
              timer=setTimeout(next,Math.min(6000,span/.06+350));
            }
            const end=i===ticks.length-1?toTick:Math.max(fromTick,frame.tick);
            view.update({...frame,readoutTick:end,skipEndAnimation:true,
              events:record.events.filter(e=>e.tick>prev&&e.tick<=end)});
            index=i;prev=end;
          }
          bar.value=(tick-fromTick)/Math.max(1,toTick-fromTick);
          if(index<ticks.length-1||tick<toTick)raf=requestAnimationFrame(loop);
        }catch{fallback();}
      };
      raf=requestAnimationFrame(loop);
    }
    launch().catch(fallback);
  }
  next();
}

// Keep playback independent from the result render loop and from teacher
// commands. A restored tab must not start the automatic sequence twice.
export function mountReel(s){
  const el=s.root.querySelector('.show324');
  if(el&&el===s.reelElement&&s.room.phase==='RESULTS'&&!s.ended&&!s.locked)return;
  s.reelStop?.();s.reelElement=null;
  if(!el||s.ended||s.locked||s.room.phase!=='RESULTS')return;
  s.reelElement=el;
  const cards=s.room.results.moments;
  for(const b of el.querySelectorAll('[data-moment]'))b.onclick=()=>{
    const c=cards.find(c=>c.rank===Number(b.dataset.moment));
    if(c){s.reelStop?.();playback(s,el,[c],false);}
  };
  if(!s.teacher||s.reelPlayed===s.room.runId)return;
  const key='bf.reel.last';
  s.reelPlayed=s.room.runId;
  try{if(sessionStorage.getItem(key)===s.room.runId)return;sessionStorage.setItem(key,s.room.runId);}catch{}
  if(s.options.reduced||s.options.low||navigator.connection?.saveData||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
  playback(s,el,[...cards].reverse(),true);
  el.scrollIntoView({block:'nearest'});
}

import {drawLastPick} from './last-pick-hud.js';
import {duoHud} from './duo-canvas.js';
import {displayLevelText} from './packages/content/economy.js';
import {signatureLabel,loadoutLabel,combatName} from './signature-battle.js';
import {bestNotice} from './signature-feedback.js';
import {paintCore} from './painted-core.js';
import {status315,status317} from './parts315.js';
import {boardHeight,score323,loss323} from './score323.js';
import {status321} from './parts321.js';
import {digits,themeFor} from './clarity-themes.js';
import {ELEMENTS,CLASSES} from './packages/content/classes.js';
import {TRAITS} from './packages/content/traits.js';
import {healthGeometry} from './combat-feedback.js';
import {drawHealthImpact,strongestHealthCue} from './impact-hud.js';
export {healthGeometry} from './combat-feedback.js';
export {drawBattleOverlay,battleVerdict} from './impact-hud.js';
const statusNames={frost:'감속',poison:'중독',burn:'화상',rage:'분노','time-stop':'시간 정지',burrow:'잠행',exposed:'빈틈'};
const stateNames={locked:'Lv.18 해금',charging:'충전 중',ready:'발동 준비',warning:'영역 전개',active:'발동 중',spent:'사용 완료',cancelled:'발동 취소'};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const hudHeight=(w,frame)=>boardHeight(frame)+baseHudHeight(w,frame);
const baseHudHeight=(w,frame)=>frame?.mode==='duo'?(w<540?84:106):frame?.mode==='rumble'||frame?.balls?.length!==2?(w<540?152:156):(w<540?97:110);
const textCache=new Map();
function fit(c,text,width){const key=c.font+'/'+width+'/'+text;if(textCache.has(key))return textCache.get(key);let shown=String(text);if(c.measureText(shown).width>width){while(shown.length&&c.measureText(shown+'…').width>width)shown=shown.slice(0,-1);shown+='…';}if(textCache.size>600)textCache.clear();textCache.set(key,shown);return shown;}
function label(c,text,x,y,width){c.fillText(fit(c,text,width),x,y);}
function supportLine(c,clarity,id,x,y,width,small){
  const shield=clarity.support.get(id+'/block'),heal=clarity.support.get(id+'/heal');
  const size=small?10:12;
  c.save();c.font='800 '+size+'px Consolas,monospace';
  let used=0;
  if(digits(heal?.sum,clarity.revision)){
    const text='+'+digits(heal.sum,clarity.revision);
    used=c.measureText(text).width+4;c.fillStyle='#62f2a4';
    c.fillText(text,x+width-used,y);
  }
  if(digits(shield?.sum,clarity.revision)){
    const text=digits(shield.sum,clarity.revision);
    used+=c.measureText(text).width+size+6;
    const left=x+width-used;
    c.fillStyle='#8ce8ff';
    c.beginPath();c.moveTo(left,y+1);c.lineTo(left+size-2,y+1);
    c.lineTo(left+size-2,y+size*.56);c.lineTo(left+size*.42,y+size);
    c.lineTo(left,y+size*.56);c.fill();c.fillText(text,left+size+1,y);
  }
  c.restore();return used;
}
export function drawCombatHud(c,f,w,h,now,trail,selected,options={}){
  const band=Math.min(boardHeight(f),h*.44);
  if(band)score323(c,f,w,h-band,band);
  h-=band;
  if(f.mode==='duo')return duoHud(c,f,w,h,now,trail,options,fit);
  const duel=f.mode!=='rumble'&&f.balls.length===2,small=w<540,pad=small?9:14,gap=duel?(small?32:64):0;
  c.fillStyle='#101c28';c.fillRect(0,0,w,h);c.fillStyle='#263c4b';c.fillRect(0,h-2,w,2);c.textBaseline='top';
  const focus=f.balls.find(b=>b.id===selected)||f.balls.find(b=>b.alive)||f.balls[0],list=duel?f.balls:[focus];
  const spectating=f.abilityRevision>=2&&!list.some(b=>b?.id===options.playerId);
  list.forEach((b,i)=>{
    if(!b)return;const width=duel?(w-pad*2-gap)/2:w-pad*2-(small?80:146),x=pad+i*(width+gap),right=duel&&i===1;
    const identity=combatName(b)||CLASSES[b.classId]?.name||'기본 공';
    const player=`${b.name} · Lv.${displayLevelText(b)}`;
    c.textAlign='left';c.fillStyle='#F2F7FF';c.font=`800 ${small?12:16}px "Segoe UI","Malgun Gothic",sans-serif`;
    // Canvas maxWidth preserves the full story name even inside a narrow replay.
    const clarity=options.clarity,marker=clarity?.markers.get(b.id),receipt=clarity?.receipts.get(b.id);
    const fallback=clarity?.fallback.get(b.id);
    if(clarity)c.fillStyle=themeFor(b.classId).color;
    // Keep the actual expression readable through collision flash, labels and hit stop.
    const polarity=f.abilityRevision>=21&&b.classId==='sig_polarity'&&b.four?.form;
    const portrait=polarity?(small?39:45):0;
    if(polarity){
      const r=small?16:19;
      c.save();
      c.strokeStyle=polarity==='attack'?'#ff7c36':'#53dfff';
      c.lineWidth=1.5;
      c.beginPath();c.arc(x+r+1,r+4,r+.5,0,2*Math.PI);c.stroke();
      paintCore(c,b,x+r+1,r+4,r);
      c.restore();
    }
    const badge=status321(c,b,f,x+width,small?12:16,width-portrait,small)||
      status317(c,b,f,x+width,small?12:16,width-portrait,small,options)||
      status315(c,b,f,x,small?3:5,width,small,options);
    if(badge>=0)c.fillText((marker?marker+' ':'')+(b.signature?identity:player),x+portrait,small?5:7,Math.max(24,width-badge-portrait));
    const element=ELEMENTS[b.element]||ELEMENTS.neutral;c.font=`600 ${small?10:12}px "Segoe UI","Malgun Gothic",sans-serif`;c.fillStyle='#B4C6DA';
    const support=clarity?supportLine(c,clarity,b.id,x,small?23:28,width,small):0;
    c.fillText(b.signature?player:`${element.icon} ${element.name} · ${identity}`,x+portrait,small?23:28,Math.max(32,width-support-portrait));
    if(b.signature)drawLastPick(c,b,player,x+portrait,small?23:28,width-support-portrait);
    const y=small?43:49,barH=small?19:22,hp=trail.value(b.id,b.hp,b.maxHp,now),g=healthGeometry(x,width,hp.blue,hp.red,right);
    c.fillStyle='#39414b';c.fillRect(x,y,width,barH);c.fillStyle='#ef4444';c.fillRect(g.redX,y,g.redWidth,barH);c.fillStyle='#2563eb';c.fillRect(g.blueX,y,g.blueWidth,barH);
    c.fillStyle='#73b8ff';c.fillRect(g.blueX,y,g.blueWidth,2);c.strokeStyle='#97bbcd66';c.lineWidth=1;c.strokeRect(x+.5,y+.5,width-1,barH-1);
    const cue=options.reduced?null:strongestHealthCue(options.events||[],b,now);
    drawHealthImpact(c,{x,y,width,height:barH,hp:b.hp,maxHp:b.maxHp,geometry:g,right,
      impact:cue?.strength||0,tier:cue?.tier||0,reduced:options.reduced,low:options.low});
    c.font=`700 ${small?11:13}px Consolas,monospace`;c.textAlign='center';c.lineWidth=3;c.strokeStyle='#12263b';const hpText=`${Math.ceil(Math.max(0,b.hp))} / ${Math.ceil(b.maxHp)}`;c.strokeText(hpText,x+width/2,y+4);c.fillStyle='#fff';c.fillText(hpText,x+width/2,y+4);c.textAlign='left';
    const evo=b.evolution,resource=b.resource||(b.hero&&Number.isFinite(b.hero.resource)?{name:b.hero.resourceName||'고유 자원',value:b.hero.resource,max:b.hero.resourceMax}:null),core=resource?`${resource.name||resource.kind||'고유 기믹'} ${Math.round(resource.value??resource.current??0)}/${resource.max??resource.cap??1}${resource.ready?' · 준비':''}`:b.charge?'차지 · 조준 고정':'기본 전투';
    const awakening=b.awakeningState,trait=TRAITS[b.traitId]?.name||'특성 없음';
    const remaining=awakening?.status==='active'?`${Math.max(0,((awakening.endsAt??awakening.endTick??0)-f.tick)/60).toFixed(1)}초`:awakening?.status==='charging'?`${Math.min(100,Math.round((awakening.gauge??0)*100))}%`:'';
    const notice=!clarity&&f.abilityRevision>=2&&b.signature&&!f.done&&bestNotice(options.events||[],b.id,now);
    const awText=b.signature?signatureLabel(b,f.tick,f.abilityRevision>=2):awakening&&b.level>=17?`${stateNames[awakening.status]||'각성'}${remaining?' '+remaining:''} · ${awakening.name||'영역 각성'}`:null;
    const states=(b.status||[]).map(key=>statusNames[key]||key);
    const shield=b.signature?.shield??b.shield?.value??b.shieldHp??null;
    const tactical=b.tacticResource;
    const status=loss323(b.cause)||states[0]||(shield>0?'방패 '+Math.ceil(shield):null);
    const action=b.signature&&awText?awText:(awakening?.status==='active'||awakening?.status==='warning')?awText:
      resource?.ready?core:evo?.active?'발동 · '+evo.name:evo?.ready?'준비 · '+evo.name:null;
    const secondary=awText||((resource||b.charge)?core:tactical?
      (tactical.name||trait)+' '+Math.round(tactical.value??tactical.current??0)+'/'+(tactical.max??tactical.cap??1):
      b.traitId?trait:null);
    const call=notice&&!awText?.includes('준비')?notice.text:null;
    const info=(call?[call,status]:[status,action||secondary||identity]).filter(Boolean).join(' · ');
    c.font=`700 ${small?11:13}px "Segoe UI","Malgun Gothic",sans-serif`;
    c.fillStyle=call?notice.priority>=4?'#ffbf71':'#92f5d7':action?'#ffe397':status?'#ffc899':'#c9daed';
    if(receipt||fallback){
      c.fillStyle=themeFor(b.classId).color;
      c.font='800 '+(small?12:15)+'px "Malgun Gothic",system-ui,sans-serif';
      c.fillText(receipt?.text??fallback,x,y+barH+3,width);
    }else label(c,info,x,y+barH+4,width);
    if(fallback&&receipt){
      c.font='800 '+(small?10:12)+'px "Malgun Gothic",system-ui,sans-serif';
      c.fillText(fallback,x,small?80:92,width);
    }else if(spectating&&b.signature){
      c.fillStyle='#adc7dd';
      c.font=`600 ${small?10:11}px "Segoe UI","Malgun Gothic",sans-serif`;
      c.fillText(loadoutLabel(b,width),x,small?80:92,width);
    }
    const progress=resource?clamp((resource.value??resource.current??0)/(resource.max||resource.cap||1),0,1):
      evo?.max?clamp(evo.value/evo.max,0,1):0;
    if(progress>0&&!['sig_pure_basic','sig_rebound'].includes(b.classId)&&!(spectating&&b.signature)){
      c.fillStyle='#334155';c.fillRect(x,y+barH+24,width,3);
      c.fillStyle=action?'#ffdc73':'#66d3c8';c.fillRect(x+(right?1-progress:0)*width,y+barH+24,width*progress,3);
    }
  });
  const finish=f.outcome?.reason==='golden_goal'?'3골':f.outcome?.reason==='ko'?'KO':'판정';
  const remaining=Math.max(0,Math.ceil(((f.limitTicks??2400)-f.tick)/60)),seconds=String(remaining).padStart(2,'0');
  if(duel&&!small){c.textAlign='center';c.fillStyle=f.burning?'#ffba77':'#e4ebec';c.font=`800 ${f.burning?25:21}px Consolas,monospace`;c.fillText(f.done?finish:seconds,w/2,44);c.font='9px "Segoe UI",sans-serif';c.fillStyle=f.burning?'#ffba77':'#8298a6';if(!f.done)c.fillText('남은 초',w/2,73);}
  else if(duel){c.textAlign='center';c.font='800 13px Consolas,monospace';c.fillStyle=f.burning?'#ffba77':'#d7e4e9';c.fillText(f.done?finish:seconds,w/2,9);}
  else{c.textAlign='right';c.fillStyle='#e7f3ff';c.font=`700 ${small?11:15}px "Segoe UI",sans-serif`;c.fillText(`생존 ${f.balls.filter(b=>b.alive).length}/${f.balls.length}`,w-pad,13);c.font='11px Consolas,monospace';c.fillText(f.done?'END':seconds+'s',w-pad,38);c.font='10px "Segoe UI",sans-serif';c.fillStyle='#9fb4c3';c.fillText('공 선택',w-pad,62);}
}

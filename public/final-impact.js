// Presentation only. The server frame, its winner and all replay data are immutable.
import {battleVerdict} from './impact-hud.js';
import {damageStyle} from './combat-feedback.js';
import {hasDuelResult, FINISH_MS as VICTORY_AT, VICTORY_MS as VICTORY_HOLD} from './end-presentation.js';
export {VICTORY_AT, VICTORY_HOLD};

const TAU=Math.PI*2;
const unit=n=>Math.max(0,Math.min(1,n));
const smooth=n=>{const t=unit(n);return t*t*(3-2*t);};
const ease=n=>1-(1-unit(n))**3;
const mix=(a,b,u)=>a+(b-a)*u;
const mountedKinds=new Set(['mace','trinity','blade','thorn','electrode','shield','crystal','saw']);
const response={
  fire:'flame',nature:'organic',earth:'rubble',water:'ice',crystal:'glass',
  space:'void',lightning:'electric',summon:'echo',slash:'part',energy:'glass',bounce:'pop'
};

function mounts(frame,previous,ball){
  // Defeated balls lose their live attachments in the final snapshot.
  // Restore only the cosmetic offsets, never a projectile or its hitbox.
  for(const f of [frame,previous]){
    if(f?.id!==frame.id)continue;
    const owner=f.balls.find(b=>b.id===ball.id);
    if(!owner)continue;
    const attached=(f.objects||[]).filter(o=>o.ownerId===ball.id&&mountedKinds.has(o.kind)&&
      (o.id===ball.id+'/shield'||o.id?.startsWith?.(ball.id+'/w')));
    if(attached.length)return attached.slice(0,4).map(o=>({...o,x:o.x-owner.x,y:o.y-owner.y}));
  }
  return [];
}

// No Math.random, timers, wall-clock seeds or writes to simulation state.
function fragmentPlan(frame,loser){
  let state=2166136261;
  for(const ch of [loser.classId,frame.tick,loser.x,loser.y].join('/'))
    state=Math.imul(state^ch.charCodeAt(0),16777619)>>>0;
  function rand(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
  const hit=frame.events?.findLast(e=>e.type==='hit'&&e.targetId===loser.id&&e.damage>0);
  return Array.from({length:84},(_,i)=>{
    const angle=i*2.39996, speed=.85+rand()*2.2;
    return {angle,x:Math.cos(angle)*speed+(hit?.nx||0)*.55,y:Math.sin(angle)*speed+(hit?.ny||0)*.55-.65,
      size:.04+rand()*.09,spin:(i%2?-1:1)*(1+rand()*4),delay:rand()*.16};
  });
}

export function startFinish(frame,previous,now){
  if(!hasDuelResult(frame))return null;
  const verdict=battleVerdict(frame);
  if(!verdict)return null;
  const winner=frame.balls.find(b=>b.id===frame.outcome.winnerId);
  const loser=frame.balls.find(b=>b.id!==frame.outcome.winnerId);
  if(!winner||!loser)return null;
  const shatter=frame.outcome.reason!=='decision_time'&&loser.hp===0;
  const style=damageStyle({},loser);
  return {
    id:frame.id,tick:frame.tick,start:now,verdict,winner,loser,shatter,style,
    winnerParts:mounts(frame,previous,winner),loserParts:mounts(frame,previous,loser),
    fragments:shatter?fragmentPlan(frame,loser):[],
    cues:[...(shatter?[[345,response[style.theme]||'crack']]:[]),
      [1350,'victory-low'],[1485,'victory-mid'],[1620,'victory-high']],nextCue:0
  };
}

export function advanceFinish(fin,now,options={},emit){
  const age=Math.max(0,Math.min(VICTORY_AT+VICTORY_HOLD,now-fin.start));
  // Drop stale sounds even if playback resumes from a background tab.
  while(fin.nextCue<fin.cues.length&&fin.cues[fin.nextCue][0]<=age){
    const [at,material]=fin.cues[fin.nextCue++];
    if(age-at<125&&options.sound&&emit)emit({
      type:'finish-cue',kind:material,eventId:'finish/'+fin.tick+'/'+at,matchId:fin.id,
      seq:2,x:at<500?fin.loser.x:undefined
    });
  }
  const move=options.reduced?Number(age>=1100):smooth((age-1030)/470);
  return {age,move,reveal:options.reduced?move:smooth((age-1270)/230)};
}

function circle(c,r,fill,stroke,width=1){
  c.beginPath();c.arc(0,0,r,0,TAU);
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
}
function cracks(c,r,progress){
  c.save();c.scale(r*progress,r*progress);c.lineJoin='round';c.beginPath();
  for(let i=0;i<7;i++){
    c.moveTo(0,0);c.lineTo(.22,-.09);c.lineTo(.47,.11);c.lineTo(.72,-.05);c.lineTo(1,.02);
    if(i%2===0){c.moveTo(.47,.11);c.lineTo(.53,.23);c.lineTo(.82,.31);}
    c.rotate(TAU/7);
  }
  c.strokeStyle='#17273e';c.lineWidth=.116;c.stroke();
  c.strokeStyle='#fff6d4';c.lineWidth=.055;c.stroke();c.restore();
}

function drawLoser(c,fin,time,options,render){
  const {loser:b,shatter,style,fragments,loserParts}=fin;
  const {age}=time;
  if(age>=1100)return;
  c.save();c.translate(b.x,b.y);
  const r=b.r;
  if(!shatter||options.reduced){
    const alpha=1-smooth((age-(shatter?145:460))/(shatter?335:550));
    c.globalAlpha=alpha;
    render.ball(b);
    if(!shatter)circle(c,r,'rgba(218,227,236,.57)');
    for(const o of loserParts)render.part(o,b);
    c.restore();return;
  }
  // Freeze, split, then travel. All distances below are relative to the victim.
  const growth=smooth((age-120)/225);
  if(age<345){
    render.ball(b);
    if(growth>0)cracks(c,r,growth);
  }
  const dt=unit((age-345)/755);
  if(dt<.72){
    for(const [i,o] of loserParts.entries()){
      const p=fragments[i+3];
      c.save();c.globalAlpha=1-smooth((dt-.31)/.4);
      c.translate(o.x+r*p.x*dt,o.y+r*(p.y*dt+1.6*dt*dt));
      c.rotate(p.spin*dt);
      if(dt===0)c.translate(-o.x,-o.y);
      render.part(dt===0?o:{...o,x:0,y:0},b,dt>0);
      c.restore();
    }
  }
  if(age>=345){
    // Real sprite fragments, each one cut from a sector of the defeated ball.
    const count=options.low?6:11;
    const sink=style.theme==='space';
    for(let i=0;i<count&&dt<.71;i++){
      const p=fragments[i],a=i*TAU/count,dir=a+Math.PI/count,u=unit(dt/.71);
      const travel=(sink?-1:1)*r*ease(u)*(.53+p.size*6);
      const size=1-smooth((u-.16-p.delay)/.71);
      if(size<=0)continue;
      c.save();
      c.translate(Math.cos(dir)*travel+r*p.x*u*.4,Math.sin(dir)*travel+r*(p.y*u*.49+u*u*.89));
      c.rotate(p.spin*u*.63);c.scale(size,size);
      c.beginPath();c.moveTo(0,0);c.arc(0,0,r*1.11,a,a+TAU/count);c.closePath();
      c.clip();render.orb(b);c.restore();
    }
    // Distinct material tails: leaf flakes, embers, crystal slivers and grit.
    const ink=style.color,particles=options.low?20:fragments.length;
    for(let i=0;i<particles;i++){
      const p=fragments[i],u=unit((dt-p.delay)/(1-p.delay));
      if(!u)continue;
      const s=r*p.size*(1-u*u);
      const flame=style.theme==='fire',leaf=style.theme==='nature';
      const reach=sink?1.35*(1-u):.22+ease(u);
      const dx=r*p.x*reach,dy=r*(p.y*reach+(flame?-1.5:1.3)*u*u);
      c.save();c.translate(dx,dy);c.rotate(p.angle+p.spin*u);c.globalAlpha=1-smooth((u-.42)/.58);
      c.fillStyle=i%4===0?'#253750':i%4===1?ink:style.accent;
      if(options.low||i>24)c.fillRect(-s*.5,-s*.5,s,s);
      else{
        c.beginPath();c.moveTo(-s*1.7,0);
        if(leaf){c.quadraticCurveTo(0,-2*s,2*s,0);c.quadraticCurveTo(0,2*s,-1.7*s,0);}
        else{c.lineTo(s*.3,-s);c.lineTo((flame||style.theme==='water'?3:1.5)*s,0);c.lineTo(s*.47,s*.87);}
        c.closePath();c.fill();
      }
      c.restore();
    }
  }
  c.restore();
}

export function drawFinishWorld(c,frame,fin,time,options,render){
  const {winner:b,winnerParts}=fin,{move,age}=time;
  drawLoser(c,fin,time,options,render);
  const t=Math.max(0,age-VICTORY_AT)*.001;
  const float=options.reduced?0:Math.sin(t*3.4)*frame.height*.009;
  const x=mix(b.x,frame.width*.5,move),y=mix(b.y,frame.height*.61+float,move);
  const zoom=mix(1,Math.min(1.52,frame.height*.112/b.r),move);
  const r=b.r*zoom,accent=damageStyle({},b).accent;
  c.save();c.translate(x,y);
  if(move>0){
    c.save();c.globalAlpha=move;
    circle(c,r*1.66,accent+'16',accent,.55);
    circle(c,r*1.83,null,accent+'98',.37);
    c.save();c.translate(0,r*1.49);c.scale(1,.17);circle(c,r*.88,'#13264025');c.restore();
    if(!options.low&&!options.reduced){
      for(let i=0;i<13;i++){
        const a=TAU*i/13+t*.10,p=.55+Math.sin(i*2.5+t*4)*.41;
        c.save();c.translate(Math.cos(a)*r*2.08,Math.sin(a)*r*1.69);
        c.rotate(Math.PI*.25);c.scale(p,p);c.fillStyle=i%3?accent:'#eba429';
        c.fillRect(-1,-1,2,2);c.restore();
      }
    }
    c.restore();
  }
  c.scale(zoom,zoom);
  for(const o of winnerParts){
    c.save();c.rotate(options.reduced?0:Math.sin(t*2.3)*.19);
    render.part(o,b);c.restore();
  }
  render.ball(b);c.restore();
  return {x,y,r};
}

export function drawFinishTitle(c,fin,time,geometry){
  const {reveal}=time;
  if(!reveal)return;
  const {x,y,width:w,height:h}=geometry;
  const size=Math.max(12,Math.min(51,h*.078,w*.097));
  c.save();c.translate(x+w*.5,y+h*.135);c.globalAlpha=reveal;
  c.save();c.scale(size/50,size/50);
  c.lineJoin='round';c.lineWidth=3;c.strokeStyle='#453324';c.fillStyle='#ffce4e';
  c.beginPath();c.moveTo(-29,-12);c.lineTo(-14,-2);c.lineTo(0,-21);c.lineTo(14,-2);c.lineTo(29,-12);
  c.lineTo(23,13);c.lineTo(-23,13);c.closePath();c.fill();c.stroke();
  c.fillStyle='#a34b22';c.fillRect(-21,17,42,4);
  for(const [px,py] of [[-29,-12],[0,-21],[29,-12]]){
    c.save();c.translate(px,py);circle(c,3.5,'#ffdc78','#453324',2);c.restore();
  }
  c.restore();
  c.textAlign='center';c.textBaseline='middle';
  c.font='900 '+size+'px system-ui, "Malgun Gothic",sans-serif';
  c.fillStyle='#14263e';
  const title=fin.verdict.knockout?'승리':'판정승';
  c.fillText(fin.verdict.name+' '+title,0,h*.115,w*.92);
  c.restore();
}

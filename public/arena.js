import {combatTarget} from './duo-target.js';
import {drawDuoZones,drawDuoMarks,duoVerdict} from './duo-canvas.js';
import {pathInk,statusInk,objectInk,receipts} from './identity-ink.js';
import {fields317,traces317,rewards317,summonMarks317} from './win-ink.js';
import {winCues317} from './game-audio.js';
import {drawSuperArmor} from './super-armor.js';
import {court315,contacts315,drawReels315,pantryBanner318,focusRing318} from './parts315.js';
import {four323,ground323,shadow323,body323,bats323,overlay323} from './parts323.js';
import {court321,weapons321,impacts321,interpolate321,five321} from './parts321.js';
import {render314,silkBehind317,cocoon318} from './parts314.js';
import {drawFour,terminalCue} from './four-parts.js';
import {drawSixParts,drawDiceFace} from './new311-parts.js';
import {drawSpin,drawSteelball,drawSpinEvent,drawFangAim,drawFangHit,drawLeech,recordedAim} from './roster-art-v392.js';
import {drawCharge,drawContactState,drawContactSkill,elasticPose} from './contact-art.js';
import {beforeCore,drawReturn,drawGate,drawInfall,impactMotif} from './impact-motifs.js';
import {withArtRevision,confirmedBurst} from './awakened-visuals.js';
import {drawSignatureAura,drawSignatureGround,drawSignatureObject} from './signature-battle.js';
import {signatureSignal,noticeFor} from './signature-feedback.js';
import * as names from './packages/sim/attack-names.js';
import {ClarityFeed} from './clarity-feed.js';
import {drawClarity} from './clarity-ink.js';
import {drawLink} from './signature-ink.js';
import {CLASSES, SIGNATURE_PROFILES, ELEMENTS} from './packages/content/classes.js';
import {PresentationClock,HpTrail} from './presentation.js';
import {artworkElement,drawOrb} from './orb-materials.js';
import {drawCombatHud,hudHeight as getHudHeight} from './combat-hud.js';
import {startFinish,advanceFinish,drawFinishWorld,drawFinishTitle,VICTORY_AT,VICTORY_HOLD} from './final-impact.js';
import {drawBattleOverlay} from './impact-hud.js';
import {unlockAudio,audioOptions,releaseAudio,silenceAudio,playCombatSound,playCombatHaptics} from './game-audio.js';
import {feedbackFor,retainEffect,trimEffects,FEEDBACK_LIMITS,damageNumber,damageGroups,placeDamageLabel,damageLettering} from './combat-feedback.js';
import {drawContact,drawWake,hitPose} from './impact-render.js';
import {effectTier,eventEffectTier} from './effect-tiers.js';
import {drawSkillSignature,drawSkillTelegraph} from './skill-effects.js';
import {milestoneAssetsReady} from './particle-sprites.js';
import {drawHeroObject,drawHeroState} from './hero-render.js';
import {DomainPaint,drawDomainHazard,drawDomainMorph} from './domain-render.js';
import {ImpactTrack,pointAt,displayHealth} from './impact-track.js';
import {EffectAfterglow} from './impact-followthrough.js';
import {ArenaFloor,drawWalls} from './arena-floor.js';
export {unlockAudio};

const TAU=Math.PI*2, clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
function circle(ctx,x,y,r,fill,stroke,line=1){
  ctx.beginPath();ctx.arc(x,y,Math.max(.01,r),0,TAU);
  if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.stroke();}
}
function line(ctx,x,y,ex,ey,color,width){
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function polygon(ctx,r,sides,angle,inner=r){
  ctx.beginPath();
  for(let i=0;i<sides*2;i++){const a=angle+i*Math.PI/sides,d=i%2?inner:r;const x=d*Math.cos(a),y=d*Math.sin(a);i?ctx.lineTo(x,y):ctx.moveTo(x,y);}
  ctx.closePath();
}
import {assetLoadStats,legacyImage,refreshEmblem,preloadVisuals} from './visual-assets.js';
import {paintCore,paintCorePlaceholder} from './painted-core.js';
import {drawVisualPart,drawVisualEventPart} from './visual-parts.js';
import {drawDamageLayer,rememberLabel,labelCount,LABEL_LIMIT} from './damage-ink.js';
// Low mode uses DPR 1. Reuse a bounded text sprite instead of shaping and
// stroking every retained damage number on every display frame.
function lowDamageLabel(c,text,x,y,size,color,font){
  const key=font+'/'+color+'/'+text;
  const label=rememberLabel(key,()=>{
    const canvas=document.createElement('canvas'),g=canvas.getContext('2d');g.font=font;
    canvas.width=Math.ceil(g.measureText(text).width)+Math.max(10,size*.6);canvas.height=Math.ceil(size*1.7)+8;
    const baseline=Math.ceil(size*1.3)+3;g.font=font;g.textAlign='center';g.textBaseline='alphabetic';g.lineWidth=3.5;g.strokeStyle='#ffffff';g.strokeText(text,canvas.width/2,baseline);g.fillStyle=color;g.fillText(text,canvas.width/2,baseline);
    return {canvas,baseline};
  });
  c.drawImage(label.canvas,x-label.canvas.width/2,y-label.baseline);
}
export function renderDiagnostics(){return {portraits:assetLoadStats().portraits,damageLabels:labelCount(),damageLabelLimit:LABEL_LIMIT};}
function colorOf(b){
  const cl=SIGNATURE_PROFILES[b.classId]||CLASSES[b.classId]||CLASSES.basic;
  const element=artworkElement(b);
  return cl.hidden||element==='neutral'?cl.color:ELEMENTS[element]?.color||cl.color;
}
function sprite(ctx,b,x,y,r,mode='painted-core',live=false){
  if(mode==='painted-core'&&(paintCore(ctx,b,x,y,r,live)||paintCorePlaceholder(ctx,b,x,y,r)))return;
  const cl=SIGNATURE_PROFILES[b.classId]||CLASSES[b.classId]||CLASSES.basic,color=colorOf(b),img=mode==='orb'?null:legacyImage(b);
  if(mode!=='portrait'){
    drawOrb(ctx,b,x,y,r);
    if(mode==='orb')return;
    ctx.save();ctx.beginPath();ctx.arc(x,y,r*.46,0,TAU);ctx.clip();if(img)ctx.drawImage(img,x-r*.46,y-r*.46,r*.92,r*.92);ctx.restore();return;
  }
  circle(ctx,x,y,r+1,'#fff','#172033',.9);
  ctx.save();ctx.beginPath();ctx.arc(x,y,r-.7,0,TAU);ctx.clip();
  if(img)ctx.drawImage(img,x-r,y-r,r*2,r*2);
  else{
    const glow=ctx.createRadialGradient(x-r*.25,y-r*.35,0,x,y,r);
    glow.addColorStop(0,'#ffffff');glow.addColorStop(1,color+'35');circle(ctx,x,y,r,glow);
    ctx.fillStyle=color;ctx.font='800 '+r+'px "Segoe UI Symbol",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(b.glyph||cl.icon,x,y+.6);
  }
  ctx.restore();circle(ctx,x,y,r,null,color,1.7);
  if(b.level>=16||(cl.hero&&b.level>=15)){ctx.save();ctx.setLineDash(cl.hero&&b.level===19?[4,1.6]:[2.5,2.2]);circle(ctx,x,y,r+2.6,null,cl.hero&&b.level===19?'#c19a3d':'#a97908',cl.hero&&b.level===19?1.2:.8);ctx.restore();}
}
export function drawEmblem(canvas,b){
  if(!canvas)return;
  const w=canvas.clientWidth||240,h=canvas.clientHeight||180,dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const c=canvas.getContext('2d');c.scale(dpr,dpr);const r=Math.min(w,h)*.32,cl=SIGNATURE_PROFILES[b.classId]||CLASSES[b.classId]||CLASSES.basic;
  const glow=c.createRadialGradient(w/2,h/2,r*.1,w/2,h/2,r*1.5);glow.addColorStop(0,cl.color+'70');glow.addColorStop(1,cl.color+'00');circle(c,w/2,h/2,r*1.5,glow);sprite(c,b,w/2,h/2,r);
  if(b.awakeningState?.status==='active'){c.save();c.translate(w/2,h/2);drawDomainMorph(c,{...b,r},b.previewTick||0,{reduced:true});c.restore();}
  const key=b.ballId||b.classId;canvas.dataset.emblem=key;
  refreshEmblem(canvas,b,drawEmblem);
}
function mix(a,b,t){return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}
function setupObjects(frame){return new Map((frame?.objects||[]).map(o=>[o.id,o]));}
function drawObject(c,o,b,tick,detached=false,opts={}){
  if(drawVisualPart(c,o,b,detached))return true;
  if(detached)b=undefined;
  if(drawHeroObject(c,o,b,tick))return;
  const col=b?.color||'#536b8d',r=o.r,lineR=o.lineR??o.r;
  if(o.kind==='blade-warning'&&Number.isFinite(o.x2)&&Number.isFinite(o.y2)){
    // A live authority snapshot follows the launch point, with a locked angle.
    // Its faint corridor is the actual projectile radius, not a wider hitbox.
    c.save();c.lineCap='round';line(c,o.x,o.y,o.x2,o.y2,col+'16',lineR*2);c.setLineDash([5,4]);line(c,o.x,o.y,o.x2,o.y2,col+'aa',1);circle(c,o.x2,o.y2,lineR,null,col+'66',.7);c.restore();return;
  }
  if(o.x2!=null&&o.y2!=null){c.save();if(o.warning){c.setLineDash([4,3]);line(c,o.x,o.y,o.x2,o.y2,col+'66',Math.max(1,lineR*2));}else{line(c,o.x,o.y,o.x2,o.y2,col+'99',Math.max(.5,lineR*2));line(c,o.x,o.y,o.x2,o.y2,'#effaff',Math.max(.4,lineR*.55));}if(o.kind==='mycelium'){circle(c,o.x,o.y,r,col+'44',col,1);circle(c,o.x,o.y,1.5,'#eff5d5');}c.restore();return;}
  if(['cloudmark','watercurrent','mycelium','phoenixfire'].includes(o.kind)){
    c.save();if(o.warning)c.setLineDash([3,3]);circle(c,o.x,o.y,r,col+'12',col+'bb',1.4);if(o.kind==='watercurrent')line(c,o.x-Math.cos(o.angle)*r*.5,o.y-Math.sin(o.angle)*r*.5,o.x+Math.cos(o.angle)*r*.5,o.y+Math.sin(o.angle)*r*.5,col,2);c.restore();return;
  }
  if(o.kind==='decoy'){circle(c,o.x,o.y,r,col+'66',col,1.4);c.save();c.setLineDash([2,2]);circle(c,o.x,o.y,r+3,null,col,.7);c.restore();return;}
  if(o.kind==='tether'){
    if(b){line(c,b.x,b.y,o.x,o.y,'#334155',1.5);const length=Math.hypot(o.x-b.x,o.y-b.y);for(let t=7;t<length;t+=8){const u=t/length;circle(c,b.x+(o.x-b.x)*u,b.y+(o.y-b.y)*u,2,null,col,.9);}}
    return;
  }
  if(o.kind==='shield'||o.kind==='crystal'){
    c.beginPath();c.arc(o.x,o.y,r,o.angle-.99,o.angle+.99);c.lineWidth=o.ready?3:1;c.strokeStyle=o.ready?col:col+'75';c.stroke();return;
  }
  if(['gravity','seed'].includes(o.kind)){
    if(o.kind==='gravity'&&b?.signature){
      if(!opts.low&&!opts.reduced&&opts.effects!==false&&tick<o.expires){
        c.save();c.translate(o.x,o.y);drawInfall(c,r,tick,o.expires);c.restore();
      }
      c.save();circle(c,o.x,o.y,r,'#38245617','#674683ad',.9);
      c.setLineDash([3,3]);circle(c,o.x,o.y,o.dangerR??r*.37,null,'#ac6826',1);
      c.setLineDash([]);circle(c,o.x,o.y,r*.19,'#24143e','#ffc866',1.4);
      c.beginPath();c.ellipse(o.x,o.y,r*.66,r*.21,-.48,0,TAU);
      c.strokeStyle='#392054';c.lineWidth=2.5;c.stroke();c.strokeStyle='#ffc866';c.lineWidth=1.5;c.stroke();
      c.restore();return;
    }
    circle(c,o.x,o.y,r,col+'12',col+'99',.9);if(o.dangerR){c.save();c.setLineDash([3,3]);circle(c,o.x,o.y,o.dangerR,null,col+'77',.7);c.restore();}circle(c,o.x,o.y,o.kind==='seed'?3:Math.min(r,o.dangerR??r*.37),col+'24',col,.8);return;
  }
  if(o.kind==='afterimage'){
    c.save();c.setLineDash([3,3]);circle(c,o.x,o.y,r,col+'0d',col+'88',.8);circle(c,o.x,o.y,11,col+'45',col,1);c.restore();return;
  }
  if(o.kind==='familiar'){
    c.save();c.translate(o.x,o.y);c.rotate(o.angle||0);c.beginPath();c.moveTo(-r,-r*.2);c.lineTo(-r*.3,-r*.9);c.lineTo(0,-r*.6);c.lineTo(r*.3,-r*.9);c.lineTo(r,r*.2);c.lineTo(r*.5,r*.8);c.lineTo(-r*.5,r*.8);c.closePath();c.fillStyle=o.upgraded||o.awakeningId?'#66518f':'#352b53';c.fill();c.strokeStyle=col;c.lineWidth=1.2;c.stroke();circle(c,-r*.3,-r*.05,r*.14,'#e9e9ff');circle(c,r*.3,-r*.05,r*.14,'#e9e9ff');c.restore();return;
  }
  c.save();c.translate(o.x,o.y);const ang=o.angle??(b?Math.atan2(o.y-b.y,o.x-b.x):0);c.rotate(ang);
  if(o.kind==='mace'){
    if(b){const distance=Math.hypot(o.x-b.x,o.y-b.y);line(c,0,0,-distance,0,'#524b45',2.7);line(c,0,-.5,-distance,-.5,'#c4b49b',1);}
    polygon(c,r,8,0,r*.76);c.fillStyle='#65594e';c.fill();c.strokeStyle='#352e2a';c.lineWidth=1.5;c.stroke();polygon(c,r*.65,6,.2,r*.65);c.fillStyle='#ab9580';c.fill();line(c,-r*.45,-r*.3,r*.36,-r*.3,'#e1cfab',1.1);
  }else if(o.kind==='crescent'){
    c.beginPath();c.arc(-r*.4,0,r,-1.3,1.3);c.strokeStyle=col;c.lineWidth=3.5;c.stroke();
    c.beginPath();c.arc(-r*.4,0,r-2,-1.1,1.1);c.strokeStyle='#fff';c.lineWidth=1;c.stroke();
  }else if(o.kind==='trinity'){
    c.beginPath();c.moveTo(-r*.75,-r*.35);c.lineTo(r,0);c.lineTo(-r*.75,r*.35);c.closePath();c.fillStyle='#f8fafc';c.fill();c.strokeStyle=col;c.lineWidth=1.3;c.stroke();line(c,-r*.75,0,-r,0,'#26334a',2);line(c,-r*.55,-r*.5,-r*.55,r*.5,'#6b596d',1.2);
  }else if(o.kind==='starcounter'){
    polygon(c,r,5,0,r*.42);c.fillStyle='#ffe690';c.fill();c.strokeStyle='#a76c00';c.lineWidth=1;c.stroke();
  }else if(['shadow','mirror-return','memory-bolt'].includes(o.kind)){
    line(c,-r*2.3,0,0,0,col+'66',r);circle(c,0,0,r,'#443065',col,1);
  }else if(o.kind==='returnshield'){
    polygon(c,r,6,0,r);c.fillStyle='#bce1e5';c.fill();c.strokeStyle=col;c.lineWidth=1.5;c.stroke();circle(c,0,0,r*.4,'#3f657e','#e6efdd',1);
  }else if(['missile','reactor'].includes(o.kind)){
    c.beginPath();c.moveTo(r,0);c.lineTo(-r*.35,-r*.55);c.lineTo(-r,-r*.5);c.lineTo(-r*.65,0);c.lineTo(-r,r*.5);c.lineTo(-r*.35,r*.55);c.closePath();c.fillStyle='#5c6873';c.fill();c.strokeStyle=col;c.lineWidth=1;c.stroke();
  }else if(o.kind==='saw'){
    polygon(c,r,10,0,r*.77);c.fillStyle='#a8adb0';c.fill();c.strokeStyle='#4c5160';c.lineWidth=1;c.stroke();circle(c,0,0,r*.42,col,'#eff2e6',1);
  }else if(['blade','thorn','shard','prism'].includes(o.kind)){
    polygon(c,r,o.kind==='thorn'?5:3,0,o.kind==='thorn'?r*.4:r);c.fillStyle=col;c.fill();
  }else{circle(c,0,0,r,col+'77',col,1.5);circle(c,0,0,r*.32,'#fff');}
  c.restore();
}
export class ArenaView{
  constructor(canvas,options={}){
    this.canvas=canvas;this.ctx=canvas.getContext('2d');
    this.options={reduced:matchMedia('(prefers-reduced-motion:reduce)').matches,sound:false,shake:true,...options};
    this.timeline=new PresentationClock({maxFrames:this.options.replay?this.options.replayFrameLimit:64});this.hpTrail=new HpTrail();this.domainPaint=new DomainPaint();audioOptions(this,this.options);
    this.paths317=new Map();this.slotStations=new Map();
    this.fx=[];this.hits=new Map();this.recoils=new Map();this.motionTrails=new Map();this.afterglow=new EffectAfterglow();
    this.floor=new ArenaFloor();this.track=new ImpactTrack();
    this.impactPulse=null;this.bounds=canvas.getBoundingClientRect();
    this.observer=new ResizeObserver(entries=>{
      this.bounds=entries[0].contentRect;
      // A paused cast has no animation loop. Redraw the exact frozen sample
      // on resize, without consuming a tick, playing audio or advancing the KO.
      this.redrawFrozen();
    });
    this.observer.observe(canvas);
    canvas.classList?.add('bf-game-canvas');
    canvas.tabIndex=0;canvas.title='공을 누르거나 방향키로 선택하여 이름과 체력을 확인하세요.';
    this.pick=e=>{
      if(e.isPrimary===false||e.button>0)return;
      const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
      const nearest=(this.targets||[]).map(p=>({...p,distance:Math.hypot(x-p.x,y-p.y)})).sort((a,b)=>a.distance-b.distance)[0];
      if(nearest && nearest.distance<Math.max(20,nearest.r+10))this.selected=nearest.id;
    };
    this.cycle=e=>{
      if(!['ArrowRight','ArrowLeft'].includes(e.key)||!this.targets?.length)return;
      e.preventDefault();const list=this.targets,i=list.findIndex(p=>p.id===this.selected);
      this.selected=list[(i+(e.key==='ArrowRight'?1:-1)+list.length)%list.length].id;
    };
    this.visibility=()=>{if(document.hidden){silenceAudio(this);this.wasHidden=true;}};document.addEventListener('visibilitychange',this.visibility);
    canvas.addEventListener('pointerdown',this.pick);canvas.addEventListener('keydown',this.cycle);
    this.frameId=requestAnimationFrame(t=>this.frame(t));
  }
  setOptions(o){
    Object.assign(this.options,o);
    if(this.options.reduced||this.options.effects===false){
      this.motionTrails.clear();this.impactPulse=null;this.timeline.hold=0;this.timeline.ramp=null;
      if(this.options.effects===false){this.fx.length=0;this.afterglow.reset();}
    }
    trimEffects(this.fx,this.options.low?FEEDBACK_LIMITS.lowEffects:FEEDBACK_LIMITS.normalEffects);
    audioOptions(this,this.options);
  }
  redrawFrozen(){
    if(this.playbackPausedAt!=null&&this.lastPaint&&this.current)
      this.paintSample(this.lastPaint.sample,this.lastPaint.time,true);
  }
  update(next){
    if(!next)return;
    next=withArtRevision(next);
    const same=this.latest?.id===next.id&&this.latest?.runId===next.runId;
    if(!same&&(!this.options.skin||this.options.skin==='painted-core')){
      const {id,runId}=next;
      void preloadVisuals(next.balls).then(()=>{
        if(this.latest?.id===id&&this.latest?.runId===runId)this.redrawFrozen();
      });
    }
    if(!this.options.reduced&&!this.options.low&&next.balls.some(b=>effectTier(b.level)>0))void milestoneAssetsReady();
    if(same&&!this.options.replay&&this.latest.done){
      if(next.done&&next.skipEndAnimation&&!this.latest.skipEndAnimation)this.cancelFinish();
      return;
    }
    if(!next.done||!same)this.finish=null;
    let receivedAt;
    if(!this.options.replay&&next.done&&next.outcome?.winnerId!=null){
      receivedAt=next.receivedAt??performance.now();
      this.finish=startFinish(next,same?this.latest:null,receivedAt);
      if(next.skipEndAnimation||document.hidden){
        this.latest=next;this.cancelFinish();return;
      }
    }
    if(!same||this.options.replay&&next.tick<this.latest.tick)this.timeline.reset();
    this.latest=next;this.timeline.push(next,receivedAt);
  }
  releaseReplayFrames(){
    if(!this.options.replay||this.options.replayFrameLimit!==2)return true;
    if(this.latest&&this.current!==this.latest||!this.timeline.releaseReplayFrames())return false;
    this.previous=null;this.oldBalls?.clear();this.oldObjects?.clear();return true;
  }
  setPlaybackPaused(paused,now=performance.now()){
    if(!this.options.replay&&!this.options.cupPlayback)return;
    if(paused){
      cancelAnimationFrame(this.frameId);
      // Paint tick zero behind the countdown without advancing the record.
      if(!this.current&&!document.hidden){const prior=this.playbackPausedAt;this.playbackPausedAt=null;this.frame(now);cancelAnimationFrame(this.frameId);this.playbackPausedAt=prior;}
      if(this.playbackPausedAt!=null)return;
      this.playbackPausedAt=now;silenceAudio(this);
    }else if(this.playbackPausedAt!=null){
      const elapsed=Math.max(0,now-this.playbackPausedAt);
      this.timeline.last=now;
      if(this.timeline.finishedAt!=null)this.timeline.finishedAt+=elapsed;
      if(this.timeline.catchup)this.timeline.catchup.start+=elapsed;
      if(this.finish)this.finish.start+=elapsed;
      this.wasHidden=false;this.playbackPausedAt=null;
      this.frameId=requestAnimationFrame(t=>this.frame(t));
    }
  }
  cancelFinish(){
    silenceAudio(this);
    if(this.finish)this.finish.start=performance.now()-VICTORY_AT-VICTORY_HOLD;
    this.timeline.reset(this.latest);this.current=null;this.fx.length=0;this.impactPulse=null;
    this.hits.clear();this.recoils.clear();this.motionTrails.clear();this.track.reset();this.afterglow.reset();
  }
  accept(next,displayTime){
    const same=this.current?.id===next.id&&this.current?.runId===next.runId&&
      next.tick>=this.current.tick&&next.tick-this.current.tick<=120;
    if(!same)this.readout=next.abilityRevision>=5?new ClarityFeed(next,names):null;
    this.readout?.accept(next);
    if(same&&next.tick===this.current.tick&&next.done===this.current.done)return;
    this.previous=same?this.current:null;this.current=next;this.received=displayTime;
    if(this.options.effects!==false)this.afterglow.capture(this.previous,next,displayTime,this.options);
    else this.afterglow.reset();
    this.oldBalls=new Map((this.previous?.balls||[]).map(b=>[b.id,b]));
    this.oldObjects=setupObjects(this.previous);
    if(!same){
      this.seq=0;this.fx.length=0;this.hits.clear();this.recoils.clear();this.motionTrails.clear();this.track.reset();
      this.impactPulse=null;this.view=null;this.hpTrail.reset();this.domainPaint.reset();silenceAudio(this);
      this.options.arrivalTick=next.tick;this.paths317?.clear();this.slotStations?.clear();
      this.shownTick=next.tick;
    }
    return this.consume(next,next.readoutTick??next.tick,displayTime,!same||next.skipEndAnimation);
  }
  consume(next,tick,displayTime,silent=false){
    const fresh=[];
    for(const e of next.events||[]){
      if(e.seq<=this.seq||e.tick>tick)continue;
      this.seq=e.seq;
      if(silent||next.done&&e.type==='ko'&&(e.targetId===next.outcome?.winnerId||next.outcome?.reason==='golden_goal'))continue;
      fresh.push(e);
    }
    const from=next.done&&tick===this.shownTick?tick-1:this.shownTick;
    this.shownTick=tick;
    if(silent)return;
    const events=this.track.events(next,fresh,from,tick);
    const levels=new Map(next.balls.map(b=>[b.id,b.level]));
    let strongest=null,personalImpact=null;
    const sounds=this.options.sound&&next.abilityRevision>=24?
      winCues317(next,from,tick,this.previous):[];
    for(const e of events){
      if(e.type==='armor'){
        // Guard is a state cue. It must not queue a hit reaction or pause the camera.
        if(this.options.sound&&next.abilityRevision>=12&&e.kind==='armor-start'&&tick<e.untilTick&&
          !events.some(x=>x.kind==='armor-end'&&x.sourceId===e.sourceId&&x.rootAttackId===e.rootAttackId))
          sounds.push({...e,abilityRevision:next.abilityRevision});
        continue;
      }
      const signal=next.abilityRevision>=2&&e.abilityId?signatureSignal(e,next.abilityRevision):null;
      if(e.type==='signature-spawn'||(e.type==='signature'&&e.kind==='augment'&&(!signal||signal.phase==='setup')))continue;
      const fx={...e,abilityRevision:next.abilityRevision,at:displayTime,sourceClassId:next.balls.find(b=>b.id===e.sourceId)?.classId,presentationTier:eventEffectTier(e,levels)};
      if(signal){fx.signal=signal;fx.notice=noticeFor(fx);}
      if(e.type==='skill'&&(e.kind==='rail-warning'||e.kind==='rail-turn'||e.kind==='rail-cancel')){
        // A heading cue has no contact impulse. Draw from the recorded state
        // instead of allowing the generic impact budget to discard it.
        if(this.options.sound&&e.kind==='rail-warning'&&tick<e.tick+e.durationTicks)sounds.push(fx);
        continue;
      }
      if(e.joined){
        // Keep original attack receipts, guard text, HUD and damage ownership.
        if(e.type==='hit'&&this.options.effects!==false)retainEffect(this.fx,fx,this.options.low?FEEDBACK_LIMITS.lowEffects:FEEDBACK_LIMITS.normalEffects);
        continue;
      }
      if(next.abilityRevision>=7){
        this.track.expire(next.balls,e.tick,this.motionTrails);
        this.track.mark(fx,next,this.motionTrails);
      }
      const previousHit=this.hits.get(e.targetId);
      if(e.type==='ko'&&previousHit){fx.nx=Math.cos(previousHit.direction);fx.ny=Math.sin(previousHit.direction);}
      const fist=next.abilityRevision>=19&&e.contact&&events.some(h=>h.tick===e.tick&&h.kind==='punch-contact'&&h.type==='hit'&&h.damage>0);
      const feedback=fx.feedback=fist?{...feedbackFor(fx),stopMs:55}:feedbackFor(fx);
      const react=(id,dir)=>{
        const previous=this.hits.get(id);
        if(!previous||displayTime-previous.at>=90||feedback.priority>=previous.priority||fx.secondary||
           next.abilityRevision>=7&&next.abilityRevision<8&&e.tick>previous.tick||
           next.abilityRevision>=8&&displayTime-previous.at>=70&&e.tick>previous.tick){
          const spring=next.balls.find(b=>b.id===id)?.classId==='sig_balloon'&&(e.contact||e.type==='wall'||e.kind==='wallslam');
          const trigger=spring&&events.find(v=>v.sourceId===id&&v.tick===e.tick&&v.type==='skill'&&['balloon-contact','balloon-bounce'].includes(v.kind));
          this.hits.set(id,{...feedback,...(spring?{duration:trigger?.ultimate?355:e.contact?316:270,ultimate:trigger?.ultimate,domain:trigger?.domain}:{}),direction:dir,tick:e.tick,at:displayTime,
            elastic:!!e.contact||e.type==='wall'||e.kind==='wallslam',wall:e.type==='wall'||e.kind==='wallslam',turn:(e.seq%2?1:-1)*(.025+feedback.weight*.29)});
        }
      };
      if(e.contact){
        react(e.sourceId,feedback.direction+Math.PI);react(e.targetId,feedback.direction);
      }else if(e.type==='wall'&&next.abilityRevision>=7){
        react(e.sourceId,feedback.direction);
      }else if(e.type==='hit'&&e.damage>0&&feedback.category!=='dot'){
        if(!feedback.light||next.abilityRevision>=8)react(e.targetId,feedback.direction);
        if(e.sourceId&&e.sourceId!==e.targetId&&e.recoil>0)
          this.recoils.set(e.sourceId,{at:displayTime,direction:feedback.direction,amount:Math.min(4,e.recoil*.075)});
      }
      if((this.options.effects!==false||e.kind==='grab-cancel')&&!['evo-charge','evo-consume','evo-expire','awakening-hit'].includes(e.type))retainEffect(this.fx,fx,this.options.low?FEEDBACK_LIMITS.lowEffects:FEEDBACK_LIMITS.normalEffects);
      if(feedback.priority>(strongest?.feedback.priority??0))strongest=fx;
      const affected=e.affected?.includes(this.options.playerId)??((e.type==='block'?e.sourceId:e.targetId)===this.options.playerId);
      if(affected&&feedback.priority>(personalImpact?.feedback.priority??0))personalImpact=fx;
      if(this.options.sound)sounds.push(fx);
    }
    this.track.expire(next.balls,tick,this.motionTrails);
    if(next.done&&tick>=next.tick){this.track.reset();this.motionTrails.clear();}
    return {strongest,personalImpact,sounds};
  }
  destroy(){document.removeEventListener('visibilitychange',this.visibility);cancelAnimationFrame(this.frameId);this.observer.disconnect();this.canvas.removeEventListener('pointerdown',this.pick);this.canvas.removeEventListener('keydown',this.cycle);this.fx.length=0;this.hits.clear();this.recoils.clear();this.motionTrails.clear();this.impactPulse=null;this.current=null;this.previous=null;this.latest=null;this.lastPaint=null;this.finish=null;this.track.reset();this.afterglow.reset();this.floor=null;this.timeline.reset();this.paths317?.clear();this.oldBalls?.clear();this.oldObjects?.clear();releaseAudio(this);}
  frame(realNow){
    if(this.playbackPausedAt!=null)return;
    this.frameId=requestAnimationFrame(t=>this.frame(t));
    if(document.hidden){if(!this.wasHidden)silenceAudio(this);this.wasHidden=true;return;}
    if(this.wasHidden){
      this.wasHidden=false;this.timeline.reset(this.latest);this.current=null;
      if(this.finish)this.finish.start=realNow-VICTORY_AT-VICTORY_HOLD;
    }
    const sample=this.timeline.sample(realNow,this.options);if(!sample)return;
    const now=sample.effectTime;
    let strongest=null,personalImpact=null;
    const sounds=[];
    const collect=committed=>{
      if(!committed)return;
      const {strongest:impact,personalImpact:personal}=committed;
      if(impact&&impact.feedback.priority>=(strongest?.feedback.priority??0))strongest=impact;
      if(personal&&personal.feedback.priority>=(personalImpact?.feedback.priority??0))personalImpact=personal;
      sounds.push(...committed.sounds);
    };
    for(const snapshot of sample.commits){
      const at=now-Math.min(120,Math.max(0,sample.frame.tick-snapshot.tick)*1000/60);
      collect(this.accept(snapshot,at));
    }
    // A 5-12 tick interval may contain both a hit and a subsequent rebound.
    // Use recorded contact ticks for local FX without adding authority frames.
    const tick=Math.floor(sample.tick),pending=sample.next;
    if(this.current?.abilityRevision>=7&&pending.tick>tick&&tick>this.shownTick){
      this.readout?.accept({...pending,readoutTick:tick});
      collect(this.consume(pending,tick,now));
    }
    for(const e of sounds)if(tick-e.tick<=12)playCombatSound(e,this,sample.frame.width);
    if(this.impactPulse&&now-this.impactPulse.at>=280)this.impactPulse=null;
    if(strongest&&!this.options.reduced&&this.options.effects!==false&&sample.frame.mode!=='rumble'){
      const previous=this.impactPulse;
      if(!previous||now-previous.at>=115||strongest.feedback.finishing||!strongest.secondary&&strongest.feedback.priority>previous.feedback.priority){
        this.impactPulse=strongest;
        const feedback=strongest.feedback;
        this.timeline.pulse(this.options.low?{...feedback,stopMs:Math.min(25,feedback.stopMs||0),slowMs:0}:feedback,realNow);
      }
      if(personalImpact)playCombatHaptics(personalImpact,this);
    }
    if(this.options.cupPlayback||this.options.replay)this.lastPaint={sample,time:realNow};
    this.paintSample(sample,realNow);
  }
  paintSample(sample,realNow,repaint=false){
    const now=sample.effectTime;
    const f=this.current, c=this.ctx, d=Math.min(devicePixelRatio||1,this.options.low?1:this.options.reduced?1.25:2);
    const w=this.bounds.width,h=this.bounds.height;if(!f||w<1||h<1)return;
    if(this.canvas.width!==Math.round(w*d)||this.canvas.height!==Math.round(h*d)){this.canvas.width=Math.round(w*d);this.canvas.height=Math.round(h*d);}
    c.setTransform(d,0,0,d,0,0);c.fillStyle='#09111D';c.fillRect(0,0,w,h);
    this.options.adornment=this.impactPulse?.feedback.heavy&&now-this.impactPulse.at<115?.75:1;
    if(this.options.replay&&f.done&&!f.skipEndAnimation&&(!this.finish||this.finish.tick!==f.tick||this.finish.id!==f.id)){
      this.finish=startFinish(f,this.previous,realNow);
    }
    const final=this.finish?.id===f.id&&this.finish?.tick===f.tick&&f.done?this.finish:null;
    // Share one interpolation lookup between v3 objects and original parts.
    const nextObjects=!final&&(f.rulesetId==='signature-v3'||sample.next.objects.length>=8)
      ?setupObjects(sample.next):null;
    const end=final&&advanceFinish(final,realNow,this.options,event=>{if(!repaint)playCombatSound(event,this,f.width);});
    if(final&&end.age>=760){this.fx.length=0;this.impactPulse=null;}
    const prevTick=f.tick,t=sample.alpha,nextBalls=new Map(sample.next.balls.map(b=>[b.id,b]));
    const players=f.balls.filter(b=>final?(b.id===final.winner.id||end.age<345):b.alive).map(b=>{
      const next=nextBalls.get(b.id)||b;
      let observed=fields317(b,next,prevTick,sample.tick,sample.next.events);
      if(f.abilityRevision>=26)observed=interpolate321(observed,next,t);
      return {...recordedAim(observed,sample.tick,sample.next.events),...pointAt(b,next,t,prevTick,sample.next),color:colorOf(b)};
    });
    const byId=new Map(players.map(p=>[p.id,p]));
    const colors=new Map(f.balls.map(b=>[b.id,colorOf(b)]));
    let target={x:f.width/2,y:f.height/2,w:f.width+11,h:f.height+11};
    if(f.mode==='rumble' && players.length<=5 && f.balls.length>5 && players.length){
      const xs=players.map(p=>p.x),ys=players.map(p=>p.y),l=Math.max(0,Math.min(...xs)-68),r=Math.min(f.width,Math.max(...xs)+68),top=Math.max(0,Math.min(...ys)-58),bottom=Math.min(f.height,Math.max(...ys)+58);
      target={x:(l+r)/2,y:(top+bottom)/2,w:r-l,h:bottom-top};
    }
    this.view??={...target};for(const k of ['x','y','w','h'])this.view[k]+=(target[k]-this.view[k])*.09;
    const hudHeight=Math.min(getHudHeight(w,f),h*.60);
    const baseScale=Math.min(w/this.view.w,(h-hudHeight)/this.view.h);
    let scale=baseScale;
    let focusX=this.view.x,focusY=this.view.y,shakeX=0,shakeY=0;
    const impact=this.impactPulse;
    if(this.options.shake&&!this.options.reduced&&!(f.abilityRevision>=2&&this.options.low)&&impact&&f.mode!=='rumble'){
      const age=Math.max(0,now-impact.at),falloff=clamp(1-age/220,0,1)**2;
      const {direction,shake,heavy}=impact.feedback,amplitude=shake*Math.min(1,w/720)*falloff*(this.options.low?.45:1);
      const recoil=Math.cos(age*.095)*amplitude;
      shakeX=Math.cos(direction)*recoil;shakeY=Math.sin(direction)*recoil;
      if(!this.options.low&&(heavy||impact.type==='ko')){
        const focus=falloff*(impact.type==='ko'?.037:.022)*(1+impact.feedback.tier*.08);
        scale*=1+focus;
        focusX+=clamp(impact.x-focusX,-110,110)*focus;
        focusY+=clamp(impact.y-focusY,-80,80)*focus;
      }
    }
    if(f.mode!=='rumble'){
      // Keep all four walls and their outside strokes on screen even at KO.
      const fit=Math.min(w/(f.width+5),(h-hudHeight)/(f.height+5));
      scale=Math.min(scale,fit);
      const marginX=Math.max(0,(w-scale*(f.width+5))/2);
      const marginY=Math.max(0,(h-hudHeight-scale*(f.height+5))/2);
      shakeX=clamp(shakeX+(this.view.x-focusX)*scale,-marginX,marginX);
      shakeY=clamp(shakeY+(this.view.y-focusY)*scale,-marginY,marginY);
      focusX=this.view.x;focusY=this.view.y;
    }
    const ox=w/2-focusX*scale+shakeX,oy=hudHeight+(h-hudHeight)/2-focusY*scale+shakeY;
    c.translate(ox,oy);c.scale(scale,scale);
    const s=f.inset, cw=f.width-s*2,ch=f.height-s*2;
    const floorScale=Math.min(w/(f.width+11),(h-hudHeight)/(f.height+11));
    this.floor.draw(c,f,f.width*floorScale,f.height*floorScale,d,this.options.low);
    c.save();c.beginPath();c.rect(s,s,cw,ch);c.clip();
    let winnerPosition;
    const reserved=[];
    if(final){
      if(f.abilityRevision>=21)court315(c,f,players,sample.tick,this.options,this.motionTrails,end.age);
      const orb=b=>sprite(c,b,0,0,b.r,this.options.skin||'painted-core');
      winnerPosition=drawFinishWorld(c,f,final,end,this.options,{
        orb,
        ball:b=>{
          const painted={...b,color:colorOf(b)};
          const hit=this.hits.get(b.id);
          if(hit?.finishing&&!this.options.reduced&&this.options.effects!==false){
            const pose=hitPose(hit,null,now,false);
            c.save();c.rotate(pose.angle);c.scale(pose.sx,pose.sy);c.rotate(-pose.angle);
            orb(b);c.restore();
          }else orb(b);
          drawHeroState(c,painted);drawDomainMorph(c,painted,f.tick,this.options);
        },
        part:(o,b,detached)=>drawObject(c,o,{...b,x:0,y:0,color:colorOf(b)},f.tick,detached)
      });
    }else{
      this.domainPaint.draw(c,f,this.options);
      if(f.abilityRevision>=24)traces317(c,players,sample.tick,this.paths317);
      if(f.abilityRevision>=21)court315(c,f,players,sample.tick,this.options,f.abilityRevision>=24?this.paths317:this.motionTrails);
      const board=players.some(b=>b.four?.pantry)?{...f,balls:players,viewerId:this.options.playerId}:f;
      for(const b of players)drawFour(c,b,combatTarget(b,players),sample.tick,board,nextBalls.get(b.id),t,reserved);
      if(this.options.effects!==false)for(const tail of this.afterglow.view(now)){
        c.save();c.globalAlpha=tail.opacity;
        if(tail.object.signature)drawSignatureObject(c,tail.object,tail.owner,sample.tick,this.options,true);
        else drawObject(c,tail.object,{...tail.owner,color:colorOf(tail.owner)},sample.tick);
        c.restore();
      }
      if(f.rulesetId==='signature-v3'){
        drawSignatureGround(c,f,this.options);
        if(f.mode==='duo')drawDuoZones(c,f);
        if(f.abilityRevision>=26)court321(c,f,players,sample.tick,this.options);
        if(!final&&f.abilityRevision>=28)ground323(c,f,players,sample.tick,this.options);
        if(f.abilityRevision>=24)for(const b of players)silkBehind317(c,b,sample.tick,f);
        if(f.abilityRevision>=19)for(const b of players)pathInk(c,b,f,sample.tick,this.options.reduced||this.options.effects===false);
        for(const b of players)if(b.six&&b.classId!=='sig_bomb_reborn'){
          drawSixParts(c,b,combatTarget(b,players),sample.tick,this.options,f,nextBalls.get(b.id),t);
        }
        for(const o of f.objects){
          if(o.kind==='steelball'){
            drawSteelball(c,byId.get(o.ownerId),o,nextObjects.get(o.id),f.tick,sample.next.tick,
              sample.tick,sample.next.events||[],this.options);
            continue;
          }
          if(!o.signature)continue;
          const n=nextObjects.get(o.id);
          const pos=n&&!o.warning&&n.teleportedAt==null?mix(o,n,t):o;
          const owner=byId.get(o.ownerId);
          const painted=pos===o?o:{...o,x:pos.x,y:pos.y};
          if(o.kind==='sig-bomb'){
            drawCharge(c,painted,byId.get(o.creatorId),owner,sample.tick,this.options);
            continue;
          }
          if(f.abilityRevision>=19)objectInk(c,painted,owner,sample.tick,this.options.reduced);
          drawSignatureObject(c,painted,owner,sample.tick,this.options,f.abilityRevision>=2);
          if(f.abilityRevision>=7&&o.part==='wisp'&&owner?.classId==='summoner'&&
             sample.tick>=o.readyAt&&sample.tick<o.expires&&!o.domainId)
            circle(c,pos.x,pos.y,Math.min(o.r,o.priority===3?32:19),null,'#8CFFE19C',.72);
        }
      }
    }
    // Draw the two gate rims behind the travelling ball so its face stays
    // legible. The warning and the portal event own separate tick intervals.
    if(!final&&f.rulesetId==='signature-v3'){
      for(const b of players)if(b.classId==='sig_vampire')drawFangAim(c,b,sample.tick,this.options);
      for(const e of this.fx){
        if(e.kind==='portal'||e.kind==='portal-warning')
          drawGate(c,e,byId.get(e.sourceId),sample.tick,this.options);
      }
    }
    for(const b of final?[]:players){
      if(b.four?.blackfang&&shadow323(c,b,sample.tick,this.options))continue;
      const reduced=this.options.reduced||this.options.effects===false;
      const hit=this.options.effects===false?null:this.hits.get(b.id),pose=elasticPose(
        hitPose(hit,this.recoils.get(b.id),now,reduced),b,hit,now,this.options);
      const knocked=hit?.heavy&&pose.power>0,speed=Math.hypot(b.vx,b.vy);
      const launch=this.track.trails.get(b.id),modern=f.abilityRevision>=7;
      const counter=f.abilityRevision>=23&&b.classId==='sig_polarity'&&b.four?.form==='attack';
      const wake=modern?Number(!!(launch||b.dash||counter)):b.dash||knocked?1:clamp((speed-250)/230,0,.7);
      if(!reduced&&f.mode!=='rumble'&&wake){
        const positions=this.motionTrails.get(b.id)||[],last=positions.at(-1);
        const teleport=nextBalls.get(b.id)?.teleportedAt;
        if(last&&(b.teleportedAt>last.tick||teleport>last.tick&&teleport<=sample.tick||
           sample.tick-last.tick>7||Math.hypot(last.x-b.x,last.y-b.y)>b.r*4))positions.length=0;
        drawWake(c,positions,counter?{...b,color:'#ff553c'}:b,sample.tick,wake,this.options,
          launch?.length??(counter?5:f.abilityRevision>=5?7:10),launch);
        if(!positions.length||sample.tick-last.tick>=1.8){
          if(positions.length>=(launch?6:4))positions.shift();
          positions.push({x:b.x,y:b.y,tick:sample.tick});
          this.motionTrails.set(b.id,positions);
        }
      }else if(modern)this.motionTrails.delete(b.id);
      if(!reduced)drawReturn(c,b,this.previous,sample.tick,this.options);
      const spin=b.classId==='sig_golden_spin'?drawSpin(c,b,sample.tick,this.options):0;
      const fixed=five321.has(b.classId)||four323.has(b.classId);
      c.save();c.translate(b.x+(fixed?0:pose.x),b.y+(fixed?0:pose.y));
      beforeCore(c,b,sample.tick,this.fx,this.options);
      if(!fixed&&(pose.sx!==1||pose.sy!==1)){
        c.rotate(pose.angle);c.scale(pose.sx,pose.sy);
        const upright=['sig_daesong','sig_meteor','sig_polarity'].includes(b.classId);
        c.rotate((upright?0:pose.rotation)-pose.angle);
      }
      if(b.signature){
        const nearPart=f.objects.some(o=>o.ownerId===b.id&&o.part&&Math.hypot(o.x-b.x,o.y-b.y)<b.r*3);
        c.save();if(nearPart)c.globalAlpha*=.38;
        drawSignatureAura(c,b,sample.tick,this.options,f.abilityRevision>=2);c.restore();
      }
      if(f.abilityRevision>=25&&b.signature)focusRing318(c,b);
      if(spin)c.rotate(spin);
      if(!cocoon318(c,b,sample.tick,f))sprite(c,b,0,0,b.r,this.options.skin||'painted-core',true);
      if(b.four)body323(c,b,players,sample.tick);
      if(spin)c.rotate(-spin);
      if(f.abilityRevision>=12)drawSuperArmor(c,b,sample.tick,f.tick,sample.next.events);
      if(['blade','summoner','gravity','muhahan','portal'].includes(b.classId)){
        const rim=b.classId==='gravity'?'#FFCD74':b.classId==='muhahan'?'#76D8FF':'#C9E5FF';
        circle(c,0,0,b.r+.4,null,rim+'CE',.72);
      }
      const flinching=!reduced&&Number.isFinite(b.flinchUntil)&&sample.tick<=b.flinchUntil;
      if(pose.flash>.025||flinching){
        c.save();c.globalAlpha=Math.max(pose.flash,flinching?.23:0);
        circle(c,0,0,b.r,'#ffffff','#f19455',hit?.heavy?2.2:1.1);c.restore();
      }
      drawHeroState(c,b);
      drawDomainMorph(c,b,f.tick,this.options);
      if(b.evolution?.ready||b.awakeningState?.status==='active'){c.save();c.setLineDash(b.awakeningState?.status==='active'?[3,1]:[1,3]);circle(c,0,0,b.r+1.5,null,b.awakeningState?.status==='active'?'#a47c1f':b.color,1.1);c.restore();}
      if(b.status?.includes('frost')){c.save();c.strokeStyle='#4cabc6';c.lineWidth=.9;for(let i=0;i<5;i++){const a=i*TAU/5,r=b.r*.78;line(c,Math.cos(a)*r,Math.sin(a)*r,Math.cos(a)*(r+2),Math.sin(a)*(r+2),'#b1e5ed',1.2);}c.restore();}
      // A short, local T1 entrance; never covers the quiz or delays the match.
      if(b.level===19&&f.tick<90&&!['sig_pure_basic','sig_rebound'].includes(b.classId)){
        const entrance=1-f.tick/90;
        c.save();c.globalAlpha=entrance;
        circle(c,0,0,b.r+5+(this.options.reduced?0:(1-entrance)*17),null,'#b68a20',1.7);
        if(!this.options.low&&!this.options.reduced)for(let i=0;i<6;i++){const a=i*TAU/6+f.tick*.008,r=b.r+10;line(c,Math.cos(a)*r,Math.sin(a)*r,Math.cos(a)*(r+7*entrance),Math.sin(a)*(r+7*entrance),'#e7bb42',1.4);}
        c.restore();
      }
      if(b.id===this.options.playerId||b.id===this.selected)circle(c,0,0,b.r+3.7,null,b.id===this.selected?'#172033':'#2563eb',1.2);
      if(b.charge)circle(c,0,0,b.r+2,null,b.color,1.2);
      if(b.status?.length){const status=b.status.includes('frost')?'#56c9ed':b.status.includes('poison')?'#65a30d':b.status.includes('rage')?'#dc2626':'#ea580c';circle(c,b.r*.72,-b.r*.72,3,status,'#fff',1);}
      c.restore();
      if(!final&&f.abilityRevision>=19)statusInk(c,b,f,sample.tick,hit,now,reduced);
      if(b.classId==='beam'&&b.charge){
        c.save();c.setLineDash([5,4]);line(c,b.x,b.y,b.x+Math.cos(b.aim||0)*310,b.y+Math.sin(b.aim||0)*310,b.color+'88',.8);c.restore();
      }
    }
    if(final)terminalCue(c,f,end.age,this.options);
    if(!final&&f.abilityRevision>=26)weapons321(c,f,players,sample.tick,this.options);
    if(!final&&f.abilityRevision>=28)bats323(c,f,players,sample.tick,this.options);
    if(!final)for(const b of players)if(b.six){
      if(b.classId==='sig_bomb_reborn')drawSixParts(c,b,combatTarget(b,players),sample.tick,this.options,f);
      if(b.classId==='sig_dice')drawDiceFace(c,b,sample.tick,f,this.options);
    }
    if(!final&&f.abilityRevision>=9&&this.options.effects!==false){
      for(const b of players)if(b.classId.startsWith('sig_')){
        drawContactState(c,b,combatTarget(b,players),sample.tick,this.options,this.fx,sample.next.events);
      }
    }
    const quality={low:this.options.low,reduced:this.options.reduced,tick:sample.tick,trail:f.abilityRevision>=5?.7:1};
    for(const obj of final?[]:f.objects){
      if(obj.signature||obj.kind==='steelball')continue;
      if(['domain-hazard','domain-crystal'].includes(obj.kind)){drawDomainHazard(c,obj,f,this.domainPaint,quality);continue;}
      // Ultimate warnings use the authority's fixed geometry. The living part
      // keeps its real body/HP; only its additional attack is territory-clipped.
      if(obj.domainId&&['pop-warning','cross-warning'].includes(obj.phase)&&obj.segments?.length)drawDomainHazard(c,{...obj,shape:'line'},f,this.domainPaint,quality);
      if(obj.domainSeedFinisher)drawDomainHazard(c,{...obj.domainSeedFinisher,ownerId:obj.ownerId,shape:'circle',warning:true},f,this.domainPaint,quality);
      if(obj.domainId&&obj.kind==='hero-pact-release'){drawDomainHazard(c,{...obj,shape:'sector'},f,this.domainPaint,{...quality,resolved:!obj.warning});continue;}
      const next=nextObjects?nextObjects.get(obj.id):sample.next.objects.find(o=>o.id===obj.id);
      const b=byId.get(obj.ownerId),owner=b??f.balls.find(ball=>ball.id===obj.ownerId);
      let pos=next?(next.teleportedAt>prevTick?next:mix(obj,next,t)):obj;
      if(b&&(obj.kind==='shield'||obj.kind==='crystal'))pos=b;
      const end=next&&Number.isFinite(obj.x2)&&Number.isFinite(obj.y2)&&Number.isFinite(next.x2)&&Number.isFinite(next.y2)?next.teleportedAt>prevTick?{x2:next.x2,y2:next.y2}:{x2:obj.x2+(next.x2-obj.x2)*t,y2:obj.y2+(next.y2-obj.y2)*t}:{};
      const painted={...obj,x:pos.x,y:pos.y,...end,teleportedAt:next&&next.teleportedAt>prevTick?next.teleportedAt:obj.teleportedAt};
      const textured=drawObject(c,painted,b,sample.tick,false,this.options);
      if(f.abilityRevision>=19)objectInk(c,painted,owner,sample.tick,this.options.reduced);
      drawSkillTelegraph(c,painted,owner,{...quality,painted:!!textured,tier:effectTier(owner?.level),from:next&&next!==obj?obj:this.oldObjects.get(obj.id)});
    }
    this.fx=this.fx.filter(e=>now-e.at<760);
    const detailBudget=this.options.reduced||this.options.low?0:3;
    const contacts=this.fx.filter(e=>!e.joined&&now-e.at<400&&
      (e.type==='ko'||e.contact||e.type==='hit'&&e.damage>0&&e.feedback.category!=='dot'));
    contacts.sort((a,b)=>b.feedback.priority-a.feedback.priority||b.seq-a.seq);
    const primary=contacts.find(e=>now-e.at<120)??contacts[0];
    const detailed=new Set([primary,...contacts.filter(e=>e!==primary&&
      (f.abilityRevision<5||!e.feedback.heavy||e.tick!==primary?.tick))].slice(0,detailBudget));
    for(const e of this.fx){
      const age=Math.max(0,now-e.at);
      if(e.joined||age>440||e.kind==='pressure')continue;
      if(e.type==='heal'&&e.kind==='vampire-heal'){
        if(!final||final.winner.id===e.sourceId)drawLeech(c,e,byId.get(e.sourceId),age,this.options);
        continue;
      }
      if(final&&(!['ko','hit','wall','part-hit','contact'].includes(e.type)||
          (e.type==='ko'&&e.targetId===final.winner.id)))continue;
      if(e.kind==='bladecharge'||e.kind==='flash_draw'&&e.phase==='draw-warning')continue; // Live snapshot geometry above owns these warnings.
      const source=byId.get(e.sourceId);
      if(source?.classId==='sig_golden_spin')drawSpinEvent(c,e,age,this.options);
      if(source?.classId==='sig_vampire')drawFangHit(c,e,age,this.options);
      if(e.type==='skill'&&source?.classId.startsWith('sig_')){
        if(e.kind!=='brawler-start'||!this.fx.some(hit=>hit.type==='hit'&&hit.rootAttackId===e.rootAttackId&&hit.kind==='brawler-fist'))
          drawContactSkill(c,e,source,age,sample.tick,this.options,f);
        continue;
      }
      if(source?.signature&&source.classId==='portal'&&(e.kind==='portal'||e.kind==='portal-warning'))continue;
      if(e.type==='signature-cue'){drawLink(c,e,age,this.options);continue;}
      if(e.type==='signature'||e.type==='signature-warning')continue;
      if(e.type==='hit'&&!(e.damage>0))continue;
      if(e.type?.startsWith('domain-')){if(e.type==='domain-action'&&e.action==='resolve'&&age<240)drawDomainHazard(c,e,f,this.domainPaint,{...quality,resolved:true});continue;}
      if(!final&&e.type==='ko'&&age<210&&!this.options.reduced){
        const down=f.balls.find(b=>b.id===e.targetId&&!b.alive);
        if(down){
          c.save();c.globalAlpha=.8*(1-age/210);
          sprite(c,down,e.x,e.y,down.r*(1-age/820),this.options.skin||'painted-core');c.restore();
        }
      }
      if(e.type==='hit'&&source?.classId.startsWith('sig_'))drawContactSkill(c,e,source,age,sample.tick,this.options,f);
      else if(e.type!=='hit'&&!e.contact||detailed.has(e))impactMotif(c,e,source,age,this.options);
      const u=age/440,color=colors.get(e.sourceId)||'#64748b',category=e.feedback?.category;
      c.save();c.globalAlpha=1-u;
      const r=e.r?Math.max(1,e.r*u):2+11*u;
      if(e.kind==='arc'&&e.type==='hit'&&e.damage>0&&age<150&&e.fromX!=null){line(c,e.fromX,e.fromY,e.x,e.y,'#9a6b00',2.4);line(c,e.fromX,e.fromY,e.x,e.y,'#ffdc5e',1.1);}
      if(e.kind==='stretch'&&e.fromX!=null){line(c,e.fromX,e.fromY,e.x,e.y,'#7c4426',5);line(c,e.fromX,e.fromY,e.x,e.y,'#f9bf81',3);circle(c,e.x,e.y,6,'#f9bf81','#7c4426',1.2);}
      const punch=e.sourceClassId==='gomu_pirate'&&e.abilityId&&e.damage>0;
      if(e.type==='hit'){
        confirmedBurst(c,e,byId.get(e.sourceId),age,this.options);
        if(f.abilityRevision<7||e.kind==='arc'||e.reflected)drawSkillSignature(c,e,age,{...quality,color});
      }
      if(drawContact(c,e,age,{...quality,color,punch,primary:primary===e,detail:detailed.has(e)})){c.restore();continue;}
      const pathWarning=e.type==='awakening-path',portalWarning=e.kind==='portal-warning',warning=pathWarning||portalWarning||e.warning||/charge$/.test(e.kind);
      if(warning&&(!e.duration||now-e.at<=e.duration*1000/60)){c.save();c.setLineDash([4,3]);const range=e.r||60;if(portalWarning||e.kind==='current-release-charge')circle(c,e.x,e.y,range,null,color+'aa',.9);else line(c,e.x,e.y,e.endX??e.x+Math.cos(e.angle||0)*range,e.endY??e.y+Math.sin(e.angle||0)*range,color+'88',.8);c.restore();}
      if(e.type==='skill'&&age<120&&['beam','thermal'].includes(e.kind)&&e.endX!=null){c.save();c.globalAlpha*=1-age/120;const width=Math.max(.5,(e.r||1)*2);if(e.kind==='beam'&&source?.signature)c.globalAlpha*=.62;line(c,e.x,e.y,e.endX,e.endY,color,width);line(c,e.x,e.y,e.endX,e.endY,'#ffffff',width*.35);c.restore();}
      if(e.type!=='hit'){
        const marked=drawVisualEventPart(c,e,byId.get(e.sourceId),u/quality.trail);
        drawSkillSignature(c,e,age,{...quality,color,painted:marked});
      }
      if(e.halfAngle!=null&&e.r){c.beginPath();c.moveTo(e.x,e.y);c.arc(e.x,e.y,e.r,e.angle-e.halfAngle,e.angle+e.halfAngle);c.closePath();c.fillStyle=color+'1c';c.fill();c.strokeStyle=color;c.lineWidth=1.3;c.stroke();}
      if(e.kind==='punch-release'&&e.miss){const reach=e.r*Math.sin(Math.PI*u),x=e.x+Math.cos(e.angle)*reach,y=e.y+Math.sin(e.angle)*reach;line(c,e.x,e.y,x,y,'#7c4426',4);line(c,e.x,e.y,x,y,'#f9bf81',2);circle(c,x,y,4,'#f9bf81','#7c4426',1);}
      if(e.kind==='portal'&&e.fromX!=null){circle(c,e.fromX,e.fromY,10+u*11,null,color,2);circle(c,e.x,e.y,16-u*5,null,color,2);}
      if(e.type==='swap'){for(const point of [e.from?.left,e.from?.right,e.to?.left,e.to?.right].filter(Boolean))circle(c,point.x,point.y,Math.max(2,(e.r||9)*(1-u)),null,color,1.3);}
      if(e.type==='control-start'||e.type==='control-end'){const target=byId.get(e.targetId)||e;c.save();c.setLineDash([2,3]);circle(c,target.x,target.y,target.r||e.r||10,null,'#8a79aa',1.2);c.restore();}
      if(e.type==='skill'&&['hero-fist','sand_regent'].includes(e.kind)&&e.halfAngle!=null&&u<.5){const reach=(e.r||0)*Math.sin(Math.PI*Math.min(1,u*2)),a=e.angle||0,x=e.x+Math.cos(a)*reach,y=e.y+Math.sin(a)*reach,handR=Math.min(7,(e.r||0)*.09);line(c,e.x,e.y,x,y,e.kind==='hero-fist'?'#aa7555':'#ac9467',Math.max(1,handR*.65));drawHeroObject(c,{kind:e.kind==='hero-fist'?'hero-fist':'hero-sand-hand',x,y,r:handR,angle:a},{color},f.tick);}
      if(e.type==='part-break'&&!this.options.reduced){for(let i=0;i<(this.options.low?3:5);i++){const a=i*TAU/5+(e.seq||0)*.1,d=3+u*12;c.save();c.translate(e.x+Math.cos(a)*d,e.y+Math.sin(a)*d);c.rotate(a+u);c.fillStyle=color;c.fillRect(-1.2,-1,2.4,2);c.restore();}}
      if(e.kind==='sonic'){circle(c,e.x,e.y,r*.58,null,color,1.1);circle(c,e.x,e.y,r*.78,null,color,.7);}
      if(e.kind==='icewave')for(let i=0;i<8;i++){const a=i*TAU/8;line(c,e.x+Math.cos(a)*r*.8,e.y+Math.sin(a)*r*.8,e.x+Math.cos(a)*r,e.y+Math.sin(a)*r,'#0891b2',1.4);}
      if(e.kind==='hero-ignition'&&e.r){c.beginPath();c.arc(e.x,e.y,e.r,0,TAU);if(e.innerR>0){c.moveTo(e.x+e.innerR,e.y);c.arc(e.x,e.y,e.innerR,0,TAU,true);}c.fillStyle='#dd985b33';c.fill('evenodd');c.strokeStyle='#bd7848';c.lineWidth=1.1;c.stroke();}
      if(e.kind==='triad')for(let i=0;i<3;i++){c.beginPath();c.arc(e.x,e.y,r,i*TAU/3,i*TAU/3+1.2);c.strokeStyle=color;c.lineWidth=2.3;c.stroke();}
      if(e.kind==='charge')line(c,e.x,e.y,e.x+Math.cos(e.angle)*31,e.y+Math.sin(e.angle)*31,color,1);
      if(e.kind==='absorb'){
        // Inward motion distinguishes absorption from an outward impact ring.
        for(let i=0;i<(this.options.low?3:6);i++){const a=i*TAU/6+e.seq*.13,d=5+22*(1-u);line(c,e.x+Math.cos(a)*d,e.y+Math.sin(a)*d,e.x+Math.cos(a)*(d+5),e.y+Math.sin(a)*(d+5),color,1.6);}
      }else if(e.type==='block'){
        const defender=byId.get(e.sourceId),attacker=byId.get(e.targetId);
        const angle=defender&&attacker?Math.atan2(attacker.y-defender.y,attacker.x-defender.x):0;
        c.beginPath();c.arc(e.x,e.y,5+6*u,angle-1.1,angle+1.1);c.strokeStyle='#0e7490';c.lineWidth=3*(1-u)+.5;c.stroke();
      }
      if(e.type==='evo-ready'||e.type==='evo-activate'||e.type==='awakening-start'){c.save();c.setLineDash([3,3]);circle(c,e.x,e.y,6+u*18,null,e.type==='awakening-start'?'#ad8124':color,1.2);c.restore();}
      else if(!warning&&e.halfAngle==null&&!['beam','thermal'].includes(e.kind)&&!['absorb','guard'].includes(category))circle(c,e.x,e.y,r,null,e.type==='block'?'#0e7490':color,1.3);
      c.restore();
    }
    if(!final&&f.abilityRevision>=21)contacts315(c,f,players,sample.tick,this.fx,this.options);
    if(!final&&f.abilityRevision>=26)impacts321(c,f,players,sample.tick,this.options,reserved);
    if(f.abilityRevision>=20)render314(c,f,players,this.fx,now,this.options,final);
    if(!final&&f.abilityRevision>=19)receipts(c,this.fx,byId,f,now,this.options);
    if(!final&&f.abilityRevision>=24){
      rewards317(c,this.fx,byId,sample.tick,this.options);
      summonMarks317(c,byId,sample.tick);
    }
    if(f.mode==='duo')drawDuoMarks(c,f,players,this.options.playerId);
    if(!final&&f.abilityRevision>=28)overlay323(c,f,players,sample.tick,this.options);
    c.restore();drawWalls(c,f);
    c.setTransform(d,0,0,d,0,0);
    const burning=f.burning&&!f.done&&f.tick-(f.burningStartTick??1800)<54;
    const priority=b=>b.id===this.options.playerId?2:b.id===this.selected?1:0;
    const sorted=players.map(b=>b.id===final?.winner.id?{...b,...winnerPosition}:b).sort((a,b)=>priority(b)-priority(a));
    this.targets=sorted.map(b=>({id:b.id,x:ox+b.x*scale,y:oy+b.y*scale,r:b.r*scale}));
    const displayTick=Math.max(f.readoutTick??f.tick,now*.06);
    this.readout?.expire(displayTick);
    const clarity=this.readout?.view(displayTick,w);
    if(!final&&!f.done&&f.abilityRevision>=21&&players.some(b=>b.classId==='sig_slot')){
      c.save();c.translate(ox,oy);c.scale(scale,scale);
      reserved.push(...drawReels315(c,f,players,sample.tick,nextBalls,this.options,this.slotStations));
      c.restore();
    }
    if(!final&&!f.done&&f.abilityRevision>=25){
      pantryBanner318(c,players,sample.tick,ox+scale*f.width/2,oy+scale*f.height/2,scale*f.width,this.options);
    }
    this.placements=clarity&&(!final||end.age<1030)?
      drawClarity(c,clarity,sorted,{w,h,hudHeight,ox,oy,scale,dpr:d,burning,reserved},this.options):[];
    drawCombatHud(c,displayHealth(f,sample.next,sample.tick),w,hudHeight,now,this.hpTrail,this.selected||this.options.playerId,{...this.options,events:this.fx,clarity});
    if(burning){
      const centerY=hudHeight+Math.min(52,(h-hudHeight)*.16),size=Math.min(30,Math.max(18,w*.038));
      c.save();c.textAlign='center';c.textBaseline='middle';c.font=`900 ${size}px "Segoe UI","Malgun Gothic",sans-serif`;c.lineWidth=5;c.strokeStyle='#381c16';c.strokeText('버닝타임',w/2,centerY);c.fillStyle='#ffd8a5';c.fillText('버닝타임',w/2,centerY);c.restore();
    }
    if(!clarity){
      c.font='700 11px "Segoe UI","Malgun Gothic",sans-serif';c.textAlign='center';c.textBaseline='alphabetic';
      const labels=[];
      for(const b of sorted){
        if(final&&end.age>=1030)continue;
        const x=clamp(ox+b.x*scale,38,w-38),y=clamp(oy+(b.y+b.r)*scale+15,hudHeight+12,h-5);
        const label=String(b.name).slice(0,16),length=c.measureText(label).width+8;
        if(!priority(b)&&labels.some(p=>Math.abs(p.y-y)<15&&Math.abs(p.x-x)<(p.length+length)/2))continue;
        labels.push({x,y,length});c.fillStyle='#09111DE6';c.fillRect(x-length/2,y-11,length,14);c.fillStyle=b.id===this.options.playerId?'#9DDCFF':'#F2F7FF';c.fillText(label,x,y,length);
      }
      const damageBoxes=players.map(b=>({left:ox+(b.x-b.r)*scale-2,right:ox+(b.x+b.r)*scale+2,top:oy+(b.y-b.r)*scale-2,bottom:oy+(b.y+b.r)*scale+2}));
      for(const p of labels)damageBoxes.push({left:p.x-p.length/2,right:p.x+p.length/2,top:p.y-12,bottom:p.y+3});
      if(f.abilityRevision>=4){
        drawDamageLayer(c,f,this.fx,damageBoxes,{now,w,h,hudHeight,ox,oy,scale},this.options);
      }else for(const e of damageGroups(this.fx).sort((a,b)=>(b.damage||0)-(a.damage||0)||b.seq-a.seq)){
        const label=damageNumber(e,{width:w,initialMaxHp:byId.get(e.targetId)?.maxHp});if(!label)continue;
        const u=clamp((now-e.at)/760,0,1),{text}=label;
        const source=byId.get(e.sourceId)||f.balls.find(ball=>ball.id===e.sourceId);
        const lettering=damageLettering(label,source,e,u,this.options.reduced);
        const {color}=lettering;
        const movement=this.options.reduced?0:1-(1-u)**2;
        const pop=label.large&&!this.options.reduced?1+(.26+label.tier*.028)*Math.max(0,1-u*6)**2:1;
        const size=Math.min(w<540?37:58,Math.round(label.size*pop));
        const margin=Math.max(size,Math.min(w*.3,text.length*size*.32));
        const targetRadius=byId.get(e.targetId)?.r??15;
        const wantedX=clamp(ox+e.x*scale+lettering.dx+((e.seq%3)-1)*9+(label.large?(e.nx||0)*movement*18:0),margin,w-margin),wantedY=clamp(oy+(e.y-targetRadius)*scale-6+lettering.dy,hudHeight+size,h-8);
        c.font=lettering.font(size);
        const placed=placeDamageLabel({x:wantedX,y:wantedY,width:Math.min(w-12,c.measureText(text).width+7),height:size+4,bounds:{left:6,right:w-6,top:hudHeight+4,bottom:h-8}},damageBoxes);if(!placed)continue;const {x,y}=placed;
        c.save();c.globalAlpha=Math.min(1,(1-u)*2);
        if(this.options.low)lowDamageLabel(c,text,x,y,size,color,c.font);
        else{c.lineWidth=3.5;c.strokeStyle='#ffffff';c.strokeText(text,x,y);c.fillStyle=color;c.fillText(text,x,y);}c.restore();
      }
    }
    if(final)drawFinishTitle(c,final,end,{x:ox,y:oy,width:f.width*scale,height:f.height*scale});
    else if(f.mode==='duo')duoVerdict(c,f,w,h,hudHeight);
    else drawBattleOverlay(c,f,{width:w,height:h,hudHeight},now,this.fx,{...this.options,selected:this.selected});
  }
}

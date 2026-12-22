import {combatTarget} from './duo-target.js';
// Only the sampled frame defines danger, equipped shields and attack forms.
// Effects are transient receipts. Joining halfway needs no previous frame.
import {partImage} from './visual-assets.js';
const half=Math.PI/2,deg=Math.PI/180;
function sprite(c,b,key,x,y,w,h=w,angle=0,opacity=1){
  const img=partImage(b,key);
  if(!img)return;
  c.save();c.translate(x,y);c.rotate(angle);c.globalAlpha*=opacity;
  c.drawImage(img,-w/2,-h/2,w,h);c.restore();
}
function stroke(c,color,width){
  c.lineWidth=width+2;c.strokeStyle='#101428';c.stroke();
  c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function opening(c,b,o,d,tick,f){
  const axis=d.axis*half,r=o.r+4,z=b.signature.zone;
  const band=(angles,bright)=>{
    for(const key of ['outer','center']){
      const a=angles[key]*deg;
      c.beginPath();c.arc(o.x,o.y,r,axis-a,axis+a);
      stroke(c,key==='outer'?'#ffba38':'#fffad1',key==='outer'?2:bright?5:3.5);
    }
  };
  c.save();
  if(d.zone&&z){
    c.beginPath();c.rect(0,0,f.width,f.height);c.rect(z.left,0,z.right-z.left,z.bottom);
    c.clip('evenodd');band(d,false);c.restore();c.save();
    c.beginPath();c.rect(z.left,0,z.right-z.left,z.bottom);c.clip();band(d.zone,true);
  }else band(d,false);
  c.restore();
  const x=o.x,y=o.y+d.axis*r;
  sprite(c,b,'fencing_weak_wedge',x,y,24,15,axis+half);
  sprite(c,b,'fencing_precision_diamond',x,y,d.mark>=tick?20:14);
}
function silk(c,b,d,tick,f){
  const {x,y,r}=b;
  if(d.phase==='shell'){
    const shell=f.abilityRevision>=25?r*3.45:r*3;
    sprite(c,b,'eclosion_cocoon',x,y,shell,shell,0,f.abilityRevision>=25?1:.9);
    c.beginPath();c.arc(x,y,r+3,-half,-half+Math.PI*2*d.shell/100);stroke(c,'#a3fff3',2);
    if(f.abilityRevision>=24){
      for(const side of [-1,1]){
        sprite(c,b,side<0?'eclosion_wing_left':'eclosion_wing_right',x+side*r*.94,y-r*.35,.78*r,r*1.8,side*.24,.58);
        c.beginPath();c.moveTo(x+side*r*.44,y-r*1.22);
        c.lineTo(x+side*r*.66,y-r*.75);c.lineTo(x+side*r*.95,y-r*.91);c.lineTo(x+side*r*1.1,y-r*.42);
        stroke(c,d.end-tick<18?'#fffad0':'#bffffa',1.7);
      }
    }
    c.beginPath();c.moveTo(x-5,y-r);c.lineTo(x+2,y-r*.5);c.lineTo(x-4,y-3);
    c.globalAlpha*=Math.max(0,1-Math.min(d.shell/100,(d.end-tick)/48));stroke(c,'white',1);
  }else if(d.phase==='adult'&&f.abilityRevision>=21){
    const age=tick-d.opened,unfold=Math.max(0,Math.min(1,age/12));
    if(f.abilityRevision>=25&&age>=0&&age<18){
      c.save();c.globalAlpha*=1-age/18;
      c.beginPath();c.arc(x,y,r*(1.15+age/10),0,2*Math.PI);stroke(c,'#ffeeb8',2.5);c.restore();
    }
    const charge=tick<d.flightEnd?d.wings:0;
    for(const side of [-1,1]){
      const live=charge===2||(charge===1&&side===1);
      const px=x+side*r*(1.16+.14*unfold),py=y-r*.32;
      const size=r*(1.15+.83*unfold);
      sprite(c,b,side<0?'eclosion_wing_left':'eclosion_wing_right',px,py,size,size,0,live?1:f.abilityRevision>=24?.4:.72);
      if(live)sprite(c,b,'eclosion_wing_eye',px,py-r*.64,r*.86);
    }
    const hit=d.graze;
    if(hit?.wing&&tick>=hit.at&&tick<hit.at+18){
      c.save();c.translate(hit.x,hit.y);c.rotate(hit.wing===2?-.85:.85);
      c.globalAlpha*=1-(tick-hit.at)/18;
      c.beginPath();c.moveTo(-r*2.6,-r*.3);c.quadraticCurveTo(-r,r*.65,r*2.6,-r*.5);
      stroke(c,hit.wing===2?'#7dfff8':'#ff88f6',5);
      c.strokeStyle='white';c.lineWidth=1.7;c.stroke();c.restore();
    }
    if(age>=0&&age<48){
      if(age<18)sprite(c,b,'eclosion_silk_rupture',x,y,r*(2.6+age*.22),r*(2.6+age*.22),0,1-age/18);
      c.fillStyle='#cefff9';c.lineWidth=3;c.strokeStyle='#0e3d4d';c.lineJoin='round';
      c.font='bold 12px system-ui';c.textAlign='center';c.textBaseline='middle';
      const tx=Math.max(30,Math.min(f.width-30,x)),ty=y<r+24?y+r+12:y-r-12;
      c.strokeText('완전 우화',tx,ty);c.fillText('완전 우화',tx,ty);
    }
  }else if(d.wings){
    if(d.wings===2)sprite(c,b,'eclosion_wing_left',x-r*1.13,y-r*.26,r*1.8);
    sprite(c,b,'eclosion_wing_right',x+r*1.13,y-r*.26,r*1.8);
  }else if(tick>=d.ready)sprite(c,b,'eclosion_wing_eye',x,y-r,14);
}
function shield(c,b,d,tick,f){
  const {x,y,r}=b,side=x>f.width/2?-1:1;
  // The link is a solid badge, not a ring. Keep both it and the shield
  // outside the eyes, including the one guard tick before the form flips.
  const sign=y<2.4*r?1:-1;
  const dx=x+side*r*(d.form?1.16:.91),dy=y+sign*r*(d.form?.94:.65);
  if(d.interlock){
    const badge=d.form?r*1.56:r*3.15;
    sprite(c,b,'polarity_interlock_ready',d.form?Math.max(.82*r,Math.min(f.width-.82*r,x)):x,
      d.form?y+sign*1.72*r:y,badge);
  }
  if(d.form==='attack'){
    c.beginPath();c.arc(x,y,r+3,-half,-half+Math.PI*2*Math.max(0,d.formTicks)/(d.formDuration||180));
    stroke(c,'#ff9f48',2);
    return;
  }
  const size=r*(d.form?1.06:1.38);
  if(!d.interlock||!d.form)sprite(c,b,'polarity_'+d.guard+'_shield',dx,dy,size,size,0,!d.remaining?.28:tick<d.lock?.6:1);
  if(d.pair){c.beginPath();c.arc(dx,dy+10,3,0,Math.PI*2);stroke(c,'white',1.8)}
}
const stamps=['drop','flower','diamond'];
function strips(c,b,o,d,tick,f){
  const ink=d.stamp;
  if(ink&&tick>=ink.from&&tick<ink.until)sprite(c,b,'paint_stamp_'+stamps[ink.pattern],o.x,o.y+(o.y>2*o.r?-o.r:o.r),18);
  for(const l of d.strips){
    if(tick>=l.end)continue;
    const m=(l.lo+l.hi)*.5,len=l.hi-l.lo,live=tick>=l.arm;
    const x=[m,f.width,m,0][l.side],y=[0,m,f.height,m][l.side];
    const key='paint_brush_strip'+['','_flower','_diamond'][l.pattern];
    c.save();c.translate(x,y);c.rotate(l.side*half);
    if(d.fringe&&ink&&tick>=ink.from&&tick<ink.until&&live&&l.kind!=='repeat'){
      c.save();c.setLineDash([1.5,2]);c.lineWidth=2;c.strokeStyle='#fff';
      for(const sign of [-1,1]){
        const limit=(l.side%2?f.height:f.width);
        const direction=sign*(l.side>1?-1:1);
        const fringe=Math.min(14,direction>0?limit-l.hi:l.lo);
        c.beginPath();c.moveTo(sign*len/2,5);c.lineTo(sign*(len/2+fringe),5);c.stroke();
      }
      c.restore();
    }
    c.beginPath();c.rect(-len/2,0,len,19);c.clip();
    sprite(c,b,key,0,8,len,18,0,live?1:.38);
    if(!live){
      c.beginPath();
      for(let X=-len/2-5;X<len/2;X+=7){c.moveTo(X,12);c.lineTo(X+6,2)}
      stroke(c,'#ffffff',1.2);
    }else{
      if(l.kind!=='original')c.setLineDash(l.kind==='repeat'?[2,3]:[8,4]);
      c.beginPath();c.moveTo(-len/2,4);c.lineTo(len/2,4);stroke(c,'#fff',1.8);
    }
    c.restore();
  }
}
// The consumed strip is absent from the snapshot. Reconstruct only the two
// matching emblems from the authoritative pattern and paid print receipt.
function printed(c,b,target,e,age,f){
  const pattern=stamps[e.pattern];
  if(!pattern||!target?.alive)return;
  const side=target.x<2*target.r?1:target.x>f.width-2*target.r?-1:1;
  const key='paint_stamp_'+pattern;
  c.save();c.globalAlpha*=1-age*.75;
  for(const [x,y] of [[e.x-e.nx*6,e.y-e.ny*6],[target.x+side*.92*target.r,target.y+(target.y<45?1:-1)*target.r]]){
    c.beginPath();c.arc(x,y,10+age*5,0,Math.PI*2);
    stroke(c,['#61f6ff','#ff96c6','#ffe476'][e.pattern],2);
    sprite(c,b,key,x,y,20);
  }
  c.restore();
}

// Draw the shell in the core slot. Keep a visible silhouette even on a cold cache.
export function cocoon318(c,b,tick,f){
  if(!(f.abilityRevision>=25)||b.classId!=='sig_eclosion'||b.four?.phase!=='shell')return false;
  c.save();
  c.fillStyle='#406782';c.beginPath();c.ellipse(0,0,b.r*.91,b.r*1.21,0,0,Math.PI*2);c.fill();
  silk(c,{...b,x:0,y:0},b.four,tick,f);
  c.restore();
  return true;
}
export function silkBehind317(c,b,tick,f){
  if(f.abilityRevision>=24&&b.classId==='sig_eclosion'&&b.four?.phase&&!(f.abilityRevision>=25&&b.four.phase==='shell')){
    c.save();silk(c,b,b.four,tick,f);c.restore();
  }
}
export function render314(c,f,players,fx,now,opts,final){
  if(!final)for(const b of players){
    const d=b.four,o=combatTarget(b,players,d?.stamp?.targetId);
    if(!d||!o)continue;
    c.save();
    if(d.axis)opening(c,b,o,d,f.tick,f);
    if(!(f.abilityRevision>=24)&&b.classId==='sig_eclosion'&&d.phase)silk(c,b,d,f.tick,f);
    if(d.guard)shield(c,b,d,f.tick,f);
    if(d.strips)strips(c,b,o,d,f.tick,f);
    c.restore();
  }
  if(f.abilityRevision>=24)for(const e of fx){
    if(!e.perfect||e.kind!=='paint-pop'||now<e.at||now-e.at>=240)continue;
    if(!fx.some(hit=>hit.type==='hit'&&hit.damage>0&&hit.reward317==='print'&&
        hit.sourceId===e.sourceId&&hit.targetId===e.targetId&&hit.rootAttackId===e.rootAttackId))continue;
    const owner=players.find(p=>p.id===e.sourceId);
    if(owner)printed(c,owner,players.find(p=>p.id===e.targetId),e,(now-e.at)/240,f);
  }
  if(opts.effects===false)return;
  for(const e of fx){
    if(e.type!=='skill'||!/^((fencing|eclosion|polarity|paint)-)/.test(e.kind))continue;
    const u=(now-e.at)/240;
    if(u<0||u>=1)continue;
    const b=players.find(p=>p.id===e.sourceId);if(!b)continue;
    c.save();
    if(b.four?.form&&e.kind.startsWith('polarity-')){
      c.beginPath();c.rect(-80,-80,f.width+160,f.height+160);
      c.moveTo(b.x+b.r,b.y);c.arc(b.x,b.y,b.r,0,Math.PI*2);c.clip('evenodd');
    }
    c.globalAlpha*=1-u*u;c.translate(e.x,e.y);
    const a=Math.atan2(e.ny||0,e.nx||0),w=34+24*u;
    switch(e.kind){
      case 'fencing-touch':
        c.rotate(a);
        if(!opts.low)sprite(c,b,'fencing_rapier_trail',-15,0,48,22);
        sprite(c,b,'fencing_rapier',-10+4*u,0,36,36,Math.PI/4);
        sprite(c,b,'fencing_hit_flash',0,0,e.precise?w*1.3:w);break;
      case 'eclosion-graze':sprite(c,b,'eclosion_graze_crescent',0,0,e.large?w*1.65:w,w,u);break;
      case 'eclosion-rupture':sprite(c,b,'eclosion_silk_rupture',0,0,1.5*w);break;
      case 'polarity-switch':sprite(c,b,'polarity_switch_arc',0,0,w,w,u*Math.PI);break;
      case 'polarity-wave':sprite(c,b,'polarity_interlock_wave',0,0,1.5*w,1.5*w,a);break;
      case 'paint-pop':
        c.rotate(a-half);
        sprite(c,b,e.perfect?'paint_perfect_print':'paint_burst',0,-w*.36,e.perfect?w*1.6:w,w);break;
    }
    c.restore();
  }
}

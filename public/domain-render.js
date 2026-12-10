import {DOMAINS} from './packages/content/domains.js';
import {domainPolygon} from './packages/content/domain-geometry.js';
import {CLASSES} from './packages/content/classes.js';
import {effectTier} from './effect-tiers.js';
import {drawParticle} from './particle-sprites.js';
const TAU=Math.PI*2;
function path(c,points){c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();}
function stroke(c,x,y,x2,y2){c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();}
function ring(c,x,y,r){c.beginPath();c.arc(x,y,r,0,TAU);c.stroke();}
const patternKind=family=>['time','history','orbit','bank','beat','air'].includes(family)?'dial':
  ['wall','scrap','part','mass','anvil','turret','domino'].includes(family)?'tiles':
  ['roots','blood','tentacle','embers','cold','mark','sand'].includes(family)?'branches':
  ['swap','portal','space','thread','refraction','copy'].includes(family)?'lattice':'lanes';

// One cache per ArenaView. No RAF, audio nodes or timers are owned here.
export class DomainPaint{
  constructor(){this.key='';this.regions=[];}
  reset(){this.key='';this.regions=[];}
  geometry(frame){
    const d=frame.domain;if(!d?.regions?.length){this.reset();return [];}
    const b=d.bounds,key=`${frame.id}/${d.revision}/${b.left}/${b.top}/${b.right}/${b.bottom}`;
    if(key!==this.key){this.key=key;this.regions=d.regions.map(region=>{const points=domainPolygon(d,region.ownerId);return {...region,points,extent:points.length?{left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))}:null};});}
    return this.regions;
  }
  draw(c,frame,{low=false,reduced=false}={}){
    const regions=this.geometry(frame),bounds=frame.domain?.bounds;if(!bounds)return;
    for(const region of regions){
      if(!region.points.length)continue;const def=DOMAINS[region.profileId],color=CLASSES[region.profileId]?.color||'#64748b';
      c.save();path(c,region.points);c.clip();c.fillStyle=color+'0d';c.fillRect(bounds.left,bounds.top,bounds.right-bounds.left,bounds.bottom-bounds.top);
      c.strokeStyle=color+'26';c.lineWidth=.65;
      const pattern=patternKind(def?.family),a=region.anchor,spacing=low?48:32;
      if(pattern==='dial'){
        for(const r of [32,64,96,128,160,192])ring(c,a.x,a.y,r);
        for(let i=0;i<12;i++){const t=i*TAU/12;stroke(c,a.x+Math.cos(t)*47,a.y+Math.sin(t)*47,a.x+Math.cos(t)*61,a.y+Math.sin(t)*61);}
      }else for(let y=Math.max(bounds.top,bounds.top+Math.floor((region.extent.top-bounds.top)/spacing)*spacing);y<region.extent.bottom;y+=spacing)for(let x=Math.max(bounds.left,bounds.left+Math.floor((region.extent.left-bounds.left)/spacing)*spacing);x<region.extent.right;x+=spacing){
        if(pattern==='tiles'){c.strokeRect(x+4,y+4,spacing-8,spacing-8);}
        else if(pattern==='lattice'){stroke(c,x,y+spacing/2,x+spacing/2,y);stroke(c,x+spacing/2,y,x+spacing,y+spacing/2);stroke(c,x+spacing,y+spacing/2,x+spacing/2,y+spacing);}
        else if(pattern==='branches'){stroke(c,x+spacing/2,y+spacing,x+spacing/2,y);stroke(c,x+spacing/2,y+spacing*.55,x+spacing*.18,y+spacing*.3);stroke(c,x+spacing/2,y+spacing*.35,x+spacing*.82,y+spacing*.12);}
        else {stroke(c,x,y+spacing*.5,x+spacing*.8,y+spacing*.5);stroke(c,x+spacing*.65,y+spacing*.4,x+spacing*.8,y+spacing*.5);}
      }
      // The entrance moves only a pale decorative sweep inside its territory.
      const age=frame.tick-region.startedAt;
      if(age>=0&&age<44&&!reduced&&!low){
        const fade=1-age/44,ultimate=region.grade>=20||frame.balls.some(b=>b.id===region.ownerId&&effectTier(b.level)===4);
        const radius=11+age*4.2;
        c.save();c.globalAlpha=fade*.58;c.strokeStyle=color;c.lineWidth=2.2;
        ring(c,a.x,a.y,radius);
        c.strokeStyle=ultimate?'#cd9332':color;c.lineWidth=1.15;
        ring(c,a.x,a.y,radius*.84);
        if(ultimate)drawParticle(c,'twirl',color,a.x,a.y,radius*1.6,radius*1.6,.55);
        c.restore();
      }
      c.restore();path(c,region.points);c.strokeStyle=color+'88';c.lineWidth=.7;c.stroke();
      const live=frame.domain.regions.find(r=>r.ownerId===region.ownerId),guide=live?.guide;
      if(guide)drawDomainHazard(c,{...guide,ownerId:region.ownerId},frame,this,{low,reduced});
      if(live?.palm?.r)drawDomainHazard(c,{...live.palm,shape:'sector',ownerId:region.ownerId},frame,this,{low,reduced});
      if(live?.storage?.length){c.save();path(c,region.points);c.clip();c.strokeStyle=color;c.lineWidth=.8;for(const point of live.storage)ring(c,point.x,point.y,3.5);c.restore();}
    }
    // A narrow stable boundary, never a damaging wall or flashing full screen.
    if(frame.domain.mode!=='rumble'&&regions.length===2){const x=(bounds.left+bounds.right)/2;c.save();c.strokeStyle='#475569';c.lineWidth=1.25;stroke(c,x,bounds.top,x,bounds.bottom);c.setLineDash([3,4]);c.strokeStyle='#ffffff';c.lineWidth=.6;stroke(c,x,bounds.top,x,bounds.bottom);c.restore();}
  }
  clip(c,frame,ownerId){const points=this.geometry(frame).find(r=>r.ownerId===ownerId)?.points;if(!points?.length)return false;path(c,points);c.clip();return true;}
}

function hazardPath(c,o){
  c.beginPath();
  if(o.shape==='line'){
    // The capsule includes round endpoints, exactly like authority geometry.
    const angle=Math.atan2(o.y2-o.y,o.x2-o.x),r=o.lineR??o.r;
    c.arc(o.x,o.y,r,angle+Math.PI/2,angle+Math.PI*1.5);c.arc(o.x2,o.y2,r,angle-Math.PI/2,angle+Math.PI/2);c.closePath();
  }else if(o.shape==='sector'){c.moveTo(o.x,o.y);c.arc(o.x,o.y,o.r,o.angle-o.halfAngle,o.angle+o.halfAngle);c.closePath();}
  else {c.arc(o.x,o.y,o.r,0,TAU);if(o.shape==='ring'){c.moveTo(o.x+o.innerR,o.y);c.arc(o.x,o.y,o.innerR,0,TAU,true);}}
}
export function drawDomainHazard(c,o,frame,paint,{resolved=false,reduced=false,low=false}={}){
  const ownerId=o.ownerId??o.sourceId,owner=frame.balls.find(b=>b.id===ownerId),color=CLASSES[owner?.classId]?.color||'#475569';
  c.save();if(!paint.clip(c,frame,ownerId)){c.restore();return;}
  for(const segment of o.segments?.length?o.segments:[o]){
    const shape={...o,...segment,segments:undefined};
    const ultimate=effectTier(owner?.level)===4;
    hazardPath(c,shape);
    c.fillStyle=color+(resolved?'3d':ultimate?'25':'1a');c.fill('evenodd');
    c.strokeStyle=color;c.lineWidth=resolved?2.3:1.65;c.setLineDash(resolved?[]:[4,2]);c.stroke();
    if(ultimate&&!low&&!reduced&&resolved){
      c.save();c.clip('evenodd');
      const size=Math.min(80,Math.max(12,(shape.lineR??shape.r)*2.4));
      drawParticle(c,'flare',color,shape.x,shape.y,size,size,.74);
      c.restore();
    }
  }
  c.restore();
}

export function drawDomainMorph(c,b,tick,{reduced=false}={}){
  const state=b.awakeningState;if(state?.status!=='active'||!state.domainId)return;
  const def=DOMAINS[b.classId],pattern=patternKind(def?.family),r=b.r,color=b.color||CLASSES[b.classId]?.color||'#475569';
  c.save();c.beginPath();c.arc(0,0,r*.98,0,TAU);c.clip();
  // Armor and transformed facial/energy seams remain inside the real hit body.
  c.fillStyle='#14233488';c.strokeStyle=color;c.lineWidth=1.2;
  if(pattern==='tiles')for(const side of [-1,1]){c.beginPath();c.moveTo(side*r*.95,-r*.45);c.lineTo(side*r*.48,-r*.68);c.lineTo(side*r*.42,r*.55);c.lineTo(side*r*.92,r*.72);c.closePath();c.fill();c.stroke();}
  else if(pattern==='branches')for(let i=0;i<5;i++){const angle=i*TAU/5-r*.01;c.beginPath();c.moveTo(Math.cos(angle)*r*.45,Math.sin(angle)*r*.45);c.quadraticCurveTo(Math.cos(angle+.3)*r*.7,Math.sin(angle+.3)*r*.7,Math.cos(angle)*r,Math.sin(angle)*r);c.stroke();}
  else if(pattern==='dial'){ring(c,0,0,r*.83);const a=reduced?-.7:tick*.025;stroke(c,0,0,Math.cos(a)*r*.7,Math.sin(a)*r*.7);stroke(c,0,0,Math.cos(a+2)*r*.5,Math.sin(a+2)*r*.5);}
  else if(pattern==='lattice'){c.rotate(Math.PI/4);c.strokeRect(-r*.63,-r*.63,r*1.26,r*1.26);stroke(c,-r,-r*.25,r,r*.25);}
  else {c.beginPath();c.moveTo(-r,-r*.5);c.lineTo(-r*.45,-r*.15);c.lineTo(-r*.6,r*.6);c.lineTo(-r,r*.4);c.fill();c.stroke();c.beginPath();c.moveTo(r,-r*.5);c.lineTo(r*.45,-r*.15);c.lineTo(r*.6,r*.6);c.lineTo(r,r*.4);c.fill();c.stroke();}
  if(b.level>=18){c.strokeStyle='#fff9dc';c.lineWidth=.8;ring(c,0,0,r*.92);}
  c.restore();
}

// Dedicated label sprites in CSS pixels. The arena owns a single bounded
// cache shared with the legacy renderer. Popping scales a sprite, not a font.
import {damageNumber,damageLettering,damageGroups,placeDamageLabel} from './combat-feedback.js';

export const LABEL_LIMIT=96;
export const LABEL_BYTES=8*1024*1024;
const cache=new Map();
let retainedBytes=0;
export function rememberLabel(key,make){
  const cached=cache.get(key);
  if(cached)return cached.label;
  const label=make();
  const bytes=label.canvas?label.canvas.width*label.canvas.height*4:0;
  if(bytes>LABEL_BYTES)return label;
  while(cache.size>=LABEL_LIMIT||retainedBytes+bytes>LABEL_BYTES){
    const oldest=cache.keys().next().value;
    retainedBytes-=cache.get(oldest).bytes;
    cache.delete(oldest);
  }
  cache.set(key,{label,bytes});
  retainedBytes+=bytes;
  return label;
}
export function labelCount(){return cache.size;}
export function labelBytes(){return retainedBytes;}
const fallback='900 {size}px "Arial Black","Segoe UI",sans-serif';
const lilita='400 {size}px "Lilita One", "Arial Black", sans-serif';
let activeFace=fallback;
export const digitsReady=globalThis.document?.fonts?.load('400 32px "Lilita One"','0123456789')
  .then(faces=>{if(faces.length)activeFace=lilita;return faces.length>0;}).catch(()=>false);

function textRuns(text,size,face){
  const korean=text.match(/^[가-힣]+/u)?.[0];
  const runs=[];
  if(korean)runs.push({text:korean,font:'900 '+Math.max(10,Math.round(size*.79))+'px "Malgun Gothic",system-ui,sans-serif'});
  const digits=text.slice(korean?.length||0).trim();
  if(digits)runs.push({text:digits,font:face.replace('{size}',size)});
  return runs;
}

// The final stroke fits inside the measured box including italic overhang.
// An explicit face is used only by the local comparison sheet.
export function labelSprite(label,dpr=1,face=activeFace){
  const {text,size,color}=label;
  const key=['v33',face,dpr,text,size,color].join('/');
  return rememberLabel(key,()=>{
    const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
    const stroke=Math.max(2.6,size*.132),depth=Math.max(1,size*.058),pad=Math.ceil(stroke*.65)+1;
    const runs=textRuns(text,size,face);
    let left=0,right=0,ascent=0,descent=0,advance=0;
    for(const run of runs){
      c.font=run.font;
      const m=c.measureText(run.text);
      run.x=advance;
      left=Math.min(left,advance-m.actualBoundingBoxLeft);
      right=Math.max(right,advance+m.actualBoundingBoxRight);
      ascent=Math.max(ascent,m.actualBoundingBoxAscent);
      descent=Math.max(descent,m.actualBoundingBoxDescent);
      advance+=m.width+size*.18;
    }
    const width=Math.ceil(right-left+2*pad),height=Math.ceil(ascent+descent+2*pad+depth);
    canvas.width=width*dpr;canvas.height=height*dpr;
    c.scale(dpr,dpr);c.translate(pad-left,pad+ascent);
    c.lineJoin='round';c.textBaseline='alphabetic';
    const ink=c.createLinearGradient(0,-ascent,0,descent);
    ink.addColorStop(0,'#ffffff');ink.addColorStop(.23,label.grade>=3?'#ffe98b':'#ffffff');
    ink.addColorStop(.46,color);ink.addColorStop(1,color);
    for(const run of runs){
      c.font=run.font;
      c.lineWidth=stroke;c.strokeStyle='#0c192e';
      c.strokeText(run.text,run.x,depth);c.strokeText(run.text,run.x,0);
      c.fillStyle=ink;c.fillText(run.text,run.x,0);
    }
    return {canvas,width,height};
  });
}

function burst(c,box,age,accent){
  if(age>=.23)return;
  const progress=age/.23;
  c.save();
  c.translate(box.x,box.y-box.height/2);
  c.globalAlpha*=1-progress;c.strokeStyle=accent;c.lineWidth=2.6;
  const rx=box.width*(.35+progress*.42),ry=box.height*(.34+progress*.38);
  c.beginPath();c.ellipse(0,0,rx,ry,-.12,0,2*Math.PI);c.stroke();
  for(let i=0;i<6;i++){
    const theta=Math.PI*(i+.2)/3;
    const x=rx*Math.cos(theta),y=ry*Math.sin(theta);
    c.beginPath();c.moveTo(x,y);c.lineTo(1.26*x,1.26*y);c.stroke();
  }
  c.restore();
}

export function drawDamageLayer(c,frame,events,boxes,{now,w,h,hudHeight,ox,oy,scale},opts){
  const compact=opts.low||opts.reduced;
  const dpr=opts.low?1:Math.min(2,Math.ceil(globalThis.devicePixelRatio||1));
  const bounds={left:5,right:w-5,top:hudHeight+3,bottom:h-4};
  if(bounds.bottom<=bounds.top||bounds.right<=bounds.left)return;
  const rows=[];
  for(const e of damageGroups(events)){
    const target=frame.balls.find(b=>b.id===(e.type==='block'?e.sourceId:e.targetId));
    const label=damageNumber(e,{width:w,initialMaxHp:target?.maxHp,abilityRevision:frame.abilityRevision});
    if(!label)continue;
    const priority=label.dot?-1:label.support?0:1+label.grade;
    rows.push({label,e,target,priority});
  }
  rows.sort((a,b)=>b.priority-a.priority||b.label.amount-a.label.amount||b.e.seq-a.e.seq);
  const max=opts.low?8:w<540?12:18;
  c.save();c.beginPath();c.rect(0,hudHeight,w,h-hudHeight);c.clip();
  for(const {label,e,target} of rows.slice(0,max)){
    const u=Math.max(0,Math.min(1,(now-e.at)/760));
    const source=frame.balls.find(b=>b.id===e.sourceId);
    const lettering=damageLettering(label,source,e,u,opts.reduced);
    const sprite=labelSprite(label,dpr);
    const zoom=Math.min(lettering.pop,(w-12)/sprite.width,(h-hudHeight-8)/sprite.height);
    const width=sprite.width*zoom,height=sprite.height*zoom;
    const x=ox+e.x*scale+lettering.dx+(((e.seq||0)%3)-1)*9;
    const y=oy+(e.y-(target?.r||15))*scale-7+lettering.dy;
    const box=placeDamageLabel({x,y,width,height,bounds},boxes);
    if(!box)continue;
    c.globalAlpha=Math.min(1,(1-u)*2.55);
    if(label.grade>=3&&!compact)burst(c,box,u,lettering.accent);
    c.drawImage(sprite.canvas,box.left,box.top,width,height);
  }
  c.restore();
}

// Dedicated label sprites in CSS pixels. The arena owns a single bounded
// cache shared with the legacy renderer. Popping scales a sprite, not a font.
import {damageNumber,damageLettering,damageGroups,placeDamageLabel} from './combat-feedback.js';
import {numberFont} from './clarity-themes.js';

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
let rushReady=false;
export const rushDigitsReady=globalThis.document?.fonts?.load('italic 800 32px "Barlow Condensed"','0123456789')
  .then(faces=>rushReady=faces.length>0).catch(()=>false);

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
  if(label.theme){
    const {theme,grade,icon,marker}=label;
    const font=theme.face==='round'?face.replace('{size}',size):numberFont(theme.face,size);
    const key=['v34',theme.id,theme.face,theme.outline,theme.motif,font,rushReady,text,size,grade,color,icon,marker,dpr].join('/');
    return rememberLabel(key,()=>signatureSprite(label,dpr,font));
  }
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

// Reserve a gutter around the measured glyphs. Thin motif strokes never run
// through a digit or the decimal point, even with a substitute system font.
function motif(c,id,w,h,color){
  const line=(...points)=>{
    c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.stroke();
  };
  c.strokeStyle=color;c.fillStyle=color;c.lineWidth=1.5;c.lineCap='round';
  const x=w-4,y=h-4;
  switch(id){
    case 'crimson':line(x-6,6,x-4,1);line(x-2,8,x,5);break;
    case 'frost':line(4,9,4,4,10,4);line(x-6,y,x,y,x,y-5);break;
    case 'bolt':line(x-3,9,x+2,2);line(x-9,6,x-6,2);break;
    case 'mace':c.fillStyle='#db834a';c.fillRect(x-17,y-1,13,2);c.fillRect(x-2,y-1,2,2);break;
    case 'seed':c.beginPath();c.ellipse(x-2,4,3,1.7,-.6,0,2*Math.PI);c.fill();break;
    case 'blade':c.strokeStyle='#f4f5ff';c.beginPath();c.arc(x-6,10,7,-1.3,.15);c.stroke();break;
    case 'portal':line(6,5,3,5,3,y,6,y);line(x-3,5,x,5,x,y,x-3,y);break;
    case 'summoner':c.strokeStyle='#5d42ab';line(9,y,x-5,y);break;
    case 'crystal':line(w*.4,5,w*.5,2,w*.6,5);break;
    case 'beam':line(x-3,h*.5,x+3,h*.5);line(1,h*.5,6,h*.5);break;
    case 'cue_master':c.beginPath();c.arc(x-2,5,2.4,0,2*Math.PI);c.fillStyle='white';c.fill();c.stroke();break;
    case 'scrap_mech':c.strokeStyle='#465674';line(10,3,6,3,3,6,3,11);line(x-7,y,x-3,y,x,y-3,x,y-7);break;
    case 'prism':c.strokeStyle='#6da9ff';line(2,9,6,3);c.strokeStyle='#fa7bcb';line(x-2,y,x+2,y-6);break;
    case 'gravity':c.beginPath();c.moveTo(w*.21,y-1);c.quadraticCurveTo(w*.45,y+2,w*.79,y-1.5);
      c.lineWidth=3;c.strokeStyle='#30204f';c.stroke();c.lineWidth=1.4;c.strokeStyle=color;c.stroke();break;
    case 'hourglass':for(let i=0;i<5;i++)line(w*.5-8+4*i,2,w*.5-8+4*i,i===2?6:4);break;
    case 'gomu_pirate':line(3,h*.42,2,h*.5,3,h*.58);line(x,h*.42,x+1,h*.5,x,h*.58);break;
    case 'muhahan':c.lineWidth=1;line(7,3,x-4,3);line(7,y,x-4,y);break;
  }
}
function signatureSprite(label,dpr,font){
  const {text,size,color,theme,marker,icon}=label;
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d');
  const stretch=theme.face==='heavy'?1.1:theme.face==='rush'?.91:1;
  const depth=theme.face==='heavy'?2:1;
  const extra=(marker||'')+(icon==='star'?'★':icon==='gear'?'⚙':icon==='shield'?'⬟':'');
  const iconSize=Math.max(10,Math.round(size*.56));
  const iconWidth=extra?iconSize*extra.length+3:0;
  c.font=font;
  const m=c.measureText(text),pad=8;
  const width=Math.ceil((m.actualBoundingBoxLeft+m.actualBoundingBoxRight)*stretch+2*pad+iconWidth);
  const height=Math.ceil(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent+2*pad+depth);
  canvas.width=Math.ceil(width*dpr);canvas.height=Math.ceil(height*dpr);c.scale(dpr,dpr);
  c.save();c.translate(pad+iconWidth+m.actualBoundingBoxLeft*stretch,pad+m.actualBoundingBoxAscent);
  c.scale(stretch,1);c.font=font;c.lineJoin='round';c.textBaseline='alphabetic';
  const stroke=size<20?4:5.5;
  c.strokeStyle='#f9fbffdb';c.lineWidth=stroke+2;c.strokeText(text,0,depth);c.strokeText(text,0,0);
  c.strokeStyle='#0a0e1c';c.lineWidth=stroke;c.strokeText(text,0,depth);
  c.strokeStyle=theme.outline;c.strokeText(text,0,0);
  c.fillStyle=color;c.fillText(text,0,0);c.restore();
  if(extra){
    c.textBaseline='middle';c.font='900 '+iconSize+'px "Segoe UI Symbol",sans-serif';
    c.strokeStyle=theme.outline;c.lineWidth=3;c.strokeText(extra,pad,height/2,iconWidth-2);
    c.fillStyle=color;c.fillText(extra,pad,height/2,iconWidth-2);
  }
  if(!label.support)motif(c,theme.id,width,height,color);
  return {width,height,canvas};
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

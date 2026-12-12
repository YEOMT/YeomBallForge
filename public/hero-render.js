// Canvas representation of authoritative HERO objects. All attack outlines
// use the snapshot's radius/segment; decorative marks never create geometry.
import {drawCueBall} from './visual-parts.js';

const TAU=Math.PI*2,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const HERO_INSIGNIA=Object.freeze({
fuse_bomber:'M-.28-.1 A.29.29 0 1 0 .28-.1 L.13-.27 H-.13 Z M0-.27 Q.3-.45.35-.23 M.31-.41 L.38-.48',
spark_alchemist:'M-.33-.32 H-.12 V-.08 L.03.3 H-.46 L-.33-.08 Z M.18.34 L.35-.26 M.22-.25 Q.14-.45.35-.48 Q.53-.29.35-.26',
ember_pact:'M-.32-.05 L-.44-.4 L-.15-.19 L0-.35 L.16-.19 L.44-.4 L.32-.05 L.23.28 L0 .41 L-.23.28 Z M-.2-.04 L-.06.02 M.06.02 L.2-.04',
tai_chi:'M-.35.13 Q-.48-.35.05-.39 Q.5-.3.34.13 Q.2.43-.03.13 Q-.25-.22-.4.08 M-.1.27 Q.08.48.32.3',
bubble_crafter:'M-.23-.18 A.24.24 0 1 0-.22-.18 M.09.03 A.21.21 0 1 0 .1.03 M.17-.36 A.12.12 0 1 0 .18-.36',
iceberg_sculptor:'M-.4.32 L-.24-.23 L-.02-.06 L.1-.43 L.4.32 Z M-.24-.23 L-.17.32 M.1-.43 L.12.32 L.3.02',
magnet_lord:'M-.3-.34 V.05 Q-.3 .4 0 .4 Q.3.4.3.05 V-.34 H.14 V.06 Q.14 .23 0 .23 Q-.14.23-.14.06 V-.34 Z M-.3-.12 H-.14 M.14-.12 H.3',
photon_disc:'M-.4 0 A.4.22 0 1 0 .4 0 A.4.22 0 1 0-.4 0 M-.2 0 A.2.1 0 1 0 .2 0 A.2.1 0 1 0-.2 0 M-.35-.28 L-.23-.36 M.25.31 L.4.23',
volt_yoyo:'M-.4-.33 L-.15-.02 L-.35.24 L.14.12 M.14.02 A.23 .23 0 1 0 .15 .02 M.22.04 L.12.23 H.27 L.18.4',
sand_regent:'M-.35.32 L-.4-.06 Q-.37-.2-.3-.07 L-.24.04 V-.24 Q-.16-.37-.1-.22 V-.03 L-.04-.35 Q.04-.43.09-.29 V.01 L.2-.24 Q.28-.3.3-.16 L.24.1 L.39.03 Q.52.11.37.3 Z',
scrap_mech:'M-.2-.32 H.2 L.26.06 L.12.32 H-.14 L-.27.05 Z M-.42-.25 L-.32-.35 L-.28-.03 L-.42.03 Z M.33.1 L.46.05 L.4.36 L.28.3 Z M-.14-.09 L.14-.09',
domino_builder:'M-.43-.2 L-.24-.25 L-.09.33 L-.3.38 Z M-.05-.32 L.15-.34 L.19.29 L-.03.3 Z M.23-.2 L.41-.3 L.5.14 L.31.22 Z M-.36.03 L-.18-.02 M-.04 0 L.17-.01 M.28 0 L.45-.09',
symbiote:'M-.24.2 Q-.53.12-.39-.34 Q-.05-.54-.18-.12 M.24.2 Q.53.12.39-.34 Q.05-.54.18-.12 M-.27.07 L0 .35 L.27.07 M-.15.1 L-.03.16 M.03.16 L.15.1',
gulper:'M-.37-.08 Q-.39-.35 0-.4 Q.39-.35.37-.08 L.3.3 Q0 .5-.3.3 Z M-.25.04 Q0-.07.25.04 Q.24 .35 0 .36 Q-.24.35-.25.04 Z M-.18-.2 L-.12-.2 M.12-.2 L.18-.2',
burrower:'M-.34-.1 L-.17-.34 L.2-.32 L.34-.08 L.25.3 L-.25.3 Z M-.4-.06 L.4-.06 M-.17.04 A.1 .1 0 1 0 -.16 .04 M.13.04 A.1 .1 0 1 0 .14 .04 M-.46.28 L-.34.4 M.34.4 L.46.28',
flash_draw:'M-.4.35 L.3-.38 L.38-.3 L-.34.4 Z M-.24.1 L-.04.31 M-.39-.3 L-.2-.21 M.2.22 L.44.1',
duel_guard:'M0-.43 L.1-.25 L.07.18 L.24.18 V.26 H-.24 V.18 H-.07 L-.1-.25 Z M0 .26 V.43 M-.34-.13 L-.28.12 M.34-.13 L.28.12',
crescent_reaper:'M-.2.43 L.03-.35 M-.06-.32 Q.3-.58.47-.16 Q.22-.35-.1-.12 M-.19.16 L-.03.2',
infinity_adept:'M-.43 0 Q-.23-.37 0 0 Q.25.37.43 0 Q.25-.37 0 0 Q-.23.37-.43 0 M-.3-.36 Q0-.53.3-.36 M-.3.36 Q0 .53 .3 .36',
chronarch:'M0-.4 A.4.4 0 1 0 .01-.4 M0-.26 V.03 L.23-.09 M-.3 0 H-.24 M0 .24 V.3 M.24 0 H.3 M-.45-.36 L-.35-.28',
room_surgeon:'M-.43 0 Q0-.45.43 0 Q0 .45-.43 0 Z M-.28.28 L.25-.28 M-.36.22 L-.22.36 M.2-.32 L.3-.22 M-.09-.15 H.09 M0-.24 V-.06',
trickster:'M-.34-.08 L-.41-.37 L-.12-.21 L0-.42 L.17-.2 L.43-.37 L.35-.05 Z M-.27.05 Q0 .23.27.05 L.23.28 Q0 .5-.23.28 Z M-.14.24 L.14.24',
turret_engineer:'M-.34.25 L-.24-.08 L.09-.19 L.33-.02 L.28.25 Z M.1-.16 L.43-.39 L.48-.26 L.18-.02 M-.25.25 L-.4.4 M.23.25 L.4.4 M-.14.02 H.08',
thread_puppet:'M-.3-.38 H.3 M0-.48 V-.24 M-.25-.38 L-.18.03 M.25-.38 L.18.03 M-.12-.08 A.12.12 0 1 0 .12-.08 A.12.12 0 1 0-.12-.08 M-.13.04 L.13.04 L.14.29 H-.14 Z M-.13.09 L-.3.2 M.13.09 L.3.2 M-.08.29 L-.16.45 M.08.29 L.16.45',
one_punch:'M-.39-.1 L-.29-.3 L-.11-.35 L.1-.32 L.29-.18 L.36.1 L.15.34 L-.22.37 L-.4.2 Z M-.29-.13 L.13-.15 M-.29.02 H.19 M-.25.17 L.14.15 M.26-.14 L.15.1',
cue_master:'M-.41.38 L.4-.42 M-.4-.06 A.21.21 0 1 0 .02-.06 A.21.21 0 1 0-.4-.06 M.15.18 A.15 .15 0 1 0 .45 .18 A.15 .15 0 1 0 .15 .18',
wall_runner:'M-.4-.43 V.43 M-.4-.17 H-.28 M-.4.13 H-.28 M-.1-.25 A.1.1 0 1 0 .1-.25 A.1.1 0 1 0-.1-.25 M0-.05 L-.2.14 L.05.2 L.31.4 M0-.05 L.25.02 L.43-.16 M.05.2 L-.15.4',
balloon_brawler:'M0-.43 Q.38-.42.38-.06 Q.38.22.09.34 L.16.43 H-.16 L-.09.34 Q-.38.22-.38-.06 Q-.38-.42 0-.43 Z M-.2-.18 Q-.2-.3-.08-.33 M-.16-.03 L-.05.03 M.05.03 L.16-.03',
});
const circle=(c,x,y,r,fill,stroke,w=1)=>{c.beginPath();c.arc(x,y,Math.max(.01,r),0,TAU);if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke();}};
const line=(c,x,y,x2,y2,col,w)=>{c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=col;c.lineWidth=w;c.stroke();};
const polygon=(c,r,n,inner=r)=>{c.beginPath();for(let i=0;i<n*2;i++){const a=i*Math.PI/n,d=i%2?inner:r;i?c.lineTo(Math.cos(a)*d,Math.sin(a)*d):c.moveTo(d,0);}c.closePath();};
export const HERO_OBJECT_KINDS=Object.freeze(['bomb','powder','bubble','ice','magnetic-field','disc','yoyo-head','yoyo-line','sand-hand','scrap-blade','drill','domino','tentacle-tip','tentacle-body','spit','burrow-path','draw-path','guard','reaper-tip','space-barrier','time-field','room-zone','spring','anvil','turret','turret-shot','puppet','puppet-arm','puppet-thread','fist','cue','wall-path','needle','metal','horn','spark','path'].map(k=>'hero-'+k));
export function heroGeometry(o){
  if(!o?.kind?.startsWith('hero-'))return null;
  if(![o.x,o.y,o.r??0].every(Number.isFinite))return null;
  if(Number.isFinite(o.x2)&&Number.isFinite(o.y2))return {kind:'capsule',x:o.x,y:o.y,x2:o.x2,y2:o.y2,r:Math.max(0,o.lineR??o.r??0)};
  if(Number.isFinite(o.halfAngle)&&Number.isFinite(o.angle))return {kind:'sector',x:o.x,y:o.y,r:Math.max(0,o.r??0),angle:o.angle,halfAngle:o.halfAngle};
  return {kind:'circle',x:o.x,y:o.y,r:Math.max(0,o.r??0)};
}
const zones=new Set(['powder','magnetic-field','space-barrier','time-field','room-zone']);
function partHealth(c,o,x=o.x,y=o.y,r=o.r){if(Number.isFinite(o.hp)&&o.maxHp>0){const width=clamp(r*1.6,8,32);c.fillStyle='#354854';c.fillRect(x-width/2,y+r+2,width,2);c.fillStyle='#94c4b2';c.fillRect(x-width/2,y+r+2,width*clamp(o.hp/o.maxHp,0,1),2);}}
export function drawHeroObject(c,o,b,tick=0){
  const geometry=heroGeometry(o);if(!geometry)return false;
  const kind=o.kind.slice(5),col=b?.color||'#526e80',warning=!!o.warning,r=Math.max(.01,o.r??0),angle=o.angle||0;
  c.save();c.lineJoin='round';c.lineCap='round';
  if(!o.returning&&Array.isArray(o.waypoints)){
    // These are the server's fixed route points, not another collision body.
    const points=o.waypoints.slice(Math.max(0,o.waypoint||0),3).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
    if(points.length){c.save();c.setLineDash([2,4]);let from=o;for(const point of points){
      line(c,from.x,from.y,point.x,point.y,col+'55',.65);circle(c,point.x,point.y,1.6,null,col+'99',.8);
      // The route remains a centreline. Only the authority's separate blade
      // reach extends beyond it; each reflected segment keeps its own heading.
      if(warning&&kind==='path'&&Number.isFinite(o.tipReach)&&o.tipReach>0){const dx=point.x-from.x,dy=point.y-from.y,length=Math.hypot(dx,dy);if(length>1e-6){const x2=point.x+dx/length*o.tipReach,y2=point.y+dy/length*o.tipReach;c.save();c.setLineDash([]);line(c,point.x,point.y,x2,y2,col+'22',r*2);c.setLineDash([2,2]);line(c,point.x,point.y,x2,y2,col+'aa',1);circle(c,x2,y2,r,null,col+'66',.7);c.restore();}}
      from=point;
    }c.restore();}
  }
  if(warning){c.setLineDash([4,3]);c.globalAlpha=.72;}
  if(geometry.kind==='capsule'){
    const {x,y,x2,y2,r:lineR}=geometry;
    const rope=kind==='puppet-thread',tentacle=kind==='tentacle-body';
    // A non-damaging thread remains a thin visible connector; if the server
    // sends an active capsule (e.g. awakened yoyo), its full width is outlined.
    line(c,x,y,x2,y2,tentacle?'#496b61':kind==='ice'?'#74b1c9':col+(warning?'66':'b0'),Math.max(.7,lineR*2));
    line(c,x,y,x2,y2,tentacle?'#9fc2a2':rope?'#d0e0db':kind==='puppet-arm'?'#dfc4a0':'#f2f7ed',Math.max(.35,lineR*.45));
    if(['burrow-path','draw-path','wall-path'].includes(kind)){
      circle(c,x2,y2,lineR,null,col,1);const a=Math.atan2(y2-y,x2-x),d=Math.min(5,Math.hypot(x2-x,y2-y)/4);line(c,x2,y2,x2-Math.cos(a-.5)*d,y2-Math.sin(a-.5)*d,col,1);line(c,x2,y2,x2-Math.cos(a+.5)*d,y2-Math.sin(a+.5)*d,col,1);
    }
    partHealth(c,o,(x+x2)/2,(y+y2)/2,lineR);c.restore();return true;
  }
  if(geometry.kind==='sector'){
    c.beginPath();if(o.halfAngle<Math.PI)c.moveTo(o.x,o.y);c.arc(o.x,o.y,r,angle-o.halfAngle,angle+o.halfAngle);c.closePath();c.fillStyle=col+(warning?'12':'27');c.fill();c.strokeStyle=col;c.lineWidth=warning?1:1.6;c.stroke();
    if(kind==='powder'){if(Number.isFinite(o.innerR)){c.setLineDash([]);circle(c,o.x,o.y,clamp(o.innerR,0,r),o.phase==='inner-fire'?'#db935b55':null,'#bd844f',1.1);}else for(let i=0;i<7;i++){const a=angle+((i/6)*2-1)*Math.min(o.halfAngle,Math.PI)*.86,d=r*(.3+(i%3)*.18);circle(c,o.x+Math.cos(a)*d,o.y+Math.sin(a)*d,Math.min(1.4,r*.05),'#b69460');}}
    c.restore();return true;
  }
  if(zones.has(kind)){
    circle(c,o.x,o.y,r,col+'0d',col+(warning?'88':'bb'),warning?1:1.4);
    if(kind==='time-field'){circle(c,o.x,o.y,r*.68,null,'#8b7aaf',.7);line(c,o.x,o.y,o.x+Math.cos(angle)*r*.51,o.y+Math.sin(angle)*r*.51,'#74628e',1.4);line(c,o.x,o.y,o.x,o.y-r*.34,'#74628e',1);for(let i=0;i<4;i++){const a=i*TAU/4;line(c,o.x+Math.cos(a)*r*.82,o.y+Math.sin(a)*r*.82,o.x+Math.cos(a)*r*.94,o.y+Math.sin(a)*r*.94,col,.8);}}
    else if(kind==='magnetic-field'){const polarity=o.polarity??o.phase,inward=polarity==='pull'||polarity==='attract'||polarity===-1;for(let i=0;i<4;i++){const a=i*TAU/4,d=r*(inward?.35:.72),tip=inward?-.15:.15;line(c,o.x+Math.cos(a)*d,o.y+Math.sin(a)*d,o.x+Math.cos(a)*(d+r*tip),o.y+Math.sin(a)*(d+r*tip),col,1.2);}line(c,o.x-r*.14,o.y,o.x+r*.14,o.y,col,1.4);if(!inward)line(c,o.x,o.y-r*.14,o.x,o.y+r*.14,col,1.4);}
    else if(kind==='room-zone'){for(let i=0;i<4;i++){const a=i*TAU/4;line(c,o.x+Math.cos(a)*r*.78,o.y+Math.sin(a)*r*.78,o.x+Math.cos(a)*r,o.y+Math.sin(a)*r,col,1.6);}circle(c,o.x,o.y,2,col);}
    else if(kind==='powder'){for(let i=0;i<7;i++){const a=i*2.4,d=r*(.25+(i%3)*.19);circle(c,o.x+Math.cos(a)*d,o.y+Math.sin(a)*d,Math.min(1.4,r*.05),'#b69460');}}
    else{c.beginPath();c.arc(o.x,o.y,r*.86,angle-.9,angle+.9);c.strokeStyle='#aabacb';c.lineWidth=2;c.stroke();}
    c.restore();return true;
  }
  if(kind==='cue'&&drawCueBall(c,o,b)){
    partHealth(c,o);c.restore();return true;
  }
  c.translate(o.x,o.y);c.rotate(angle);
  switch(kind){
    case 'bomb': circle(c,0,0,r,warning?'#756a6666':'#3a454d',col,1);circle(c,-r*.24,-r*.25,r*.22,'#92a0a5');line(c,0,-r*.7,r*.12,-r*.96,'#d0a46d',1.5);if(o.phase==='armed'||o.ready){circle(c,r*.12,-r*.93,r*.12,(tick%24<12)?'#f0c66b':'#b85b42');}break;
    case 'bubble': circle(c,0,0,r,'#c4e5df48','#68a5ad',1.5);c.beginPath();c.arc(0,0,r*.76,-2.8,-1.7);c.strokeStyle='#ffffff';c.lineWidth=Math.max(1,r*.09);c.stroke();break;
    case 'ice': polygon(c,r,5,r*.87);c.fillStyle='#a5d0decc';c.fill();c.strokeStyle='#4f8da9';c.lineWidth=1.2;c.stroke();line(c,-r*.45,-r*.7,r*.18,r*.75,'#edfaff',1.7);line(c,r*.18,r*.75,r*.64,-r*.3,'#c5e9ea',1);break;
    case 'disc': circle(c,0,0,r,'#284a5a','#77d3d5',1.7);circle(c,0,0,r*.57,'#e3f4eb','#9ce1de',.8);break;
    case 'yoyo-head': if(b){const distance=Math.hypot(o.x-b.x,o.y-b.y);c.save();c.rotate(-angle);line(c,0,0,b.x-o.x,b.y-o.y,'#887859',.7);c.restore();}circle(c,0,0,r,'#a8b9d4','#596f91',1.3);line(c,-r*.8,0,r*.8,0,'#e2d594',2);break;
    case 'sand-hand':case 'fist': {polygon(c,r,5,r*.86);c.fillStyle=kind==='sand-hand'?'#cbb078':'#ce8e70';c.fill();c.strokeStyle=kind==='sand-hand'?'#8b754e':'#845941';c.lineWidth=1.3;c.stroke();for(let i=-1;i<=1;i++)line(c,-r*.42,i*r*.3,r*.45,i*r*.3,'#f0d4a0',Math.max(.5,r*.08));break;}
    case 'scrap-blade': polygon(c,r,4,r*.46);c.fillStyle='#8da5a5';c.fill();c.strokeStyle='#405864';c.lineWidth=1.3;c.stroke();line(c,-r*.6,-r*.2,r*.6,r*.2,'#e4e8cf',1);break;
    case 'drill':c.beginPath();c.moveTo(r,0);c.lineTo(-r*.65,-r*.65);c.lineTo(-r*.65,r*.65);c.closePath();c.fillStyle='#8daba7';c.fill();c.strokeStyle='#3b5966';c.lineWidth=1.3;c.stroke();for(let i=0;i<3;i++){const x=-r*.5+i*r*.36,w=(r-x)*.34;line(c,x,-w,x+r*.22,w,'#d8e4cb',1.2);}break;
    case 'domino': c.fillStyle='#c5c7b4';c.fillRect(-r*.48,-r*.8,r*.96,r*1.6);c.strokeStyle=col;c.strokeRect(-r*.48,-r*.8,r*.96,r*1.6);line(c,-r*.48,0,r*.48,0,col,.8);circle(c,0,-r*.4,r*.13,col);circle(c,0,r*.4,r*.13,col);break;
    case 'tentacle-tip':case 'horn': polygon(c,r,3,r*.8);c.fillStyle=kind==='horn'?'#dba774':'#7ea38a';c.fill();c.strokeStyle=kind==='horn'?'#865341':'#3c675a';c.lineWidth=1.3;c.stroke();break;
    case 'spit': circle(c,0,0,r,'#accb8d','#4e8059',1);circle(c,-r*.2,-r*.25,r*.25,'#e4eac0');break;
    case 'guard': c.beginPath();c.arc(0,0,r,-Math.PI*.35,Math.PI*.35);c.strokeStyle=o.ready?'#d8be7d':'#a5b5bd';c.lineWidth=2;c.stroke();line(c,-r*.4,-r*.45,r*.4,r*.45,col,1.6);break;
    case 'reaper-tip': c.beginPath();c.arc(-r*.25,0,r*.73,-1.6,1.6);c.strokeStyle='#526b7c';c.lineWidth=Math.max(1,r*.22);c.stroke();c.beginPath();c.arc(-r*.25,0,r*.70,-1.5,1.5);c.strokeStyle='#d8e7dd';c.lineWidth=Math.max(.5,r*.09);c.stroke();break;
    case 'spring': c.beginPath();for(let i=0;i<7;i++){const x=-r*.7+i*r*.23,y=(i%2?1:-1)*r*.47;i?c.lineTo(x,y):c.moveTo(x,y);}c.strokeStyle='#7a8b99';c.lineWidth=2;c.stroke();line(c,r*.7,-r*.7,r*.7,r*.7,col,2);break;
    case 'anvil': c.beginPath();c.moveTo(-r*.9,-r*.5);c.lineTo(r*.9,-r*.5);c.lineTo(r*.55,-r*.1);c.lineTo(r*.1,r*.15);c.lineTo(r*.4,r*.6);c.lineTo(-r*.5,r*.6);c.lineTo(-r*.2,r*.15);c.lineTo(-r*.65,-r*.1);c.closePath();c.fillStyle='#6a7780';c.fill();c.strokeStyle='#364b5c';c.lineWidth=1;c.stroke();break;
    case 'turret': {const growth=clamp(o.growth||0,0,2),barrel=r*(.6+growth*.15);circle(c,0,0,r,'#718386','#3e5561',1.2);c.fillStyle='#a8b8b8';c.fillRect(-r*.1,-r*.24,barrel,r*.48);c.strokeStyle=col;c.strokeRect(-r*.1,-r*.24,barrel,r*.48);circle(c,0,0,r*.36,'#d7d2a3','#4e6570',.8);for(let i=0;i<growth;i++)line(c,-r*.5,-r*.45+i*r*.9,-r*.24,-r*.45+i*r*.9,'#dce8ce',1.3);if(o.warning||o.ready)line(c,r*.35,-r*.12,barrel-r*.12,-r*.12,'#f4e6ab',1.7);break;}
    case 'puppet-arm':case 'puppet': polygon(c,r,6,r*.82);c.fillStyle='#b99b76';c.fill();c.strokeStyle='#6b6359';c.lineWidth=1;c.stroke();if(kind==='puppet-arm'){for(let i=-1;i<=1;i++)line(c,-r*.4,i*r*.3,r*.45,i*r*.3,'#efd8b3',1.3);}else{circle(c,r*.25,-r*.28,r*.1,'#374555');circle(c,r*.25,r*.28,r*.1,'#374555');line(c,-r*.3,-r*.5,-r*.3,r*.5,'#e1c6a2',1);}break;
    case 'cue': circle(c,0,0,r,'#f4f2df','#849595',1.1);circle(c,r*.2,-r*.2,r*.38,'#526874');circle(c,r*.23,-r*.24,r*.13,'#eaf1e7');break;
    case 'needle':case 'metal':case 'turret-shot':case 'spark': polygon(c,r,kind==='metal'?4:3,kind==='metal'?r*.6:r*.4);c.fillStyle=kind==='needle'?'#baa1c3':kind==='metal'?'#b6c1bf':kind==='spark'?'#df9b57':'#d9bf80';c.fill();c.strokeStyle=col;c.lineWidth=.7;c.stroke();break;
    default: circle(c,0,0,r,warning?null:col+'44',col,1);break;
  }
  // Part HP is attached to the object and does not masquerade as player HP.
  if(Number.isFinite(o.hp)&&o.maxHp>0){c.rotate(-angle);const width=clamp(r*1.6,8,32),y=r+2;c.fillStyle='#354854';c.fillRect(-width/2,y,width,2);c.fillStyle='#94c4b2';c.fillRect(-width/2,y,width*clamp(o.hp/o.maxHp,0,1),2);}
  c.restore();return true;
}
export function drawHeroState(c,b){
  const hero=b.hero;if(!hero)return;
  // Resource dots and damage/regrowth indicators follow actual snapshot data.
  const value=Number(hero.resource),max=Number(hero.resourceMax);
  if(Number.isFinite(value)&&max>0&&max<=4){for(let i=0;i<max;i++){const a=-Math.PI*.8+i*Math.PI*.6/Math.max(1,max-1);circle(c,Math.cos(a)*b.r*.72,Math.sin(a)*b.r*.72,Math.max(1,b.r*.09),i<value?'#eee3b1':'#485b6166','#172b38',.5);}}
  if(Array.isArray(hero.parts)&&hero.parts.length){hero.parts.slice(0,4).forEach((part,i)=>{const a=(i/hero.parts.length)*TAU+.2;c.save();if(!(part.hp>0))c.setLineDash([1,2]);c.beginPath();c.arc(0,0,b.r*.84,a,a+.35);c.strokeStyle=part.hp>0?'#bfd2bf':'#737b84';c.lineWidth=1.4;c.stroke();c.restore();});}
  if(hero.phase==='burrow'||hero.phase==='burrowing'){c.save();c.setLineDash([2,2]);circle(c,0,0,b.r,null,'#8f8467',1);c.restore();}
}

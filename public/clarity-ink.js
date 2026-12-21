import {damageLettering} from './combat-feedback.js';
import {labelSprite} from './damage-ink.js';
import {readableOpacity} from './impact-followthrough.js';

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export const separated=(a,b)=>a.left>=b.right+2||a.right<=b.left-2||a.top>=b.bottom+2||a.bottom<=b.top-2;
const directions=[[1,-1],[0,-1],[-1,-1],[1,0],[-1,0],[1,1],[-1,1],[0,1]];
const boxAt=(x,y,w,h)=>({x,y,left:x-w/2,top:y-h/2,right:x+w/2,bottom:y+h/2});

// Screen-space reservations protect bodies and names before any damage is
// drawn. Keep a good direction for the whole cast, even after it leaves a wall.
export function reserveNear(origin,w,h,bounds,occupied,{anchor,player=false,cast=false}={}){
  if(w>bounds.right-bounds.left||h>bounds.bottom-bounds.top)return null;
  const {x,y,r}=origin;
  const order=player?[7,5,6,1,3,4,0,2]:cast?[0,1,2,3,4,5,6,7]:[1,2,0,4,3,6,5,7];
  if(anchor!=null)order.unshift(anchor);
  for(const lift of [0,h+4,2*(h+4)]){
    for(const dir of order){
      const [dx,dy]=directions[dir];
      const gap=player?10:8;
      const offset=dy?r*.38+w*.32:r+gap+w/2+lift;
      const px=clamp(x+dx*offset,bounds.left+w/2,bounds.right-w/2);
      const py=clamp(y+dy*(r+gap+h/2+lift),bounds.top+h/2,bounds.bottom-h/2);
      const box=boxAt(px,py,w,h);
      if(!occupied.every(o=>separated(o,box)))continue;
      if(!player&&!cast&&Math.hypot(px-x,py-y)>r+Math.max(50,w*.65))continue;
      occupied.push(box);return {...box,anchor:dir};
    }
  }
  // Near a corner an impact can lie on the inside edge of a moving body.
  // Try the nearest free edge of a protected box before using the HUD.
  if(!player&&!cast){
    const xs=new Set([x]),ys=new Set([y]);
    for(const o of occupied){
      xs.add(o.left-3-w/2);xs.add(o.right+3+w/2);
      ys.add(o.top-3-h/2);ys.add(o.bottom+3+h/2);
    }
    let nearest=null,limit=r+Math.max(55,w*.65);
    for(const px of xs)for(const py of ys){
      const distance=Math.hypot(px-x,py-y);
      if(distance>limit)continue;
      const box=boxAt(px,py,w,h);
      if(box.left<bounds.left||box.right>bounds.right||box.top<bounds.top||box.bottom>bounds.bottom)continue;
      if(!occupied.every(o=>separated(o,box)))continue;
      nearest=box;limit=distance;
    }
    if(nearest){occupied.push(nearest);return nearest;}
  }
  return null;
}
function castBadge(c,text,size,theme,box,w,h,age,duration,reduced){
  c.save();c.translate(box.x,box.y);
  const scale=reduced?1:.88+.12*Math.min(1,age/80);
  c.scale(scale,scale);c.globalAlpha*=clamp((duration-age)/180,0,1);
  c.beginPath();c.roundRect(-w/2,-h/2,w,h,Math.min(h*.33,9));
  c.fillStyle=theme.outline;c.fill();c.fillStyle='#050813a6';c.fill();
  c.strokeStyle=theme.color;c.lineWidth=1.4;c.stroke();
  c.textAlign='center';c.textBaseline='middle';c.fillStyle=theme.color;
  c.fillText(text,0,.6,w-9);c.restore();
}

export function drawClarity(c,info,players,{w,h,hudHeight,ox,oy,scale,dpr,burning,reserved},opts){
  const occupied=[],placements=[];
  for(const {x,y,size,height=size*.41} of reserved??[])occupied.push(boxAt(ox+x*scale,oy+y*scale,size*scale,height*scale));
  const bounds={left:3,top:hudHeight+4,right:w-3,bottom:h-3};
  const at=b=>({x:ox+b.x*scale,y:oy+b.y*scale,r:b.r*scale});
  const small=w<540;
  if(burning)occupied.push(boxAt(w/2,hudHeight+Math.min(52,(h-hudHeight)*.16),small?102:166,small?24:38));
  c.save();c.textBaseline='middle';c.textAlign='center';
  for(const b of players){
    const {x,y,r}=at(b);
    occupied.push(boxAt(x,y,2*r+10,2*r+10));
  }
  const font=' "Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif';
  c.font='800 '+(small?11:14)+'px'+font;
  if(!info.duo)for(const b of players){
    const marker=info.markers.get(b.id);
    const text=(marker?marker+' ':'')+b.name;
    const width=Math.min(c.measureText(text).width+11,w*.38),height=small?17:21;
    const box=reserveNear(at(b),width,height,bounds,occupied,{player:true});
    if(!box)continue;
    c.beginPath();c.roundRect(box.left,box.top,width,height,5);
    c.fillStyle=b.id===opts.playerId?'#163c86f2':'#172337e8';c.fill();
    c.fillStyle='#f5faff';c.fillText(text,box.x,box.y+.5,width-7);
    placements.push({...box,type:'player',sourceId:b.id,text});
  }
  function cast(e){
    const owner=players.find(b=>b.id===e.sourceId);
    if(!owner)return;
    const big=e.priority>=4,size=small?(big?16:14):(big?22:18);
    const marker=info.markers.get(e.sourceId);
    const text=(marker?marker+' ':'')+e.name+'!';
    c.font='900 '+size+'px'+font;
    const width=Math.min(c.measureText(text).width+16,w-10),height=size+10;
    const box=reserveNear(at(owner),width+2,height+2,bounds,occupied,{anchor:e.group.anchor,cast:true});
    if(!box){info.fallback.set(e.sourceId,text);return;}
    e.group.anchor=box.anchor;
    castBadge(c,text,size,e.theme,box,width,height,e.age,e.duration,opts.reduced);
    placements.push({...box,type:'cast',text,sourceId:e.sourceId});
  }
  function damage(e,secondary){
    const {label}=e;
    const marker=info.markers.get(e.sourceId);
    const age=e.age/e.duration;
    const {pop,dx,dy}=damageLettering(label,null,e,age,opts.reduced);
    const sprite=labelSprite({...label,marker},opts.low?1:Math.max(2,Math.ceil(dpr)));
    const factor=Math.min(pop,((small?.52:.38)*w)/sprite.width)*(secondary?.89:1);
    const width=sprite.width*factor,height=sprite.height*factor;
    const target=players.find(b=>b.id===e.targetId);
    const r=(target?.r??17)*scale;
    const x=ox+e.x*scale+dx,y=oy+e.y*scale+dy;
    const other=players.find(b=>b.id===e.sourceId);
    const side=target&&other&&(target.x!==other.x?target.x<other.x:target.id<other.id);
    const preferred=side==null?undefined:secondary?(side?6:5):(side?2:0);
    const box=reserveNear({x,y,r},width,height,bounds,occupied,{anchor:e.group.anchor??preferred});
    if(!box){
      if(!secondary&&!info.fallback.has(e.sourceId))info.fallback.set(e.sourceId,label.text);
      return;
    }
    e.group.anchor=box.anchor;
    c.save();c.globalAlpha*=(secondary?.76:1)*(e.opacity??(info.revision>=8?
      readableOpacity(e.age,e.duration):opts.reduced?1:clamp((1-age)*3.2,0,1)));
    c.drawImage(sprite.canvas,box.left,box.top,width,height);c.restore();
    placements.push({...box,type:'damage',text:label.text,sourceId:e.sourceId,targetId:e.targetId});
  }
  const primary=[],secondary=[];
  for(const e of info.flights)(primary.some(p=>p.targetId===e.targetId)?secondary:primary).push(e);
  for(const e of primary)if(e.label.large||e.label.critical||e.kind==='wallslam')damage(e,false);
  for(const e of info.casts)cast(e);
  for(const e of primary)if(!e.label.large&&!e.label.critical&&e.kind!=='wallslam')damage(e,false);
  for(const e of secondary)damage(e,true);
  c.restore();
  return placements;
}

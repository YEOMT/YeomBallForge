// Both duels and DUO use the same three passes and HUD. All coordinates are
// authoritative world units. Animation reads the playback tick, including on
// a seek, and never advances a mechanic or retains a reference to an enemy.
import {partImage,resolveBallVisual} from './visual-assets.js';

export const five321=new Set(['sig_iai','sig_siege','sig_angler','sig_bido','sig_judge']);
const tau=2*Math.PI;
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
const unit=n=>clamp(n,0,1);
const active=(t,at,duration)=>at!=null&&at<=t&&t<at+duration;
const still=o=>o.low||o.reduced||o.effects===false;
const enemy=(players,id)=>players.find(p=>p.id===id);
const swing=(x,y,a,len)=>[x+Math.cos(a)*len,y+Math.sin(a)*len];
function sprite(c,b,key,x,y,size,angle=0,alpha=1,flip=false){
  const name=b.classId.slice(4)+'_'+key;
  const image=partImage(b,name);
  if(!image||!(size>0&&alpha>0))return;
  const [u,v]=resolveBallVisual(b).anchors[name].pivot;
  c.save();c.translate(x,y);c.rotate(angle);
  if(flip)c.scale(-1,1);
  c.globalAlpha*=unit(alpha);
  c.drawImage(image,-size*u,-size*v,size,size);c.restore();
}
function ring(c,x,y,r,color,width,progress=1){
  if(!(progress>0&&r>0))return;
  c.beginPath();c.arc(x,y,r,-tau/4,(unit(progress)-.25)*tau);
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function line(c,x,y,x2,y2,color,width){
  c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function text(c,label,x,y,font,width,color){
  c.font='900 '+font+'px system-ui,"Malgun Gothic",sans-serif';
  c.textAlign='center';c.textBaseline='middle';
  c.strokeStyle='#101426';c.lineWidth=font*.28;c.lineJoin='round';
  c.strokeText(label,x,y,width);c.fillStyle=color;c.fillText(label,x,y,width);
}
// Only interpolate coordinates of the same traveller on the same leg.
// Never pull a warning, result, target or form from a later packet.
export function interpolate321(b,next,alpha){
  if(!b.four||!next?.four||!(alpha>0)||!five321.has(b.classId))return b;
  const key={sig_siege:'bullets',sig_angler:'hooks',sig_bido:'knives'}[b.classId];
  if(!b.four[key]?.length||!next.four[key]?.length)return b;
  const items=b.four[key].map(p=>{
    const q=next.four[key].find(n=>n.id===p.id&&n.phase===p.phase&&n.start===p.start);
    if(!q)return p;
    const v={...p,x:p.x+(q.x-p.x)*alpha,y:p.y+(q.y-p.y)*alpha};
    if(p.ex!=null&&q.ex!=null){
      v.ex=p.ex+(q.ex-p.ex)*alpha;v.ey=p.ey+(q.ey-p.ey)*alpha;
    }
    return v;
  });
  return {...b,four:{...b.four,[key]:items}};
}

function lane(c,{x,y,x2,y2,r},tint,stroke,solid=false){
  c.save();c.lineCap='round';
  line(c,x,y,x2,y2,tint,r*2);
  line(c,x,y,x2,y2,'#17132d99',solid?4:2.3);
  if(!solid)c.setLineDash([5,3]);
  line(c,x,y,x2,y2,stroke,solid?2.5:1.15);
  c.restore();
}
function iaiGround(c,b,d,t){
  for(const l of d.lines??[]){
    if(!active(t,d.eyeAt,d.due+6-d.eyeAt))continue;
    const fire=t>=d.due;
    lane(c,l,fire?'#132046a6':'#1fabfc43','#fff',fire);
    const a=Math.atan2(l.y2-l.y,l.x2-l.x);
    for(const [x,y,angle] of [[l.x,l.y,a+Math.PI],[l.x2,l.y2,a]])
      sprite(c,b,'rift',x,y,l.r*2.3,angle);
  }
}
function iaiDraw(c,b,d,t,players,o){
  const {r,x,y}=b;
  if(d.charge===3)sprite(c,b,'ready',x-.79*r,y+.68*r,1.02*r);
  if(!active(t,d.eyeAt,d.due+6-d.eyeAt))return;
  const u=unit((t-d.eyeAt)/(d.due-d.eyeAt));
  const facing=Math.cos(Math.atan2(b.vy,b.vx))<0?-1:1;
  if(t<d.due){
    sprite(c,b,'eye',x+.36*r,y+.04*r,.99*r);
    const target=enemy(players,d.mark);
    if(!d.lines?.length&&target)sprite(c,b,'notch',target.x,target.y,target.r*2.76);
    const arc=still(o)?.58:u;
    const a=facing*(.43-1.35*arc);
    sprite(c,b,'blade',x+facing*.82*r,y+.54*r,r*2.16,a,1,facing<0);
    sprite(c,b,'draw',x+facing*r,y,2.84*r,a,.87,facing<0);
  }else sprite(c,b,'sheath',x-.69*r,y+.63*r,1.6*r,0,1-(t-d.due)/7);
}

const barrelNames={base:'barrel',awaken:'twin',transcend:'rail'};
// Elevation is a projection above the court. The muzzle and flash use the
// same local axis; recoil shortens the travel without stretching the face.
function mount(b,x,y,r,t,o){
  const d=b.four??{},age=t-d.firedAt,live=t!=null;
  const change=live?unit((t-d.since)/Math.max(1,d.end-d.since)):1;
  const amount=!live||still(o)?Number(d.form==='deployed'):
    d.phase==='deploy'?change:d.phase==='recover'?1-change:Number(d.form==='deployed');
  const aim=live?(d.angle??0):0,side=Math.cos(aim)<0?-1:1;
  const size=r*(1.98+amount*.34);
  // Lower the elevation near the upper wall instead of losing the muzzle
  // outside the court. Portraits use the same 12° pose as the card.
  const pivotY=live?Math.max(.29*r,y-(.98+.06*amount)*r):y-(.98+.06*amount)*r;
  const elevation=live?Math.min(clamp(.14+.59*amount-.2*Math.sin(aim),.02,.99),
    Math.asin(unit((pivotY-.29*r)/(.77*size)))):Math.PI/15;
  const a=side<0?Math.PI+elevation:-elevation;
  const recoil=live&&!still(o)&&active(t,d.firedAt,8)?Math.sin(age*Math.PI/8)*r*.18:0;
  const [px,py]=swing(x,pivotY,a,-recoil);
  const [mx,my]=swing(px,py,a,size*.77);
  return {px,py,mx,my,a,size};
}
export function siegeBarrel(c,b,x,y,r,t=null,o={}){
  const {px,py,mx,my,size,a}=mount(b,x,y,r,t,o);
  sprite(c,b,barrelNames[resolveBallVisual(b).stage],px,py,size,a);
  if(t!=null&&active(t,b.four?.firedAt,6)){
    const u=(t-b.four.firedAt)/6;
    sprite(c,b,'flash',...swing(mx,my,a,.51*r),r*(1.5-.3*u),a,1-u*.65);
  }
}
function siegeGround(c,b,d,t){
  for(const p of d.impact??[]){
    if(active(t,p.at,18))sprite(c,b,'crater',p.x,p.y,p.r*2,0,.8*(1-(t-p.at)/18));
  }
  if(d.form==='deployed'){
    c.save();c.setLineDash([4,4]);
    const launch=d.shots?.[0];
    const x=launch?.x0??b.x,y=launch?.y0??b.y;
    ring(c,x,y,d.minRange,'#251329',2);
    ring(c,x,y,d.minRange,'#e7f5a2',1);c.restore();
  }
  for(const p of d.shots??[]){
    if(t>=p.at)continue;
    const u=unit((t-p.from)/(p.at-p.from));
    const {x,y,r}=p;
    c.fillStyle='#fc334726';c.beginPath();c.arc(x,y,r,0,tau);c.fill();
    ring(c,x,y,r,'#701633',2.8);ring(c,x,y,r,'#ff4952',1.45);
    sprite(c,b,'sight',x,y,2*r);
    ring(c,x,y,r*.45,'#ff7d52',1.18);
    ring(c,x,y,r*.28,'#fff6bf',2.25,1-u);
    const gx=p.x0+(x-p.x0)*u,gy=p.y0+(y-p.y0)*u;
    c.fillStyle='#36163275';c.beginPath();
    c.ellipse(gx,gy,4+u*3,1.8+u*1.5,0,0,tau);c.fill();
  }
}
function siegeDraw(c,b,d,t,o){
  if(d.shield>0)sprite(c,b,'bunker',b.x,b.y,b.r*3.6);
  siegeBarrel(c,b,b.x,b.y,b.r,t,o);
  for(const p of d.bullets??[]){
    line(c,p.x,p.y,...swing(p.x,p.y,p.angle,-p.r*3),'#ffd558',2);
    sprite(c,b,'shell',p.x,p.y,p.r*3,p.angle);
  }
  for(const p of d.shots??[]){
    if(t>=p.at||t<p.from)continue;
    const u=unit((t-p.from)/(p.at-p.from)),size=b.r*(p.ult==='b'?1.52:1.05);
    const angle=Math.atan2(p.y-p.y0,p.x-p.x0);
    const launch=mount({...b,four:{angle,form:'deployed'}},p.x0,p.y0,b.r,p.from,o);
    const x=launch.mx+(p.x-launch.mx)*u,y=launch.my+(p.y-launch.my)*u;
    const height=Math.min(Math.max(0,y-size*.45),(still(o)?22:61)*4*u*(1-u));
    const pitch=Math.atan2(p.y-launch.my-(1-2*u)*190,p.x-launch.mx);
    sprite(c,b,'mortar',x,y-height,size,pitch);
  }
}

// Lines are reeled independently. A second active hook can sit above the
// first, even when both are currently on the same side of the angler.
function fishingGround(c,b,d,t,players,o){
  const fish=d.fish;
  if(fish&&t<fish.at+6)lane(c,fish,'#087fad44','#70ffe3',t>=fish.at);
  const all=[...(d.hooks??[]),...(d.lines??[])];
  for(const [i,l] of all.entries()){
    if(l.until!=null&&t>l.until)continue;
    const target=l.target!=null?enemy(players,l.target):l;
    if(!target)continue;
    const dx=target.x-b.x,dy=target.y-b.y,len=Math.hypot(dx,dy);
    if(len<1)continue;
    const k=unit((l.tension??0)/100),a=Math.atan2(dy,dx);
    const bend=(i?-1:1)*(1-k)*Math.min(23,len*.17);
    const point=u=>[b.x+u*dx-Math.sin(a)*4*bend*u*(1-u),b.y+u*dy+Math.cos(a)*4*bend*u*(1-u)];
    c.save();
    c.beginPath();c.moveTo(b.x,b.y);
    c.quadraticCurveTo(b.x+dx/2-2*bend*Math.sin(a),b.y+dy/2+2*bend*Math.cos(a),target.x,target.y);
    c.strokeStyle='#08223c';c.lineWidth=2.7+1.8*k;c.stroke();
    c.strokeStyle=k>=1?'#ffc752':'#5cffe6';c.lineWidth=1.2+1.6*k;c.stroke();
    c.restore();
    if(l.tension==null)continue;
    if(l.chain){
      const links=clamp(Math.floor(len/12),2,18);
      for(let j=1;j<links;j++)sprite(c,b,'chain',...point(j/links),14,a);
    }else{
      const knots=1+Math.floor(k*4);
      for(let j=1;j<=knots;j++)ring(c,...point(j/(knots+1)),1.35,'#fcffdc',1);
    }
    const reeling=active(t,l.reelAt,14);
    const u=reeling&&!still(o)?.6-.24*unit((t-l.reelAt)/14):.45+.14*k;
    sprite(c,b,'float',...point(u),b.r*.96);
    if(l.tension>=100)sprite(c,b,'tension',...point(.33),b.r*1.65);
    if(reeling){
      // The angler lunges toward the anchor. The hooked enemy is
      // pulled toward the angler. An empty wall has no reverse pull.
      sprite(c,b,'pull',...point(.29),b.r*1.24,a);
      if(l.target!=null)sprite(c,b,'pull',...point(.73),b.r*1.24,a+Math.PI);
    }
    if(l.target!=null)sprite(c,b,l.harpoon?'harpoon':'hook',
      ...swing(target.x,target.y,a,-target.r*1.12),b.r*.94,a);
    else ring(c,target.x,target.y,5,'#66ffdc',2.4);
  }
}
function fishingDraw(c,b,d,t,o){
  const activeLine=d.lines?.find(l=>active(t,l.reelAt,17));
  const cast=d.hooks?.[0]??activeLine??d.lines?.[0];
  for(const h of d.hooks??[])sprite(c,b,h.harpoon?'harpoon':'hook',h.x,h.y,h.r*3.3,h.angle);
  if(cast){
    const side=cast.x<b.x?-1:1;
    const swingAngle=still(o)?.25:active(t,d.castAt,13)?.84*(1-(t-d.castAt)/13):0;
    const x=b.x+side*b.r*.72,y=b.y+b.r*.54;
    sprite(c,b,'rod',x,y,b.r*2.22,-side*(.36+swingAngle),1,side<0);
    const spin=activeLine&&!still(o)?side*(t-activeLine.reelAt)*.45:0;
    sprite(c,b,'reel',x,y,b.r*.97,spin);
  }
  const f=d.fish;
  if(f&&active(t,f.at,10)){
    const u=still(o)?.62:unit((t-f.at+1)/9);
    const a=Math.atan2(f.y2-f.y,f.x2-f.x);
    sprite(c,b,'fish',f.x+u*(f.x2-f.x),f.y+u*(f.y2-f.y),3.2*f.r,a,.92);
  }
}

function bidoGround(c,b,d,t){
  const h=d.home;
  if(!h)return;
  for(const p of d.knives??[]){
    if(!['warn','back'].includes(p.phase)||t>=p.end)continue;
    lane(c,{x:p.ox,y:p.oy,x2:h.x,y2:h.y,r:p.r},'#bd41fa36','#ff74f2',t>=h.due);
  }
  sprite(c,b,'hub',h.x,h.y,b.r*2.1);
  if(t<h.due)ring(c,h.x,h.y,b.r*.98,'#ffb6ef',1.7,(h.due-t)/(h.due-h.at));
}
function bidoDraw(c,f,b,d,t,players){
  for(const p of d.knives??[]){
    const {x,y,angle,phase}=p;
    if(phase==='warn'||phase==='wall'){
      // Use the actual exterior anchor. During warning the recorded angle
      // already points *away* from the wall along the future return path.
      const a=x<.01?Math.PI:x>f.width-.01?0:y<.01?-tau/4:tau/4;
      sprite(c,b,'stuck',x,y,b.r*1.53,a);
      if(phase==='warn')sprite(c,b,'armed',...swing(x,y,a,-b.r*.46),b.r*1.21,a);
    }else{
      const echoOnly=p.ex===x&&p.ey===y;
      if(p.ex!=null)sprite(c,b,'echo',p.ex,p.ey,b.r*1.25,angle);
      if(!echoOnly&&!(t>=p.end))
        sprite(c,b,phase==='out'?'knife':phase==='reverse'?'reverse':'recall',x,y,b.r*1.16,angle);
    }
  }
  for(const m of d.bleeds??[]){
    const q=enemy(players,m.target);
    if(q&&t<m.until)sprite(c,b,'bleed',q.x+q.r*.72,q.y+q.r*.54,q.r*.95);
  }
}

const charges=['','기물파손','특수폭행','폭행','불법투기','과속','접근금지 위반','도주','법정모독','보강 증거'];
function trialGround(c,b,d,t,players){
  const tr=d.trial,q=tr&&enemy(players,tr.id);
  if(!q||t>tr.end)return;
  const u=unit((t-tr.start)/(tr.end-tr.start));
  const a=Math.atan2(q.y-b.y,q.x-b.x);
  c.save();c.setLineDash([1.5,3]);c.lineCap='round';
  line(c,...swing(b.x,b.y,a,b.r),...swing(q.x,q.y,a,-q.r),'#bd8539',1.65);
  c.restore();
  ring(c,q.x,q.y,q.r+5,'#40204c',3.45);
  ring(c,q.x,q.y,q.r+5,'#ffce63',2.4,1-u);
}
function trialDraw(c,b,d,t,players,o,f){
  const tr=d.trial,q=tr&&enemy(players,tr.id);
  if(q&&t<=tr.end){
    const u=unit((t-tr.start)/(tr.end-tr.start)),side=b.x<f.width/2?1:-1;
    sprite(c,b,'bench',b.x,b.y+b.r*.82,b.r*2);
    sprite(c,b,'gavel',b.x+side*.79*b.r,b.y-.25*b.r,b.r*2.28,
      -side*(still(o)?.91:.36+1.02*u),1,side<0);
  }
  const inmate=d.prison&&enemy(players,d.prison.id);
  if(inmate&&t<d.prison.end)sprite(c,b,'bars',inmate.x,inmate.y,3.12*inmate.r,0,.84);
  const r=d.result,target=r&&enemy(players,r.id);
  if(!target||!active(t,r.at,17))return;
  if(r.kind==='guilty'){
    // A third verdict is only a warning until a charged final actually pays.
    const big=r.ult==='c',size=target.r*(big?3.41:2.06);
    const side=target.x<f.width/2?1:-1;
    const lift=still(o)?0:Math.max(0,1-(t-r.at)/5);
    sprite(c,b,big?'hammer':'gavel',target.x+side*size*.67,target.y-target.r*(.74+lift),
      size,-side*.32,unit((r.at+17-t)/6),side===1);
  }
}

// Verdict captions share the same world-space exclusion list as reels
// and damage callouts. Anchor each one to the correct defendant in DUO.
function caption(c,b,q,f,players,reserved,label,color,seal){
  const height=seal?22:14,width=seal?36:label.length*7.6+10;
  const dx=q.r+width/2+4,dy=q.r+height/2+6;
  const places=[[0,-dy],[0,dy],[dx,0],[-dx,0],[dx,-dy],[-dx,-dy],[dx,dy],[-dx,dy]];
  let best;
  for(const [u,v] of places){
    const x=clamp(q.x+u,width/2+2,f.width-width/2-2);
    const y=clamp(q.y+v,height/2+2,f.height-height/2-2);
    const boxes=reserved.filter(z=>Math.abs(z.x-x)<(z.width+width)/2&&Math.abs(z.y-y)<(z.height+height)/2);
    const balls=players.filter(p=>Math.abs(p.x-x)<p.r+width/2&&Math.abs(p.y-y)<p.r+height/2);
    const score=boxes.length*3+balls.length;
    if(!best||score<best.score)best={x,y,width,height,score};
    if(!score)break;
  }
  const {x,y}=best;
  reserved.push(best);
  c.save();
  c.beginPath();c.roundRect(x-width/2,y-height/2,width,height,3);
  c.fillStyle='#181325ec';c.fill();
  if(seal)sprite(c,b,'guilty',x,y,36);
  text(c,label,x,y,seal?10:7.6,width-6,color);
  c.restore();
}

export function court321(c,f,players,t,o={}){
  for(const b of players){
    const d=b.four;
    if(!d)continue;
    switch(b.classId){
      case 'sig_iai':iaiGround(c,b,d,t);break;
      case 'sig_siege':siegeGround(c,b,d,t);break;
      case 'sig_angler':fishingGround(c,b,d,t,players,o);break;
      case 'sig_bido':bidoGround(c,b,d,t);break;
      case 'sig_judge':trialGround(c,b,d,t,players);break;
    }
  }
}
export function weapons321(c,f,players,t,o={}){
  for(const b of players){
    const d=b.four;
    if(!d)continue;
    switch(b.classId){
      case 'sig_iai':iaiDraw(c,b,d,t,players,o);break;
      case 'sig_siege':siegeDraw(c,b,d,t,o);break;
      case 'sig_angler':fishingDraw(c,b,d,t,o);break;
      case 'sig_bido':bidoDraw(c,f,b,d,t,players);break;
      case 'sig_judge':trialDraw(c,b,d,t,players,o,f);break;
    }
  }
}
export function impacts321(c,f,players,t,o={},reserved=[]){
  for(const b of players){
    const d=b.four;
    if(!d||!five321.has(b.classId))continue;
    if(active(t,d.cut?.at,10)){
      const p=d.cut,u=unit((t-p.at)/10);
      sprite(c,b,p.finish?'finish':p.second?'second':'cut',p.x,p.y,b.r*(still(o)?2.4:2.45+.68*u),0,1-u*u);
    }
    if(active(t,d.splash?.at,10)){
      const p=d.splash,u=unit((t-p.at)/10);
      sprite(c,b,'splash',p.x,p.y,b.r*(still(o)?2.87:2.7+u*1.3),0,1-u*u);
    }
    for(const p of d.impact??[]){
      if(!active(t,p.at,12))continue;
      const u=(t-p.at)/12;
      sprite(c,b,'burst',p.x,p.y,p.r*(still(o)?1.7:1.44+u*.86),0,.88*(1-u*u));
    }
    if(b.classId!=='sig_judge')continue;
    const tr=d.trial,r=d.result;
    const q=tr&&enemy(players,tr.id);
    if(q&&t<=tr.end){
      const label=t-tr.start<15?'재판 개시':charges[tr.code]??'재판 중';
      caption(c,b,q,f,players,reserved,label,'#ffdf89');
    }
    const target=r&&enemy(players,r.id);
    if(!target||!active(t,r.at,48))continue;
    const guilty=r.kind==='guilty',objection=r.kind==='objection',age=t-r.at;
    if(age<12&&(objection||guilty))
      sprite(c,b,guilty?'impact':'objection',target.x,target.y,target.r*2.74,0,1-age/13);
    caption(c,b,target,f,players,reserved,guilty?'유죄':objection?'이의 있음!':'방어',
      guilty?'#ff998b':'#98eeff',guilty);
  }
}

// One row per owner including both DUO opponents' separate ledgers.
// The solid or dashed baseline matches each defendant's rim.
export function status321(c,b,f,right,y,width,small){
  const d=b.four;
  if(!b.alive||!d||!five321.has(b.classId))return 0;
  const compact=f.mode==='duo';
  const room=Math.max(1,Math.min(width*(compact?.67:.54),small?84:126));
  const size=compact?(small?11:15):(small?15:19);
  let used=0;
  c.save();
  if(b.classId==='sig_iai'){
    const w=Math.min(room/3,size*1.14);
    for(let i=0;i<3;i++){
      sprite(c,b,'pip',right-w*(2.5-i),y,w,0,i<d.charge?1:.28);
    }
    used=w*3;
  }else if(b.classId==='sig_judge'){
    const cases=(d.cases??[]).filter(row=>enemy(f.balls,row.id)?.alive);
    const n=cases.reduce((sum,row)=>sum+row.need,0);
    const warn=cases.some(row=>row.guilty===2);
    const step=Math.min(size,room/(n+Math.max(0,cases.length-1)+Number(warn)));
    if(warn){sprite(c,b,'scale',right-step*.5,y,step*1.34);used+=step;}
    for(const row of [...cases].reverse()){
      const target=enemy(f.balls,row.id);
      if(compact){
        c.save();
        if(target.slot.endsWith('2'))c.setLineDash([3,1.5]);
        const a=right-used;
        line(c,a-row.need*step,y+size*.61,a,y+size*.61,target.teamId==='A'?'#69ddff':'#ff967b',1);
        c.restore();
      }
      for(let i=row.need-1;i>=0;i--){
        const filled=row.codes.length>i;
        sprite(c,b,filled?'seal':'paper',right-used-step*.5,y,step,0,filled?1:.72);
        used+=step;
      }
      used+=step*.5;
    }
    const row=cases[0],word=charges[d.trial?.code??row?.codes.at(-1)];
    if(!compact&&word&&room-used>23){
      const w=Math.min(room-used,word.length*(small?10:13));
      text(c,word,right-used-w/2,y,small?10:12,w,'#fadd88');used+=w;
    }
  }else{
    let label;
    if(b.classId==='sig_siege'){
      label={mobile:'기동',deploy:'전개',siege:'포격 '+d.left,recover:'회수'}[d.phase];
    }else if(b.classId==='sig_bido'){
      label=d.home?(f.tick<d.home.due?'회수 준비':'회수 중'):'설치 '+(d.knives?.filter(k=>k.phase==='wall').length??0);
    }else if(b.classId==='sig_angler'){
      const lines=d.lines??[];
      const tension=lines.map(l=>Math.round(l.tension)+'%').join('·');
      label=lines.some(l=>f.tick<=l.hitUntil)?'감기':tension?'장력 '+tension:d.hooks?.length?'투척':'대기';
    }
    if(label){
      const font=small?10:13;
      used=Math.min(room,label.length*font);
      text(c,label,right-used/2,y,font,used,resolveBallVisual(b).accent);
    }
  }
  c.restore();
  return used?used+3:0;
}

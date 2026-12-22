// Geometry belongs to the authoritative snapshot. The renderer never chooses a victim.
import {coreImage,partImage} from './visual-assets.js';
const tau=2*Math.PI, gold='#ffdc71',white='#fffbe7',blue='#80ecff';
const spectrum=['#ff556c','#ff9248','#ffe96d','#79ffab','#56dfff','#988bff','#ee86ff'];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function arc(c,x,y,r,col,w=1,a=0,b=tau){
  c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=col;c.lineWidth=w;c.stroke();
}
function line(c,x,y,u,v,col,w=1){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=col;c.lineWidth=w;c.stroke();
}
function print(c,x,y,t,col,size=9){
  c.font='900 '+size+'px system-ui';c.textBaseline='middle';c.textAlign='center';
  c.strokeStyle='#09132f';c.lineWidth=2.7;c.lineJoin='round';c.strokeText(t,x,y);c.fillStyle=col;c.fillText(t,x,y);
}
function copy(c,b,x,y,r,alpha){
  const image=coreImage(b);
  c.save();c.globalAlpha*=alpha;
  if(image)c.drawImage(image,x-r,y-r,2*r,2*r);else arc(c,x,y,r,b.color,2);
  c.restore();
}

export function pathInk(c,b,f,tick,still){
  const p=b.signature?.phi;
  if(!p||tick>=p.until)return;
  const r=b.r+(f.inset||0),pos=([x,y])=>[r+x*(f.width-2*r),r+y*(f.height-2*r)];
  const points=p.points.map(pos);
  c.save();c.lineJoin='round';c.lineCap='round';
  const current=f.abilityRevision>=24;
  if(current)c.setLineDash([[],[5,2],[2,2],[7,2,1,2]][f.balls.findIndex(p=>p.id===b.id)]||[]);
  for(let i=1;i<points.length;i++)line(c,...points[i-1],...points[i],'#ffdc71b0',1.25);
  c.setLineDash([]);
  const last=points.at(-1);
  if(!p.left)line(c,...last,b.x,b.y,'#fff6a173',1);
  for(const [i,[x,y]] of points.entries()){
    arc(c,x,y,5,'#6d451c',3);print(c,x,y,i+1,gold,8);
  }
  c.setLineDash([3,4]);
  if(p.next){
    const next=pos(p.next);
    line(c,...last,...next,'#ffe8a68f');
    c.setLineDash([]);arc(c,...next,4,'#fff4baaa',1.6);
    if(f.abilityRevision>=25&&points.length===3){
      arc(c,...next,still?8:8+Math.sin(tick*.15),gold,2);
      line(c,...next,...points[0],'#ffde6644',1);
    }
  }else if(p.left){
    line(c,...last,...points[0],gold);c.setLineDash([]);
    if(current)c.translate(b.x,b.y);else c.translate(f.width/2,f.height/2);
    c.rotate(still?0:tick*p.dir*.025);c.beginPath();
    for(let i=0;i<64;i++){
      const a=i*.17,r=current?b.r*(.75+.018*i):i*.86;
      c.lineTo(r*Math.cos(a),r*Math.sin(a));
    }
    c.strokeStyle=current?'#ffe47aba':'#ffe28a59';c.lineWidth=current?2.2:1.6;c.stroke();
  }
  c.restore();
}
function hourglass(c,b,rw,tick,still){
  const age=tick-rw.at;
  if(age<0||age>24)return;
  const {x,y,fromX:u,fromY:v}=rw;
  if(!still&&age<11){
    for(let i=0;i<4;i++){
      const f=clamp((age-1.4*i)/10,0,1);
      copy(c,b,u+(x-u)*f,v+(y-v)*f,b.r,.31-.06*i);
    }
  }
  if(age<11)arc(c,x,y,b.r+2,white,1.5);
  if(!rw.rift&&age>11)return;
  c.save();c.translate(u,v);c.globalAlpha*=.82;
  if(b.signature.ultimateAt<=tick&&b.signature.releasedAt!=null&&!still)c.filter='saturate(0.3)';
  arc(c,0,0,17,'#e6efd4',1.1,-tau/4,tau*(.75-age/24));
  for(let i=0;i<12;i++){c.rotate(tau/12);line(c,0,14,0,16,gold);}
  c.rotate(still?Math.PI:-Math.min(1,age/10)*Math.PI);
  const img=partImage(b,'gear');
  if(img)c.drawImage(img,-10,-10,20,20);
  line(c,-5,-7,5,7,white,1.6);line(c,5,-7,-5,7,white,1.6);
  line(c,-6,-7,6,-7,gold,2);line(c,-6,7,6,7,gold,2);
  c.restore();
}
export function statusInk(c,b,f,tick,hit,now,still){
  const s=b.signature;
  if(!s||!b.alive)return;
  const {x,y,r,classId:id}=b;
  c.save();
  if(s.rewind)hourglass(c,b,s.rewind,tick,still);
  c.translate(x,y);
  if(s.phi?.left&&s.phi.until>tick){
    arc(c,0,0,r+1,gold,2);
    arc(c,0,0,r+4,white,1.6,-tau/4,-tau/4+tau*(s.phi.until-tick)/180);
    for(let i=0;i<2;i++){c.fillStyle=i<s.phi.left?gold:'#6e5834';c.fillRect(-6+7*i,r+1,5,3);}
  }else if(id==='sig_balloon'){
    const charge=clamp((tick-(s.readyAt??0)+12)/12,0,1);
    const age=hit?.elastic?(now-hit.at)*.06:99;
    const shell=r*(1+.3*charge);
    arc(c,0,0,r,'#fff6fdc0');
    if(age<15&&!still)arc(c,0,0,r*(1.05+age/29),'#ffcaebaa',1);
    if(charge>0){
      c.beginPath();c.arc(0,0,shell,0,tau);c.fillStyle='#ffa7de25';c.fill();
      arc(c,0,0,shell,'#ff9adcba',1.2);arc(c,0,0,shell-2,white,2,3.7,4.4);
    }
  }else if(id==='prism'){
    for(let i=0;i<7;i++){
      const a=i*tau/7;
      arc(c,0,0,r+2,s.white?white:(s.spectrumMask&(1<<i))?spectrum[i]:'#565880',2.3,a,a+.65);
    }
  }else if(id==='sig_taichi'&&s.storedQi>0&&s.storedUntil>tick){
    for(let i=0;i<3;i++)arc(c,0,0,r+5,i<Math.ceil(s.storedQi*3)?(i===2?gold:blue):'#465278',2,1+i*.42,1.35+i*.42);
  }else if(id==='sig_rebound'&&b.four?.heat===b.four?.max&&b.four?.max){
    arc(c,0,0,r+1,white,2);arc(c,0,0,r-1,'#ff9a47',1.1);
  }else if(id==='sig_pendulum'&&b.six?.length&&b.six.motion==='swing'){
    const {ax,ay,length}=b.six;
    if(f.abilityRevision>=25&&b.six.maxUntil>tick){
      c.beginPath();c.arc(ax-x,ay-y,length,tau*.22,tau*.28);
      c.strokeStyle='#ffc24c';c.lineWidth=2.5;c.stroke();
    }
    for(const i of [-10,-5,0,5,10]){
      const a=i*tau/360,u=Math.sin(a),v=Math.cos(a);
      line(c,ax-x+u*(length+r),ay-y+v*(length+r),ax-x+u*(length+r+4),ay-y+v*(length+r+4),i?gold:white,i?1:2);
    }
    if(!still&&b.vy>0)arc(c,-b.vx*.033,-b.vy*.033,r,gold,1,Math.PI,tau);
  }else if(id==='muhahan'){
    arc(c,0,0,r+4,'#8cbef953');
    if(f.objects.some(o=>o.ownerId===b.id&&o.kind==='gap-ward'))arc(c,0,0,r+7,blue,1.1);
  }else if(id==='crimson'&&b.charge){
    for(let i=0;i<3;i++){c.rotate(tau/3);arc(c,0,r+1,1.4,'#ffac48',2);}
  }else if(id==='gomu_pirate'&&s.compression){
    const dir=Math.atan2(-b.vy,-b.vx);
    for(let i=0;i<2;i++)arc(c,0,0,r+2+i*3,i<s.compression?'#ffcf79':'#ffffff4a',2,dir-.85,dir+.85);
  }else if(id==='beam'&&b.charge){
    arc(c,0,0,r*.38+(still?0:2*Math.sin(tick/4)),blue,2);
  }else if(id==='scrap_mech'&&b.resource?.value<3){
    // Gaps and transparent ports correspond only to actually detached plates.
    for(let i=0;i<3-b.resource.value;i++){
      const a=b.angle+Math.PI*i+.25;
      arc(c,0,0,r-1,'#0b193e',4,a-.44,a+.44);arc(c,0,0,r-3,blue,1,a-.37,a+.37);
    }
  }
  c.restore();
}
export function objectInk(c,o,b,tick,still){
  if(!b?.signature||!Number.isFinite(o.x+o.y))return;
  const {x,y,r}=o;
  c.save();
  if(o.kind==='mace'&&b.signature.walls){
    const n=b.signature.walls,col=['','#ff9f34','#ff563e',gold][n];
    arc(c,x,y,r+(n===3?2:0),col,n===3?2:1);
    line(c,x-r*.5,y-r*.4,x+2,y,col,1.6);line(c,x+2,y,x-1,y+r*.65,col);
    if(n>=2&&!still)arc(c,b.x,b.y,Math.hypot(x-b.x,y-b.y),col+'ac',3,o.angle-.9,o.angle);
  }else if(o.kind==='prism'){
    arc(c,x,y,r+.7,o.white?white:spectrum[o.colorIndex]||blue,o.focus?3:1.5);
  }else if(o.kind==='familiar'){
    arc(c,x,y,r+1,'#8effcd',1.3);
  }else if(o.kind==='hero-scrap-blade'||b.classId==='scrap_mech'&&o.part==='armor'){
    const u=(b.x+x)/2,v=(b.y+y)/2;
    line(c,b.x,b.y,u+2,v-3,blue);line(c,u+2,v-3,x,y,blue);
  }else if(o.kind==='gravity'&&o.expires-tick<22){
    arc(c,x,y,3+Math.max(0,o.expires-tick)*.53,'#ffdc977c',1.5);
  }else if(o.kind==='hero-cue'&&o.bounces>=3)arc(c,x,y,r+1,gold,1.4);
  c.restore();
}

// Single announcement lane. Receipts outrank telegraphs, and KO owns the finish.
export function receipts(c,fx,players,f,now,opts){
  const quiet=opts.reduced||opts.effects===false;
  let title,rank=-1,accent;
  function call(text,color,priority){
    if(priority>=rank){title=text;accent=color;rank=priority;}
  }
  for(const e of fx){
    const age=now-e.at;
    if(age<0||age>410)continue;
    const b=players.get(e.sourceId);
    if(!b?.alive)continue;
    const {x,y,kind:k}=e,u=age/410;
    const paid=e.type==='hit'&&e.damage>0;
    c.save();c.globalAlpha*=Math.min(1,(1-u)*2);
    if(e.type==='skill'){
      if(k==='phi-complete')call('황금장방형 완성!',gold,3);
      if(k==='phi-impact'&&e.first)call('완전한 황금회전!',gold,6);
      if(k==='double-six')call('운명의 선택!',gold,3);
      if(k==='white-light')call('백색광',white,2);
      if(k==='time-rewind')call('과거 회귀',blue,4);
      if(k==='cue-bank'&&e.count<=3)print(c,clamp(x,9,f.width-9),clamp(y,9,f.height-9),'①②③'[e.count-1],white,11);
      if(k==='rail-launch'&&e.fullRide&&u<.5){
        const a=Math.atan2(e.ny,e.nx);
        arc(c,x,y,17+u*31,'#ffa16a',2,a-1.1,a+1.1);
      }
      if(k==='heat-release'&&e.count===b.four?.max&&age<165){
        c.beginPath();c.arc(b.x,b.y,b.r-1,0,tau);c.fillStyle='#ff362c55';c.fill();
      }
    }
    if(k==='reassemble'&&b.classId==='scrap_mech'&&e.objectId){
      const arm=partImage(b,'armor');
      const dx=b.x-x,dy=b.y-y;
      if(arm){
        c.save();c.translate(x+dx*u,y+dy*u);c.rotate(Math.atan2(dy,dx));
        c.drawImage(arm,-11,-11,22,22);c.restore();
        if(!quiet){
          c.save();c.translate(b.x,b.y);c.rotate(Math.atan2(-dy,-dx));
          const d=b.r+12*Math.sin(Math.PI*u);
          line(c,5,0,d,0,'#3c475d',8);line(c,5,1,d,1,blue,2);
          c.drawImage(arm,d-12,-12,24,24);c.restore();
        }
      }
    }
    if(k==='gap-crack'){
      call('경계 차단',blue,5);
      arc(c,x,y,4+14*u,blue);arc(c,x,y,2+9*u,white);
    }
    if(e.type==='shot'&&e.summon&&age<125)line(c,x,y,x+Math.cos(e.angle)*11,y+Math.sin(e.angle)*11,'#96ffda',1.25);
    if(e.contact?.paid){
      const d=e.contact,units=[f.balls[d.i],f.balls[d.j]];
      if(units.some((v,i)=>v?.classId==='sig_pure_basic'&&(d.paid&(i?1:2))&&
        (i?d.di:d.dj)>Math.max(110,(i?d.dj:d.di)*1.45))){
        arc(c,x,y,10+u*25,white,1.3);call('압도',white,4);
      }
    }
    if(paid){
      if(k==='pendulum311-apex'&&Math.abs(e.apexAngle)<=Math.PI/36)call('정점 충돌!',gold,6);
      if(k==='brawler-fist'&&e.paidIndex&&age<105)print(c,x,y+12,'×'+e.paidIndex,gold);
      if(k==='taichi-counter'){
        call('이화접목',blue,6);
        for(const sign of [-1,1]){
          const a=u*4+sign*1.57;
          arc(c,x,y,9+u*8,sign>0?white:blue,2,a,a+2.3);
        }
      }
      if(k==='hero-cue'&&e.cushions>=3){
        call('쓰리쿠션',gold,5);
        const banks=e.cushionPoints??fx.filter(p=>p.kind==='cue-bank'&&p.sourceId===b.id&&p.rootAttackId===e.rootAttackId&&p.tick<=e.tick);
        for(const [i,v] of banks.entries()){
          const n=banks[i+1]||e;
          line(c,v.x,v.y,n.x,n.y,'#ffdb7bbb',1.35);
        }
        arc(c,x,y,8+u*10,gold,1.8);
      }
      if(k==='wallslam'&&(['sig_warlord','sig_one_punch'].includes(b.classId)||e.wallFullyCharged)){
        if(e.wallFullyCharged)call('대지분쇄',gold,6);
        c.translate(x,y);c.rotate(Math.atan2(-e.ny,-e.nx));
        for(let i=-2;i<=2;i++){
          c.save();c.rotate(i*.54);
          const d=quiet?14:8+(1-(1-u)**4)*(12+(i%2)*4);
          line(c,0,0,d*.46,2,white,1.8);line(c,d*.46,2,d,-2,gold,1.25);
          if(!quiet){c.fillStyle='#ed9a53';c.fillRect(d,-3,2,3);}
          c.restore();
        }
      }
      if((k==='grab-release'||k==='punch-contact')&&u<.6&&!quiet){
        const target=players.get(e.targetId);
        if(target){
          for(let i=1;i<=3;i++)copy(c,target,target.x-e.nx*i*7,target.y-e.ny*i*7,target.r,.20/i);
        }
        for(const j of [-1,1]){
          line(c,x-j*e.ny*5,y+j*e.nx*5,x+e.nx*21-j*e.ny*10,y+e.ny*21+j*e.nx*10,white,1.55);
        }
      }
      if(k==='steelball-impact'&&e.outAngle!=null){
        line(c,x,y,x+Math.cos(e.outAngle)*16,y+Math.sin(e.outAngle)*16,gold,1.6);
      }
      if(k==='spore311-dot')arc(c,x,y,4+u*6,'#a7fa74',1);
      if(k==='shard'&&e.reflected)arc(c,x,y,3+u*8,'#e099ff',1.35);
    }
    c.restore();
  }
  if(title){
    c.save();
    const y=Array.from(players.values()).some(b=>b.y<37&&Math.abs(b.x-f.width/2)<62)?f.height-15:15;
    print(c,f.width/2,y,title,accent,12);
    c.restore();
  }
}

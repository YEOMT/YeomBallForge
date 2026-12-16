// Recorded actions only. All ages come from the arena's presentation clock.
// The artwork can be swapped or unavailable without changing reach or timing.
import {partImage,resolveBallVisual} from './visual-assets.js';

const TAU=Math.PI*2;
const quiet=o=>o.reduced||o.low;
function stroke(c,ink,w){
  c.strokeStyle=ink;c.lineWidth=w;c.stroke();
}
function line(c,x,y,x2,y2,ink,w){
  c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);stroke(c,ink,w);
}
function arc(c,r,start,end,ink,w){
  c.beginPath();c.arc(0,0,r,start,end);stroke(c,ink,w);
}
function facing(e,b){
  return Number.isFinite(e.nx+e.ny)?Math.atan2(e.ny,e.nx):Math.atan2(e.y-b.y,e.x-b.x);
}

// World origin = supplied contact. Rotation and reflection are around the
// measured wrist. Both grabbing poses share the open hand's scale and pivot.
export function attachedPart(c,b,key,{point='contactPoint',mirror=false,scale=1,squash=1}={}){
  const a=resolveBallVisual(b).anchors?.[key],image=partImage(b,key);
  if(!image||!a)return false;
  const size=2*b.r*a.scale*scale,[px,py]=a.pivot,[cx,cy]=a[point];
  c.save();
  c.scale(squash,mirror?-1:1);
  c.translate((px-cx)*size,(py-cy)*size);
  c.drawImage(image,-px*size,-py*size,size,size);
  c.restore();
  return true;
}

export function drawCharge(c,o,creator,owner,tick,opts){
  if(o.kind!=='sig-bomb'||creator?.id!==o.creatorId||owner?.id!==o.ownerId||
    creator.classId!=='sig_bomb'||tick<o.born||tick>=o.expires||!(o.r>0))return;
  const image=partImage(creator,'charge'),a=resolveBallVisual(creator).anchors?.charge;
  const hue=resolveBallVisual(owner).accent||owner.color||'#ffa850';
  const remaining=Math.max(0,Math.min(1,(o.expires-tick)/(o.expires-o.born)));
  c.save();c.translate(o.x,o.y);
  // Same-class mirrors still expose the change of possession by a split rim.
  if(creator!==owner)c.setLineDash([3.5,1.5]);
  arc(c,o.r+1,0,TAU,'#101421',2.9);
  arc(c,o.r+1,0,TAU,hue,1.65);c.setLineDash([]);
  if(image&&a){
    const side=o.r*2/a.bodyDiameterNormalized;
    const [fx,fy]=a.fuseTip;
    c.save();
    if(!quiet(opts))c.rotate(Math.sin((tick-o.born)*.16)*.19);
    c.drawImage(image,-side*.5,-side*.5,side,side);
    c.translate((fx-.5)*side,(fy-.5)*side);
    c.fillStyle=remaining<.22?'#ff7346':'#fff1a6';
    const size=quiet(opts)?2:2+(1-remaining)*(1+Math.cos(tick*.95));
    c.fillRect(-size/2,-size/2,size,size);
    c.restore();
  }else{
    c.beginPath();c.arc(0,0,o.r,0,TAU);c.fillStyle='#161725';c.fill();
  }
  arc(c,o.r+3,-TAU/4,-TAU/4+TAU*remaining,remaining<.22?'#ff6f3b':'#ffe9a1',1.15);
  c.restore();
}


// Interpolate only the clock and ball position. The server commits both
// wall tangent and takeoff heading. The renderer never aims at another ball.
export function railView(b,tick,events=[]){
  const s=b.signature;
  if(b.classId!=='sig_rail'||b.abilityRevision<13||!s||!b.alive)return;
  let normal=s.railNormal,tangent=s.railTangent,until=s.railUntil,warning=s.railWarning,root=s.railRoot;
  for(const e of events){
    if(e.sourceId!==b.id||e.tick>tick||e.type!=='skill')continue;
    if(e.kind==='rail-slide'||e.kind==='rail-turn'){
      normal=[e.nx,e.ny];tangent=[e.tx,e.ty];until=e.tick+e.durationTicks;
      if(root!==e.rootAttackId)warning=null;
      root=e.rootAttackId;
    }else if(e.rootAttackId===root){
      if(e.kind==='rail-cancel'||e.kind==='rail-launch'){normal=null;warning=null;}
      else if(e.kind==='rail-warning')warning={nx:e.nx,ny:e.ny};
    }
  }
  if(!normal||!tangent||tick>=until)return;
  return {normal,tangent,warning,until,root};
}

function drawRail(c,b,state,tick,still){
  const {normal:[nx,ny],tangent:[tx,ty],warning,until}=state;
  const r=b.r;
  c.save();
  c.translate(nx*r*.86,ny*r*.86);c.rotate(Math.atan2(ty,tx));
  const length=r*1.9;
  line(c,-length,0,r*.55,0,'#112747',5);
  const stage=b.signature?.railProgress??0;
  line(c,-length,0,r*.55,0,stage>=2/3?'#ff6545':stage>=1/3?'#fff975':'#50dfff',2);
  if(stage>=1/3&&!still){
    for(let i=0;i<5;i++)line(c,-length+i*6,i%2?2:-2,-length+6+i*6,i%2?-2:2,'#adfaff',.95);
  }
  const offset=still?0:(tick*.95)%7;
  for(let x=-length+offset;x<0;x+=7)line(c,x-1,-2.6,x+1,2.6,'#cefdf4',1.45);
  c.restore();
  c.save();
  c.rotate(Math.atan2(ny,nx));c.translate(r,0);
  attachedPart(c,b,'shoe');
  c.restore();
  if(!warning)return;
  const remaining=until-tick;
  const to=r*(still?3.3:3.55-.055*Math.min(10,remaining));
  c.rotate(Math.atan2(warning.ny,warning.nx));
  c.lineCap='round';
  line(c,r+3,0,to,0,'#122542',4.3);
  line(c,r+3,0,to,0,'#86fff3',1.65);
  for(const x of [to-8,to]){
    for(const sign of [-1,1]){
      line(c,x-5,sign*4.5,x,0,'#183046',4.5);
      line(c,x-5,sign*4.5,x,0,x===to?'#fff5ae':'#65f4ef',2.1);
    }
  }
}

function drawRailRelease(c,r,age,still){
  // A short elastic snap from the recorded origin. No contact flash, hit
  // number or projection along the entire attack path before a paid impact.
  const u=age/170;
  c.globalAlpha*=1-u*u;
  const radius=r*(still?.97:.68+u*.63);
  arc(c,radius,2.16,4.12,'#cffff5',still?1.5:2.7-u*1.5);
  if(!still){
    for(const side of [-1,1]){
      line(c,0,side*r*.56,-r*(1+u),side*r*(.65+u*.36),'#50f7dd',1.8);
      line(c,-r*.42,side*r*.62,-r*(1+u*.45),side*r*.72,'#fff1a8',.9);
    }
    for(let i=-2;i<=2;i++){
      const angle=Math.PI+i*.42,dx=Math.cos(angle),dy=Math.sin(angle);
      line(c,dx*(radius+3),dy*(radius+3),dx*(radius+9),dy*(radius+9),i%2?'#8bfbe7':'#fff2af',1.25);
    }
  }
}

// Persistent parts use snapshot positions, including mid-grab joins and
// corner changes. No event-based hold is allowed to outlive its controller.
export function drawContactState(c,b,t,tick,opts,fx,events=fx){
  const s=b.signature;
  if(!s||b.abilityRevision<9||!b.alive||!t?.alive)return;
  const still=quiet(opts),r=b.r,angle=Math.atan2(t.y-b.y,t.x-b.x);
  c.save();c.translate(b.x,b.y);
  if(b.classId==='sig_warlord'){
    // A note can arrive between two snapshots. A release or cancellation in
    // that interval immediately suppresses the previous frame's grip.
    const start=fx.findLast(e=>e.kind?.startsWith('grab-')&&e.sourceId===b.id);
    const holding=start?start.kind==='grab-start'&&tick<start.tick+start.duration:tick<s.grabUntil;
    if(!holding){
      if(b.abilityRevision>=19&&tick>=(s.readyAt??0)){
        c.rotate(angle);
        for(const side of [-1,1]){
          c.save();c.translate(r*.63,side*r*.74);
          if(!attachedPart(c,b,'grip_open',{point:'pivot',mirror:side<0,scale:.62}))
            arc(c,r*.4,-1.4,1.4,'#ffd578',2);
          c.restore();
        }
      }
      c.restore();return;
    }
    c.rotate(angle);c.translate(r*.76,-r*.58);
    const open=start&&tick<start.tick+2;
    if(b.abilityRevision>=19){
      arc(c,r*1.34,-2.1,.5,'#ffcc72',1.3);
      c.save();c.translate(0,r*1.16);attachedPart(c,b,'grip_closed',{point:'pivot',mirror:true,scale:.83});c.restore();
    }
    attachedPart(c,b,open?'grip_open':'grip_closed',{point:'pivot'});
  }else if(b.classId==='sig_one_punch'&&tick>=(s.readyAt??1)&&
      !fx.some(e=>e.kind==='punch-contact'&&e.sourceId===b.id&&tick<e.readyAt)){
    // A cocked fist is tucked against the side, well short of an attack.
    c.rotate(Math.atan2(b.vy,b.vx));c.translate(r*.55,-r*.8);
    attachedPart(c,b,'fist',{point:'pivot',scale:.34});
  }else if(b.classId==='sig_rail'&&b.abilityRevision>=13){
    const slide=railView(b,tick,events);
    if(slide)drawRail(c,b,slide,tick,still);
  }else if(b.classId==='sig_rail'){
    const note=fx.findLast(e=>e.sourceId===b.id&&(e.kind==='rail-launch'||e.kind==='rail-slide'));
    const normal=note?.kind==='rail-launch'?null:s.railNormal??(note?.kind==='rail-slide'&&tick<note.tick+note.durationTicks?[note.nx,note.ny]:null);
    if(normal){
      c.rotate(Math.atan2(normal[1],normal[0]));c.translate(r,0);
      attachedPart(c,b,'shoe');
    }
  }else if(b.classId==='sig_taichi'&&s.storedQi!=null&&tick<s.storedUntil){
    c.rotate(still?-.4:s.spin*tick*.05);
    for(let i=0;i<2;i++){
      arc(c,r+2.5,-.2,.2+s.storedQi*1.9,i?'#f9e0ab':'#61eaff',2.25);c.rotate(Math.PI);
    }
  }
  c.restore();
}

// No translation or change of radius. Only the current, already-confirmed
// contact can compress the elastic body. Wall pressure uses its own axis.
export function elasticPose(pose,b,hit,now,opts){
  if(b.classId!=='sig_balloon'||b.abilityRevision<9||!hit||!pose.power||
    !hit.elastic||opts.reduced||opts.effects===false)return pose;
  if(b.abilityRevision>=19){
    const frame=Math.max(0,(now-hit.at)*.06);
    const u=frame<=3?0:Math.min(1,(frame-3)/6),v=Math.min(1,Math.max(0,(frame-9)/6));
    return {...pose,sx:.70+.45*u-.15*v,sy:1.20-.30*u+.10*v};
  }
  const t=Math.min(1,(now-hit.at)/hit.duration);
  const spring=t<.34?Math.cos(t/.34*Math.PI/2):-.54*Math.sin((t-.34)/.66*Math.PI);
  const amount=(hit.wall?.19:.26)*(hit.ultimate?1.27:hit.domain?1.12:1)*spring;
  return {...pose,sx:1-amount,sy:1+amount*.82};
}

export function drawContactSkill(c,e,b,age,tick,opts,frame){
  if(!b?.signature||b.abilityRevision<9||!Number.isFinite(e.x+e.y)||age<0||age>=285)return;
  const paid=e.type==='hit'&&e.damage>0,note=e.type==='skill';
  if(!paid&&!note)return;
  const still=quiet(opts),angle=facing(e,b),r=b.r;
  c.save();c.translate(e.x,e.y);c.rotate(angle);
  const t=age/285,progress=still?0:t;
  c.globalAlpha*=Math.min(1,(1-t)*2);
  if(note&&e.kind==='grab-cancel'&&['immune','super-armor','invulnerable'].includes(e.cancelReason)){
    c.rotate(-angle);c.font='bold 14px system-ui';c.textAlign='center';
    const x=frame?Math.max(37,Math.min(frame.width-37,e.x))-e.x:0;
    const y=e.y<r+50?r+30:-r-28;
    c.strokeStyle='#081427';c.lineWidth=4;c.strokeText('잡기 저항',x,y);
    c.fillStyle='#99f5ff';c.fillText('잡기 저항',x,y);
  }else if(note&&e.kind==='punch-contact'&&b.classId==='sig_one_punch'){
    // The same contact can carry a paid receipt and a physical contact.
    // Only this single server note can place the oversized glove.
    c.translate(-r*progress*1.25,0);
    const scale=still?.72:(b.abilityRevision>=19?1.23:1)-.6*progress**1.4;
    c.globalAlpha*=.92;
    if(!attachedPart(c,b,'fist',{scale,squash:still?1:.74+.26*Math.min(1,progress*4)}))
      arc(c,r*.72,0,TAU,'#fff3aa',3);
  }else if(note&&e.kind==='brawler-start'&&age<45){
    c.translate(-r*.24,r*.53);
    attachedPart(c,b,'fist',{scale:.85});
  }else if(paid&&e.kind==='brawler-fist'&&b.classId==='sig_brawler'&&age<(e.final?158:85)){
    const u=age/(e.final?158:85);
    c.translate(-r*(still?0:u*.73),0);
    c.globalAlpha*=1-u*u;
    if(e.final&&!still&&b.abilityRevision>=19)for(const side of [-1,1]){
      c.save();c.globalAlpha*=.38;c.translate(-r*(.6+u),side*7*(1-u));
      attachedPart(c,b,'fist',{mirror:side<0});c.restore();
    }
    attachedPart(c,b,'fist',{mirror:e.comboIndex%2===0,scale:e.final?1.33:1,squash:still?1:.77+u*.23});
  }else if(note&&e.kind==='taichi-store'&&tick<e.expiresAtTick){
    c.rotate(e.spin*.7*progress);c.translate(-progress*4,0);
    attachedPart(c,b,'guard',{mirror:e.spin<0});
  }else if(paid&&e.kind==='taichi-counter'){
    c.rotate(-.7*progress);
    c.translate(2,0);attachedPart(c,b,'guard',{scale:1.1});
    if(!still)arc(c,3+progress*12,-1.4,1.4,'#90fff3',1.5*(1-t));
  }else if(note&&e.kind==='rail-launch'&&b.abilityRevision>=13&&age<170){
    drawRailRelease(c,r,age,still);
  }else if(note&&e.kind==='rail-launch'&&age<160){
    for(const side of [-1,1])line(c,-r*.3,side*4,-r*(1+progress*1.9),side*4,'#7dffe5',1.45);
  }else if(note&&e.kind==='bomb-explode'&&age<170&&e.r>0){
    // Fuse exhaustion is visible even on a miss. No contact spark or number.
    c.setLineDash([5,5]);arc(c,e.r*(still?1:.48+age/330),0,TAU,'#ffab55',1.4);
  }else if(note&&e.kind==='grab-release'&&age<170){
    c.translate(-r*(1+progress),-r*.42);
    attachedPart(c,b,'grip_open',{point:'palmPoint',scale:1-.48*progress});
  }
  c.restore();
}

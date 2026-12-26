import {areaHit} from './area-hit.js';
// A charge is a mark, never a second free-moving body. Its launch normal,
// cooldown and initial domain are frozen at contact. The mark position and
// region at each detonation are sampled from the authoritative target.
const JITTER=5*Math.PI/180;
function wallBias(a,t,nx,ny){
  const dx=t.x-a.width/2,dy=t.y-a.height/2;
  const axis=Math.abs(dx)>Math.abs(dy)?Math.sign(dx)*-ny:Math.sign(dy)*nx;
  const angle=JITTER*Math.sign(axis),cos=Math.cos(angle),sin=Math.sin(angle);
  return [nx*cos-ny*sin,ny*cos+nx*sin];
}

function attach(c,s,e){
  const {a,p,t,tick,skillUnit:D}=c;
  if(s.mark||s.ready>tick||!t.alive||!e.contactEpisodeId||!(e.measuredClosing>0)||
      e.contactEpisodeId===s.lastEpisode)return;
  const zone=c.zone(e),ult=c.ult;
  const requested=48-(p(3)==='a'?3:0)-(p(9)==='a'?4:0)-(p(15)==='a'?5:0)
    -(zone&&p(18)==='a'?4:0)+(zone==='b'?8:zone==='a'?-12:0);
  const fuse=Math.max(30,requested);
  // Overflow is paid on the next installation, never on the armed fuse.
  const credit=fuse-requested;
  const cooldown=Math.max(Math.ceil(168*.75),Math.round(168*(zone==='a'?.85:1))-
    (p(6)==='a'?10:0)-(p(12)==='a'?8:0));
  const scale=1+(c.s.focus==='b'?.08:0)+(p(3)==='b'?.05:0)+(p(6)==='b'?.06:0)+(p(9)==='b'?.08:0)+
    (p(12)==='b'?.07:0)+(p(15)==='b'?.08:0);
  const base=.55*D*(zone==='a'?.9:zone==='b'?1.2:1)*
    (ult==='a'?1.30:ult==='b'?1.12:ult==='c'?1.08:1);
  const [nx,ny]=p(6)==='c'?wallBias(a,t,e.nx,e.ny):[e.nx,e.ny];
  // Reserve the possible Lv.18 slice without paying it outside the area.
  const root=c.root(base*(scale+(p(18)==='b'?.10:0)),e);
  s.lastEpisode=e.contactEpisodeId;
  s.ready=tick+Math.max(108,cooldown-credit-(c.s.focus==='a'?8:0));
  s.mark={target:t,root,nx,ny,base,scale,zone,ult,start:tick,until:tick+fuse,second:false};
  s.stats.attached++;
  c.installed?.(root.id);
  c.note('bomb311-attach',{x:t.x,y:t.y,contactEpisodeId:e.contactEpisodeId,
    rootAttackId:root.id,duration:fuse,from:tick+fuse,nx,ny});
}

function explode(c,s,m){
  const {tick,t,J,p}=c;
  if(!t.alive||!c.b.alive||t.hp<=0||c.b.hp<=0)return;
  // A charge earned after attachment belongs to a later contact.
  if(!m.second&&m.ult){c.use();m.root.abilityId=c.s.ultimate.id;}
  const share=m.ult==='b'?(m.second?.55:.45):1;
  const bonus=c.zone(t)&&p(18);
  const amount=m.base*(m.scale+(bonus==='b'?.1:0))*share;
  const push=J*(.48+(c.s.focus==='c'?.10:0)+(p(3)==='c'?.04:0)+(p(12)==='c'?.06:0)+(bonus==='c'?.08:0))*
    (m.ult==='c'?1.20:1)*share;
  const r=(m.zone==='b'?34:28)*(p(9)==='b'?.8:1)*(c.s.focus==='b'?1.12:1);
  const {nx,ny,root}=m;
  s.blast={x:t.x,y:t.y,r,at:tick};
  if(!m.second)s.stats.fused++;
  s.stats.exploded++;
  c.note('bomb311-fused',{rootAttackId:root.id,abilityId:root.abilityId,x:t.x,y:t.y,r});
  areaHit(c,root,'bomb311-blast',amount,t,{nx,ny,push,x:t.x,y:t.y,comboIndex:m.second?2:1,
    final:share!==.45});
  if(c.a.duo)for(const other of c.b.foes){
    if(other===t||!other.alive)continue;
    const d=Math.hypot(other.x-t.x,other.y-t.y);
    if(d<=other.r+r)areaHit(c,root,'bomb311-blast',amount,other,{x:t.x,y:t.y,
      nx:(other.x-t.x)/(d||1),ny:(other.y-t.y)/(d||1),push,comboIndex:m.second?2:1,final:share!==.45});
  }
  if(share===.45){m.second=true;m.start=tick;m.until=tick+11;}
  else s.mark=null;
}

export function bomb311(c,phase,e){
  const {b,t,tick,J,p}=c;
  if(phase==='init'){
    c.s.state.bomb311={ready:0,stats:{attached:0,fused:0,exploded:0,actualDamage:0,cancelledByKO:0}};
    return;
  }
  const s=c.s.state.bomb311;
  if(phase==='contact')attach(c,s,e);
  if(phase==='step'){
    if(s.mark&&!s.mark.target.alive){s.mark=null;s.stats.cancelledByKO++;}
    if(s.mark&&tick>=s.mark.until){
      c.s.eventTarget=s.mark.target;
      explode(c,s,s.mark);
      c.s.eventTarget=null;
    }
    if(s.blast&&tick-s.blast.at>=12)s.blast=null;
    if(s.wall&&s.wall.until<tick)s.wall=null;
  }
  if(phase==='hit'&&e.h.kind==='bomb311-blast'){
    const {attackId,nx,ny}=e.h;
    s.stats.actualDamage+=e.amount;
    if(s.recoilId!==attackId){
      c.kick(b,-nx,-ny,J*.15*(p(15)==='c'?.92:1));
      s.recoilId=attackId;
      if(p(9)==='c')s.wall={target:t,until:tick+30,nx,ny};
    }
  }
  if(phase==='enemy-wall'&&s.wall&&s.wall.target===t&&s.wall.until>=tick){
    // One rebound, never a second damage claim against the burst budget.
    if(s.wall.nx*e.nx+s.wall.ny*e.ny>0){
      const n=Math.hypot(e.nx,e.ny)||1;
      c.kick(t,-e.nx/n,-e.ny/n,J*.05);
    }
    s.wall=null;
  }
  if(phase==='end'){
    if(s.mark&&(!b.alive||!t.alive))s.stats.cancelledByKO++;
    s.mark=s.wall=null;
  }
}

export function bombSnapshot(b){
  const {bomb311:s}=b.sig.state,t=s.mark?.target??b.sig.enemy;
  if(!s.mark&&!s.blast)return;
  return {...(s.mark?{attached:{x:t.x,y:t.y,start:s.mark.start,until:s.mark.until,r:t.r,second:s.mark.second}}:{}),
    ...(s.blast?{blast:{...s.blast}}:{})};
}

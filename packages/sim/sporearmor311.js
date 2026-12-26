import {areaHit} from './area-hit.js';
// Spore damage goes through the same root as its cloud. A mark represents
// earned ticks of exposure, never an independently seeking projectile.
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
const point=({x,y,r},at)=>({x,y,r,at});

function direct(h){
  if(!h.source||h.source===h.target||h.derived||h.field||h.reflected||
    h.projectile?.reflected||h.damageCopy||h.procDepth>0)return false;
  if(h.contactEpisodeId||h.kind==='body')return true;
  return !h.reactive&&!['burn','poison','residualheat','wallslam','pressure'].includes(h.kind);
}

// Only called after previous defense layers have admitted a positive hit.
// This is fractional mitigation, not invulnerability or a generic shield.
export function sporeDefend311(a,h,value){
  const c=h.target.sig?.adapter;
  if(!c||value<=0||!direct(h)||h.source!==c.t)return value;
  const s=c.s.state.spore,p=c.p,z=c.zone();
  if(!s||c.tick<s.guardAt)return value;
  const ult=c.ult==='b'&&c.use();
  const multiplier=1+(p(3)==='b'?.05:0)+(p(15)==='b'?.05:0)
    +(p(18)==='b'&&z?.06:0);
  const relief=.31*multiplier+(p(12)==='b'?.04:0)+(z==='b'?.10:0)+(ult?.16:0);
  const blocked=Math.min(c.skillUnit*(ult?.84:.52),value*Math.min(.62,relief));
  s.guardAt=c.tick+96-(c.s.focus==='b'?15:0)-(p(9)==='b'?8:0);
  if(ult){
    s.counterUntil=c.tick+90;
    s.ready=Math.min(s.ready,c.tick);
  }
  c.b.blocked+=blocked;
  c.note('spore311-guard',{blocked,rootAttackId:h.attackId,x:h.x,y:h.y});
  return value-blocked;
}

function release(c,s,h,offense){
  const {a,t,b,tick,p}=c;
  if(tick<s.ready||s.clouds.length>=2)return;
  if(s.counterUntil>=tick&&offense)return;
  const z=c.zone(),counter=s.counterUntil>=tick;
  const spread=c.ult==='c'&&!s.clouds.length&&c.use();
  const charged=c.ult==='a';
  const count=spread?2:1;
  const duration=68+(p(3)==='c'?8:0)+(p(9)==='c'?10:0);
  const radius=(spread?23:offense?22:30)*(1+(c.s.focus==='c'?.12:0)+(z==='a'?.06:0)+(p(6)==='c'?.05:0)+(p(18)==='c'&&z?.07:0));
  const poison=120+(p(6)==='a'?8:0);
  const dose=c.skillUnit*(offense?.69:.95)*(1+(p(3)==='a'?.05:0)
    +(p(9)==='a'?.06:0)+(p(15)==='a'?.08:0)+(p(18)==='a'&&z?.10:0)
    +(z==='a'?.15:z==='b'?-.14:0)+(counter?.19:0));
  // Prorate the extra eight ticks at the same rate, but keep the four
  // server pulses 30 ticks apart. No unbudgeted expiry hit is created.
  const each=dose*(spread?1.15:1)/count*(poison/120);
  const last=(p(12)==='a'?.07:0)+(c.s.focus==='a'?.07:0);
  const root=c.root(count*each*((1+last/4)*(charged?1.5:1)+(p(12)==='c'?.15:0)));
  if(counter)root.abilityId=c.s.ultimate.id;
  // Spawn on the victim's surface, including distant direct projectile
  // attacks. The shooter must actually enter the stationary cloud to pay.
  const x=Number.isFinite(h.x)?h.x:b.x,y=Number.isFinite(h.y)?h.y:b.y;
  const d=distance(b,t)||1,dx=(t.x-b.x)/d,dy=(t.y-b.y)/d;
  for(let i=0;i<count;i++){
    const k=spread?(i?1:-1)*radius*.83:0;
    const cloud={x:clamp(x-k*dy,0,a.width),y:clamp(y+k*dx,0,a.height),r:radius,until:tick+duration,
      root,each,last,poison,charged,used:false};
    s.clouds.push(cloud);
    c.installed?.(root.id+'/'+i);
    c.note('spore311-cloud',{x:cloud.x,y:cloud.y,r:radius,rootAttackId:root.id,abilityId:root.abilityId,
      trigger:offense?'body':'direct',duration});
  }
  s.counterUntil=-1;
  s.ready=tick+151-(p(6)==='b'?8:0)-(p(15)==='c'?10:0)-(z==='b'?16:0);
}

function expire(c,s,cloud){
  const {x,y,r,root}=cloud;
  if(c.p(12)==='c'){
    s.scatter=point(cloud,c.tick);
    for(const t of c.a.duo?c.b.foes:[c.t])if(t.alive&&distance(cloud,t)<=r+t.r)
      areaHit(c,root,'spore311-scatter',cloud.each*.15,t,{x,y});
  }
  if(!cloud.bloom)return;
  s.burst=point(cloud,c.tick);
  c.note('spore311-burst',{x,y,r,rootAttackId:root.id,abilityId:root.abilityId});
  for(const t of c.a.duo?c.b.foes:[c.t])if(t.alive&&distance(cloud,t)<=r+t.r)
    areaHit(c,root,'spore311-bloom',cloud.each*.20,t,{x,y});
}

function apply(c,s,cloud){
  if(c.t.submerged323)return;
  const index=c.t.seat??0;
  if((cloud.victims??0)&1<<index||s.marks.filter(m=>m.target===c.t).length>=2||distance(cloud,c.t)>cloud.r+c.t.r)return;
  cloud.victims=(cloud.victims??0)|(1<<index);
  cloud.used=true;
  const {x,y,root,poison,each,last}=cloud;
  cloud.bloom=cloud.bloom||cloud.charged&&c.ult==='a'&&c.use();
  if(cloud.bloom)root.abilityId=c.s.ultimate.id;
  s.marks.push({root,target:c.t,base:each*(cloud.bloom?1.30:1)/4,last,
    due:c.tick+30,until:c.tick+poison,index:0});
  c.note('spore311-mark',{x,y,rootAttackId:root.id,abilityId:root.abilityId,stacks:s.marks.length,duration:poison});
}

function update(c,s){
  const {tick,t}=c;
  if(s.scatter&&tick>s.scatter.at+20)delete s.scatter;
  if(s.burst&&tick>s.burst.at+20)delete s.burst;
  for(const mark of s.marks)if(mark.target.alive&&tick===mark.due&&tick<=mark.until){
    const final=++mark.index===4;
    areaHit(c,mark.root,'spore311-dot',mark.base*(final?1+mark.last:1),mark.target,
      {x:mark.target.x,y:mark.target.y,channel:'dot',comboIndex:mark.index,final});
    mark.due+=30;
  }
  if(s.marks.length)s.marks=s.marks.filter(m=>tick<m.until&&m.target.alive);
  if(s.clouds.length)s.clouds=s.clouds.filter(cloud=>{
    if(tick>=cloud.until){expire(c,s,cloud);return false;}
    if(c.a.duo){
      for(const victim of c.b.foes.filter(t=>t.alive).sort((x,y)=>distance(x,cloud)-distance(y,cloud))){
        c.s.eventTarget=victim;
        apply(c,s,cloud);
      }
      c.s.eventTarget=null;
    }else apply(c,s,cloud);
    return true;
  });
}

export function sporearmor311(c,phase,e){
  if(phase==='init'){
    c.s.state.spore={guardAt:0,ready:0,counterUntil:-1,clouds:[],marks:[]};
    return;
  }
  const s=c.s.state.spore;
  if(phase==='hurt'&&e.amount>0&&direct(e.h)&&e.h.source===c.t)
    release(c,s,e.h,false);
  if(phase==='hit'&&e.amount>0&&e.h.kind==='body'&&direct(e.h)){
    // Prioritize a defensive response independent of pair settlement order.
    s.body=e.h;
  }
  if(phase==='post'&&s.body){
    if(c.b.hp>0&&c.t.hp>0)release(c,s,s.body,true);
    delete s.body;
  }
  if(phase==='step')update(c,s);
  if(phase==='end'){s.clouds.length=s.marks.length=0;delete s.body;}
}

export function sporearmorSnapshot(b){
  const {state:{spore:s},adapter:c}=b.sig;
  return {clouds:s.clouds.map(({x,y,r,until})=>({x,y,r,until})),
    marks:s.marks.map(({until,target})=>({x:target.x,y:target.y,until})),nodes:s.guardAt<=c.tick?1:0,
    ...(s.scatter?{scatter:s.scatter}:{}),...(s.burst?{burst:s.burst}:{})};
}

// Each direction owns six choices (Lv.3 through 18). Rows need no prior
// choice. A missing satellite, mark or path gets a short-lived carrier,
// never another direction's full upgrade. All damaging geometry goes back
// through signature-v3's bounded spawn and the arena damage ledger.
const PI=Math.PI, TAU=PI*2;
const clamp=(v,low,high)=>Math.min(high,Math.max(low,v));
const pos=o=>({x:o.x,y:o.y});
const inZone=(z,p)=>p.x>=z.zone.left&&(z.zone.rightClosed?p.x<=z.zone.right:p.x<z.zone.right);
const atBoundary=(z,p,gap)=>inZone(z,p)&&Math.min(p.x-z.zone.left,z.zone.right-p.x)<gap;
const dist=(p,q)=>Math.hypot(q.x-p.x,q.y-p.y);
const angle=(p,q)=>Math.atan2(q.y-p.y,q.x-p.x);
const heading=p=>Math.atan2(p.vy,p.vx);
const offset=(p,a,d)=>({x:p.x+Math.cos(a)*d,y:p.y+Math.sin(a)*d});
const middle=(p,q)=>({x:(p.x+q.x)/2,y:(p.y+q.y)/2});
function nearest(p,w,h){
  const d=[p.x,w-p.x,p.y,h-p.y];
  return d.indexOf(Math.min(...d));
}
const on=(trigger,cd,act,check=null,at=0)=>({trigger,cd,act,check,at});
const every=(at,cd,act,check=null)=>on('tick',cd,act,check,at);
const near=(r,cd,act)=>every(1,cd,act,z=>z.range<=r);
const hit=(cd,act,check)=>on('hit',cd,act,check);
const hurt=(cd,act,check)=>on('hurt',cd,act,check);
const wall=(cd,act,check)=>on('wall',cd,act,check);
const zone=(act,end=false)=>on(end?'domain-end':'domain',240,act,z=>!!z.zone);
const skill=(name,cd,act)=>on('skill',cd,act,z=>z.event.attack===name);
const once=3000;
const parts={crimson:'ember',frost:'shard',bolt:'spark',mace:'head',seed:'seed',
  blade:'crescent',portal:'portal',summoner:'wisp',crystal:'reflector',beam:'pulse',
  cue_master:'cue_ball',scrap_mech:'armor',prism:'shard',gravity:'satellite',hourglass:'gear'};

class Cast {
  constructor(ctx,m,event,level){
    this.ctx=ctx;this.m=m;this.event=event;this.t=ctx.tick;
    this.b=ctx.self;this.e=ctx.enemy;this.zone=ctx.zone;
    this.w=ctx.width;this.h=ctx.height;this.domain=level===18;this.active=false;
  }
  get aim(){return angle(this.b,this.e);}
  get range(){return dist(this.b,this.e);}
  get center(){return this.zone||{x:this.w/2,y:this.h/2};}
  get past(){return this.m.path.at(-3)??this.clip(offset(this.b,heading(this.b),-44));}
  get last(){return this.m.path.at(-1)??this.past;}
  get edge(){return nearest(this.b,this.w,this.h);}
  get farEdge(){return nearest(this.e,this.w,this.h);}
  get target(){return this.clip({x:this.e.x+this.e.vx*.11,y:this.e.y+this.e.vy*.11});}
  get cue(){return this.own('hero-cue')||this.own('cue');}
  get armor(){return this.b.hero?.resource??3;}
  own(kind){return this.ctx.objects.find(o=>o.owner?.id===this.b.id&&!o.cancelled&&!o.retired&&o.kind===kind);}
  clip(p){return {x:clamp(p.x,2,this.w-2),y:clamp(p.y,2,this.h-2)};}
  wall(side=this.edge,p=this.b){
    const l=this.domain?this.zone.left:0,r=this.domain?this.zone.right:this.w;
    return {x:side<2?(side?r-4:l+4):clamp(p.x,l+4,r-4),y:side>1?(side===3?this.h-4:4):clamp(p.y,4,this.h-4)};
  }
  create(kind,p,r,damage,opts){
    const x=this.domain?clamp(p.x,this.zone.left+2,this.zone.right-2):p.x;
    if(this.ctx.spawn({kind,x,y:p.y,r,damage,life:8,domain:this.domain,...opts}))this.active=true;
  }
  burst(kind,p,r,d,delay=3,opts={}){
    this.create(kind,this.clip(p),r,d,{delay,...opts});
  }
  line(kind,p,q,r,d,delay=6,opts={}){
    const end=this.clip(q);
    this.create(kind,this.clip(p),r,d,{x2:end.x,y2:end.y,delay,...opts});
  }
  shot(kind,p,q,d,opts={}){
    const {speed=248,turn=0,r=6,...settings}=opts;
    const a=angle(p,q)+turn;
    this.create(kind,this.clip(p),r,d,{vx:speed*Math.cos(a),vy:speed*Math.sin(a),
      life:60,part:parts[this.b.classId],...settings});
  }
  fan(kind,p,q,count,spread,d,opts={}){
    for(let i=0;i<count;i++)this.shot(kind,p,q,d,{turn:(i-(count-1)/2)*spread,...opts});
  }
  orbit(kind,radius,spin,d,life=60,start=this.b.angle,opts={}){
    this.create(kind,offset(this.b,start,radius),6,d,{orbit:radius,angle:start,spin,life,
      part:parts[this.b.classId],pierce:true,...opts});
  }
  shove(who,a,force){this.ctx.impulse(who,Math.cos(a)*force,Math.sin(a)*force);this.active=true;}
  launch(who,p,speed){this.ctx.launch(who,p.x,p.y,speed);this.active=true;}
  jump(who,p){this.ctx.teleport(who,p.x,p.y);this.active=true;}
  guard(hp,time){if(this.ctx.shield(hp,time)>0)this.active=true;}
  heal(hp){if(this.ctx.heal(hp)>0)this.active=true;}
  slow(time,factor=.65){this.ctx.slow(this.e,time,factor);this.active=true;}
  hasten(ticks){
    if(this.b.next>this.t+1){this.b.next=Math.max(this.t+1,this.b.next-ticks);this.active=true;}
  }
  steer(o,q,speed){
    const a=angle(o,q);
    o.vx=Math.cos(a)*speed;o.vy=Math.sin(a)*speed;this.active=true;
  }
}

// Observe only base contacts and actual motion. Keep at most eight trail
// positions and two counters per mechanic, even during a full 40s duel.
function observe(ctx,m,ev){
  const {self:b,enemy:e,tick:t,width:w,height:h}=ctx;
  if(ev.kind==='tick'){
    if(m.t===t)return;
    m.t=t;
    if(['frost','gravity','crystal'].includes(b.classId)){
      const i=nearest(e,w,h);
      const touching=[e.x,w-e.x,e.y,h-e.y][i]<=e.r+3;
      if(touching&&m.edge!==i){
        m.wallCount??=[0,0,0,0];m.wallCount[i]++;m.touch=t;
      }
      m.edge=touching?i:-1;
    }
    if(t%10===0){m.path.push(pos(b));if(m.path.length>8)m.path.shift();}
    if(t%8===0){m.trail.push(pos(e));if(m.trail.length>6)m.trail.shift();}
    if(b.classId==='cue_master'){
      const o=ctx.objects.find(o=>o.kind==='hero-cue'&&o.owner?.id===b.id);
      if(o){
        if(m.cueId!==o.id){m.cueHits=0;m.cueId=o.id;}
        if(o.bounces>m.cueHits){m.prevRail=m.rail;m.rail=nearest(o,w,h);m.cushion=t;}
        m.cueHits=o.bounces??0;m.lastCue=pos(o);
      }
    }
    if(b.classId==='scrap_mech'){
      const armor=b.hero?.resource??3;
      if((m.armor??3)>armor){m.detach=t;m.piece=pos(b);}
      m.armor=armor;
    }
  }else if(m.ev!==ev){
    m.ev=ev;
    if(ev.kind==='hit'){
      m.previousContact=m.hit;m.hit=t;m.hits++;m.lastHit=pos(e);
      if(ev.attack==='mace')m.mace=t;
      if(ev.attack==='blaze')m.blaze=t;
    }else if(ev.kind==='hurt'){
      m.prevWound=m.wound;m.wound=pos(b);m.prevHurt=m.hurt;m.hurt=t;
    }else if(ev.kind==='wall'){
      m.lastWall=m.wall;m.wall=pos(b);m.wallAt=t;
    }else if(ev.kind==='skill'){
      if(ev.attack==='portal-warning')m.beforeGate=heading(b);
      if(ev.attack==='portal'){m.entry=m.path.at(-1)??pos(b);m.exit=pos(b);m.gate=t;}
      if(ev.attack==='dash')m.dash=t;
      if(ev.attack==='beam')m.beam=t;
      if(ev.attack==='icewave')m.ice=t;
      if(ev.attack==='bloom')m.flower=Number.isFinite(ev.x)&&Number.isFinite(ev.y)?pos(ev):pos(b);
    }
  }
}

function row(id,lv,direction){return recipes[id]?.[direction]?.[lv/3-1];}
export const signatureCooldown=(id,lv,direction)=>row(id,lv,direction)?.cd;
export const augmentTrigger=(id,lv,direction)=>row(id,lv,direction)?.trigger;
export function runAugment(ctx,pick,event){
  const r=row(pick.classId,pick.level,pick.direction);
  if(!r||!ctx.enemy||ctx.self.classId!==pick.classId||pick.level>ctx.self.level+1)return false;
  const m=ctx.state.augments??={path:[],trail:[],ready:{},hits:0,hit:-999,hurt:-999};
  observe(ctx,m,event);
  if(event.kind!==r.trigger||ctx.tick<(m.ready[pick.id]??r.at)||pick.level===18&&!ctx.zone)return false;
  const z=new Cast(ctx,m,event,pick.level);
  if(r.check&&!r.check(z))return false;
  r.act(z);
  if(!z.active)return false;
  m.ready[pick.id]=ctx.tick+r.cd;
  return true;
}

// Carriers keep a mixed path playable without granting the missing upgrade.
// A spawned carrier uses a real slot and a visible sprite, but does not
// count as a proc. Only a subsequent collision commits the cooldown.
function owned(z,kinds){
  return z.ctx.objects.filter(o=>o.owner===z.b&&kinds.includes(o.kind)&&!o.retired&&!o.cancelled&&
    !(o.from>z.t||o.expires<=z.t||o.warning));
}
function pickup(z,kind,part){
  const piece=owned(z,[kind])[0];
  if(piece){
    if(dist(z.b,piece)<=z.b.r+piece.r){piece.retired=true;return true;}
    z.steer(piece,z.b,315);
    z.active=false;
  }else if((z.m[kind]??0)<=z.t){
    const p=z.clip(offset(z.b,heading(z.b),-38));
    if(z.ctx.spawn({...p,kind,part,r:7,life:47,field:false,damage:0}))z.m[kind]=z.t+38;
  }
  return false;
}
function collectFruit(z){
  const m=z.m;
  if(!(m.harvested>=3)){
    if((m.gatherAfter??0)>z.t)return;
    const seed=owned(z,['seed','gather','seedling','sprout']).find(o=>
      !o.gathered&&dist(z.b,o)<=z.b.r+7);
    if(seed)seed.gathered=true;
    else if(!pickup(z,'pip','seed'))return;
    m.gatherAfter=z.t+40;
    m.harvested=(m.harvested??0)+1;
    if(m.harvested<3)return;
  }
  z.burst('fruit',z.target,49,14,18,{knockback:113,part:'basket'});
  if(z.active)m.harvested=0;
}
function recoverPlate(z){
  const m=z.m;
  if(m.recovered===z.t)return true; // 3B and 9B can share one catch.
  if(z.armor===3||m.detach==null||m.collected===m.detach)return false;
  const part=owned(z,['hero-scrap-blade','magnet']).find(o=>dist(z.b,o)<=z.b.r+o.r);
  if(!part&&!pickup(z,'plate','armor'))return false;
  m.recovered=z.t;m.collected=m.detach;m.piece=null;
  return true;
}
function acceleratePair(z){
  const balls=owned(z,['hero-cue','cue']);
  for(const [i,p] of balls.entries())for(const q of balls.slice(i+1)){
    if(dist(p,q)>p.r+q.r)continue;
    const axis=dist(p,q)>.01?angle(p,q):heading(p);
    for(const [ball,dir] of [[p,axis+PI],[q,axis]]){
      const speed=Math.hypot(ball.vx,ball.vy);
      z.steer(ball,offset(ball,dir,20),Math.min(438,speed*1.23+48));
    }
    return;
  }
  const p=balls[0];
  if(!p||balls.length>1||(z.m.partnerAfter??0)>z.t)return;
  const start=z.clip(offset(p,heading(p),32));
  const dir=angle(start,p);
  if(z.ctx.spawn({...start,kind:'cue',part:'cue_ball',r:7,damage:6,life:65,bounces:2,
    vx:170*Math.cos(dir),vy:170*Math.sin(dir)}))z.m.partnerAfter=z.t+80;
}

const recipes={
  crimson:{
    a:[
      hit(once,z=>z.burst('kindle',z.e,24,6,15,{life:34})),
      wall(84,z=>z.burst('powder',z.wall(),30,7,8,{life:66})),
      every(12,86,z=>z.burst('wallfire',z.wall(z.farEdge,z.e),32,7,2,{knockback:70}),
        z=>Math.min(z.e.x,z.w-z.e.x,z.e.y,z.h-z.e.y)<z.e.r+5),
      hit(82,z=>z.fan('embers',z.b,z.e,2,.35,4,{speed:145,delay:3}),z=>z.m.lastWall&&z.m.wallAt>z.m.previousContact),
      hit(100,z=>{z.burst('flashfire',z.e,19,3,1);z.burst('aftershock',z.e,36,6,12);}),
      zone(z=>{z.burst('sunflower',z.center,43,9,18);z.fan('petals',z.center,z.e,3,TAU/3,4);})
    ],
    b:[
      near(53,48,z=>z.burst('heat',middle(z.b,z.e),17,4,0,{life:32})),
      every(12,42,z=>z.line('tail',z.past,z.b,9,4,1,{life:35})),
      every(30,72,z=>z.line('scorch',z.past,z.b,17,2,1,{interval:13,life:52,pierce:true})),
      hit(75,z=>z.burst('ignite',z.e,30,6,2,{knockback:48}),
        z=>z.event.attack==='blaze'||z.e.dots?.size||z.m.hits>=2),
      every(90,120,z=>{for(const p of [z.last,z.past,z.m.path[0]??z.b])z.burst('rekindle',p,21,4,5);}),
      zone(z=>{z.line('wildfire',z.m.path[0]??z.b,z.b,16,7,5,{life:65});z.burst('returnfire',z.past,40,8,16);})
    ],
    c:[
      wall(65,z=>z.launch(z.b,z.e,274)),
      every(33,75,z=>{z.shove(z.b,heading(z.b),83);z.burst('jet',offset(z.b,heading(z.b),-21),13,4,0);}),
      wall(80,z=>z.launch(z.b,z.target,335),z=>z.t-z.m.hit<95),
      every(1,once,z=>z.launch(z.b,z.target,405),z=>z.b.hp<=z.b.maxHp*.5),
      on('enemy-wall',60,z=>z.shot('firebird',z.b,z.e,11,{homing:.16,r:10,speed:330}),
        z=>z.t-z.m.blaze<=33),
      every(1,75,z=>{z.shove(z.b,z.aim,145);z.burst('takeoff',z.b,22,5,1);},
        z=>atBoundary(z,z.b,z.b.r+6))
    ]
  },
  mace:{
    a:[
      hit(35,z=>z.shove(z.e,z.aim,116),z=>z.event.attack==='mace'),
      hit(60,z=>{z.shove(z.e,z.aim,81);z.shove(z.b,z.aim,-61);}),
      on('slam',61,z=>z.fan('grit',z.wall(z.farEdge,z.e),z.e,3,.76,3,{r:4,bounces:1})),
      on('slam',70,z=>{
        if(z.m.slamSide!==z.farEdge)z.burst('ricochet',z.e,29,7,6,{knockback:118});
        z.m.slamSide=z.farEdge;
      }),
      every(25,90,z=>{z.shove(z.e,-PI/2,142);z.burst('uppercut',z.e,25,6,1);},
        z=>z.range<64&&z.e.y*z.e.vy+z.e.x*z.e.vx>0&&z.m.mace>z.t-56),
      zone(z=>{const p=z.wall(z.farEdge,z.e);z.burst('anvil',p,43,13,20,{life:96,knockback:150});})
    ],
    b:[
      every(1,once,z=>{z.b.angle=(z.b.angle+.46)%TAU;z.orbit('spin',32,.098,6,61);}),
      every(7,130,z=>z.orbit('submace',31,.048,6,111,z.b.angle+PI)),
      every(125,131,z=>z.burst('whirl',z.b,51,7,5,{pull:6,life:20})),
      every(122,116,z=>z.orbit('longarm',48,.065,8,94),z=>z.t-(z.m.mace??0)>97),
      hit(96,z=>{z.orbit('twin',32,-.15,4,31,z.b.angle+PI);z.burst('maelstrom',z.e,25,4,14,{pull:5});},
        z=>z.event.attack==='mace'),
      every(1,75,z=>{const p=offset(z.b,z.aim,22);
        z.line('foreswing',p,offset(p,z.aim,37),15,8,5,{knockback:110});},z=>inZone(z,z.b))
    ],
    c:[
      hit(78,z=>{z.shove(z.b,heading(z.b),-38);z.burst('plummet',z.e,22,7,4,{knockback:123});},
        z=>z.event.attack==='mace'),
      hit(66,z=>{z.shove(z.e,-PI/2,115);z.orbit('joint',34,.083,4,28,z.b.angle,{part:'joint'});}),
      every(1,115,z=>z.burst('drop',offset(z.b,PI/2,32),44,11,18,{knockback:140}),z=>Math.sin(z.b.angle)<-.94),
      every(28,105,z=>z.line('rift',z.wall(),z.wall(z.edge,z.e),19,8,15,{life:55}),z=>z.range>104),
      every(64,113,z=>z.shot('quake',z.wall(z.farEdge,z.b),z.e,9,{homing:.08,r:12,speed:162})),
      zone(z=>z.burst('landfall',z.target,54,17,13,{knockback:160}),true)
    ]
  },
  cue_master:{
    a:[
      every(1,115,z=>z.steer(z.cue,z.e,370),z=>z.cue&&z.m.cushion===z.t&&z.m.cueHits===1),
      every(12,98,z=>z.line('chalk',z.m.lastWall??z.b,z.cue||z.e,6,5,1,{life:43})),
      every(1,104,z=>z.burst('doublebank',z.cue,33,7,3,{life:26}),z=>z.cue&&z.m.cueHits>=2&&z.m.cushion===z.t),
      every(1,85,z=>z.steer(z.cue,offset(z.cue,heading(z.cue),50),316),
        z=>z.cue&&z.m.prevRail!==undefined&&z.m.prevRail!==z.m.rail&&z.m.cushion===z.t),
      hit(105,z=>z.burst('threebank',z.e,39,11,1,{knockback:107}),
        z=>z.m.cueHits>=3&&z.event.attack==='hero-cue'),
      every(1,80,z=>{z.steer(z.cue,z.target,349);z.burst('rail',z.cue,22,5);},
        z=>z.cue&&atBoundary(z,z.cue,11))
    ],
    b:[
      hit(once,z=>z.shot('cue',z.b,z.e,7,{bounces:3,life:158,r:7})),
      every(35,120,z=>z.fan('cue',z.b,z.e,2,.46,4,{bounces:2,speed:202,life:100})),
      every(48,115,acceleratePair),
      every(99,130,z=>z.shot('cue',z.wall((z.m.rail??z.edge)^1,z.cue||z.b),z.e,8,{bounces:2,life:112})),
      hit(125,z=>{z.shot('cue',z.b,z.e,3,{speed:337});z.burst('break',middle(z.e,z.cue||z.b),30,7,7);},
        z=>z.event.attack==='hero-cue'||z.t-z.m.previousContact<23),
      zone(z=>z.shot('cue',z.center,z.e,10,{bounces:5,pierce:true,life:171,interval:44,r:8}))
    ],
    c:[
      hit(once,z=>z.line('sight',z.cue||z.b,z.e,5,7,10)),
      every(16,112,z=>z.steer(z.cue,z.target,349),z=>!!z.cue),
      near(154,90,z=>{if(z.cue)z.steer(z.cue,z.e,366);else z.shot('cue',z.b,z.e,6,{speed:327});}),
      every(100,100,z=>z.line('aim',z.cue||z.b,z.target,8,9,18,{life:18}),z=>z.t-z.m.hit>70),
      hit(87,z=>{if(z.cue)z.steer(z.cue,z.b,303);z.shot('return',z.e,z.b,4,{bounces:1});},
        z=>z.event.attack==='hero-cue'),
      every(1,79,z=>z.steer(z.cue,z.e,380),z=>z.cue&&inZone(z,z.cue)&&dist(z.cue,z.center)<45)
    ]
  },
  scrap_mech:{
    a:[
      hurt(once,z=>z.orbit('plate',32,.085,7,152,z.aim)),
      every(20,113,z=>z.shot('booster',offset(z.b,z.aim+PI/2,16),z.e,6,{speed:315,r:9,bounces:1})),
      every(1,92,z=>z.shot('hunter',z.m.piece||z.b,z.e,6,{speed:153,homing:.13,life:93}),z=>z.armor<3),
      wall(75,z=>{const o=z.own('hunter')||z.own('booster');if(o)z.steer(o,z.target,327);
        else z.shot('reverse',z.wall(),z.target,6,{bounces:2});},z=>z.armor<3),
      every(24,131,z=>{for(const side of [-1,1])z.shot('pincer',offset(z.b,z.aim+side*PI/2,39),z.e,5,{homing:.04,r:8});},z=>z.armor<=1),
      zone(z=>{z.shot('relight',z.m.piece||z.center,z.target,9,{bounces:2,r:10});z.orbit('relay',35,.09,6,91);})
    ],
    b:[
      every(15,95,z=>{
        z.b.hero.resource=Math.min(3,z.armor+1);z.m.armor=z.armor;
        z.heal(4);z.shove(z.b,z.aim,48);
      },recoverPlate),
      every(36,113,z=>{z.shot('magnet',z.m.piece||z.wall(),z.b,5,{pull:4,pierce:true});z.guard(3,44);}),
      every(1,86,z=>z.guard(7,93),recoverPlate),
      every(20,124,z=>z.burst('assemble',z.b,63,6,2,{knockback:141}),z=>z.armor===3||z.ctx.shieldHP>0),
      every(1,95,z=>z.shot('punch',z.b,z.target,9,{r:11,knockback:127,speed:348}),z=>z.m.detach===z.t&&z.armor<2),
      zone(z=>{z.guard(9,148);z.line('weld',z.m.piece||z.wall(),z.b,13,8,5,{pull:9});})
    ],
    c:[
      every(1,38,z=>z.shove(z.b,heading(z.b),30*(3-z.armor)),z=>z.armor<3),
      hurt(92,z=>{z.shove(z.b,z.aim+PI,57);z.burst('vent',z.b,36,5,3,{slow:18});}),
      every(1,once,z=>z.launch(z.b,z.target,387),z=>z.armor===0),
      every(1,85,z=>z.launch(z.b,z.e,353),z=>z.b.hp<z.b.maxHp*.43&&z.t-z.m.wallAt<12),
      every(18,54,z=>z.line('exhaust',z.past,z.b,14,5,0,{life:43})),
      every(1,104,z=>{z.launch(z.b,z.target,340);z.burst('overdrive',z.b,43,8,4,{knockback:100});},z=>inZone(z,z.b))
    ]
  },
  frost:{
    a:[
      near(84,87,z=>{z.slow(31,.74);z.burst('rime',z.b,70,3,1);}),
      every(11,106,z=>z.orbit('icicle',23,.079,6,88,z.aim,{r:8})),
      near(93,107,z=>{
        const threshold=z.m.thresholdUntil>=z.t?2:3;
        if(z.t-(z.m.layerAt??-1)>=24){z.m.layerAt=z.t;z.m.layers=(z.m.layers??0)+1;}
        if(z.m.layers>=threshold){z.m.layers=0;z.burst('shatter',z.e,35,12,4,{knockback:90});}
      }),
      hit(83,z=>z.burst('chill',z.e,24,4,14,{slow:31,life:54}),z=>z.event.attack==='icewave'||z.e.slowUntil>=z.t),
      hit(110,z=>{z.fan('splinter',z.e,z.b,2,PI,3);z.burst('refreeze',z.e,40,7,19,{pull:7});}),
      every(1,75,z=>{
        z.m.thresholdUntil=z.t+85;z.m.layers=Math.min(2,(z.m.layers??0)+1);
        z.line('fracture',z.wall(0),z.wall(1),9,6,9,{slow:22});
      },z=>atBoundary(z,z.e,32))
    ],
    b:[
      wall(86,z=>z.burst('frostprint',z.wall(),26,5,0,{slow:25,life:69})),
      every(22,75,z=>z.line('skate',z.m.path[0]??z.past,z.b,8,4,1,{life:50,slow:19})),
      every(35,93,z=>z.line('icepath',z.past,z.b,13,5,0,{life:55,slow:44})),
      every(1,100,z=>z.burst('hail',z.wall(z.farEdge,z.e),32,10,8,{slow:35}),z=>z.m.touch===z.t&&z.m.wallCount[z.farEdge]>=2),
      every(49,111,z=>z.burst('icewall',z.past,31,8,8,{life:54,knockback:121})),
      zone(z=>{for(const i of [0,1])z.line('glacier',z.wall(i,{y:7}),z.wall(i,{y:z.h-7}),21,8,6,{slow:53,life:123});})
    ],
    c:[
      hurt(once,z=>z.guard(10,171)),
      every(4,145,z=>{z.guard(5,100);z.orbit('crown',25,-.052,4,100,-PI/2);}),
      hurt(95,z=>{z.guard(2,29);z.burst('thaw',z.b,54,7,4,{slow:33});}),
      hit(70,z=>z.guard(6,101),z=>z.event.attack==='icewave'||z.range<80),
      hurt(110,z=>z.burst('iceflower',z.b,64,10,8,{knockback:81,slow:33}),z=>z.ctx.shieldHP<4),
      zone(z=>{z.guard(13,161);z.orbit('coronet',34,.067,6,132);})
    ]
  },
  bolt:{
    a:[
      every(1,once,z=>z.hasten(23)),
      every(53,129,z=>{z.hasten(16);z.shot('coil',z.b,z.target,4,{speed:321});}),
      every(1,129,z=>z.launch(z.b,z.e,372),z=>z.t-z.m.dash>=29&&z.t-z.m.dash<=40),
      every(1,105,z=>z.hasten(42),z=>z.t-z.m.dash>=34&&z.m.hit<z.m.dash),
      wall(110,z=>{const dir=z.aim+(z.edge%2?.47:-.47);z.launch(z.b,offset(z.b,dir,80),366);z.shot('zigzag',z.b,z.e,5,{turn:-.33,bounces:2});}),
      near(200,once,z=>{if(inZone(z,z.b)){z.hasten(94);z.burst('charge',z.b,41,6,2);}})
    ],
    b:[
      hit(75,z=>z.burst('spark',z.e,24,6,9,{life:21})),
      wall(81,z=>z.burst('pin',z.wall(),23,5,2,{life:79})),
      every(63,105,z=>z.line('arc',z.m.wall??z.wall(),z.m.lastHit??z.e,8,7,5)),
      wall(97,z=>{z.burst('pin',z.m.lastWall,24,5,4,{life:73});z.burst('pin',z.wall(),21,5,3,{life:66});},
        z=>z.m.lastWall&&nearest(z.m.lastWall,z.w,z.h)!==z.edge),
      every(55,98,z=>{const p=z.m.wall??z.wall(),q=z.wall(z.edge^1,z.e);
        z.shot('current',p,q,6,{speed:367,pierce:true});z.shot('current',q,p,6,{speed:367,delay:21});}),
      zone(z=>{for(const x of [z.zone.left+9,z.zone.right-9])for(const y of [9,z.h-9])z.shot('pin', {x,y},z.target,4,{speed:181,r:5,delay:9});})
    ],
    c:[
      skill('dash',80,z=>z.line('stored',z.b,offset(z.b,heading(z.b),159),8,clamp(z.t/20,3,7),5)),
      every(59,97,z=>z.burst('thunder',z.target,42,6,17,{knockback:59})),
      every(1,133,z=>z.burst('strike',z.b,54,9,4,{slow:14}),z=>z.t-z.m.dash>=28&&z.t-z.m.dash<45),
      hurt(86,z=>{z.hasten(26);z.guard(3,60);}),
      every(112,131,z=>z.burst('capacitor',z.b,75,9,9,{knockback:108})),
      zone(z=>z.burst('discharge',z.center,76,15,8,{knockback:144}),true)
    ]
  },
  seed:{
    a:[
      wall(82,z=>z.burst('sprout',z.wall(),23,6,17,{life:90,part:'bud'})),
      every(44,98,z=>z.shot('root',z.own('seed')??z.b,z.e,5,{speed:171,homing:.07,part:'hook',slow:25})),
      every(47,104,z=>z.line('vine',z.own('seed')??z.past,z.b,6,7,5,{life:72})),
      every(24,102,z=>z.line('nettle',z.wall(),z.own('seed')??z.b,9,6,5,{life:76,slow:36})),
      every(55,123,z=>{const p=z.own('seed')??z.past;
        z.line('bramble',p,z.wall(),7,4,1,{life:75});
        z.line('bramble',p,z.wall(z.edge^1,z.e),9,7,15,{life:63,knockback:84});}),
      zone(z=>z.line('hedge',z.wall(0,z.e),z.wall(1,z.b),12,9,7,{life:144,interval:66,slow:20,pierce:true}))
    ],
    b:[
      every(44,94,z=>z.burst('blossom',z.own('seed')??z.past,42,6,7,{part:'bloom'}),z=>dist(z.own('seed')??z.past,z.e)<76),
      every(11,122,z=>z.orbit('pollen',27,.058,6,103,z.b.angle,{part:'pollen'})),
      skill('bloom',73,z=>z.fan('petal',z.m.flower,z.e,3,.71,4,{r:5})),
      hit(79,z=>z.burst('seedling',z.e,25,7,13,{life:58,part:'bud'}),z=>z.m.hits%2===0),
      every(84,151,z=>{const line=[z.own('seed')??z.m.path[0]??z.past,z.past,z.b];
        line.forEach((p,i)=>z.burst('firework',p,38,4,6+i*7,{part:'bloom'}));}),
      zone(z=>{const p=z.own('seed')??z.center;
        z.shot('flower',p,z.e,7);z.shot('flower',p,z.target,8,{delay:14,homing:.05});})
    ],
    c:[
      every(50,91,z=>{z.heal(4);z.shot('gather',z.own('seed')??z.past,z.b,3,{speed:177});}),
      every(19,115,z=>{z.guard(4,96);z.orbit('basket',24,-.071,4,95,z.aim,{part:'basket'});}),
      every(65,108,z=>{z.guard(4,83);z.burst('thorns',z.b,28,5,0,{life:19});}),
      hurt(100,z=>z.burst('husk',z.b,31,8,14,{part:'bud',life:81}),z=>z.ctx.shieldHP<3),
      every(1,164,collectFruit),
      zone(z=>{z.heal(10);z.shot('harvest',z.center,z.b,8,{r:13,pierce:true});},true)
    ]
  },
  blade:{
    a:[
      near(74,83,z=>{z.hasten(12);z.orbit('swing',33,.16,5,21,z.aim-1.2);}),
      every(5,112,z=>z.orbit('moonlet',32,.057,5,96,z.b.angle+PI)),
      every(46,104,z=>z.orbit('backswing',39,-.17,7,35,z.aim+1.7)),
      near(62,74,z=>{z.hasten(20);z.shove(z.b,z.aim,78);}),
      every(123,136,z=>z.orbit('whirlblade',47,.22,9,29,z.aim,{r:17})),
      every(1,94,z=>z.orbit('luna',44,.11,8,61,z.aim+PI/2))
    ],
    b:[
      every(44,115,z=>z.shot('longmoon',z.b,z.target,7,{r:8,speed:319,life:81,pierce:true})),
      every(53,97,z=>z.fan('fork',z.b,z.target,2,.22,4,{r:7,speed:315})),
      every(64,106,z=>z.fan('split',z.clip(offset(z.b,z.aim,Math.min(81,z.range*.64))),z.e,2,.68,6,{bounces:1})),
      hit(88,z=>z.shot('renew',z.e,z.b,8,{bounces:1,pierce:true}),z=>z.range>91||z.event.attack==='crescent'),
      every(54,112,z=>{for(const i of [0,1])z.shot('twinmoon',z.wall(i,z.b),z.e,6,{homing:.03});}),
      zone(z=>z.fan('halfmoon',z.wall(z.e.x<z.zone.x?0:1,z.e),z.target,2,.32,8,{bounces:2,life:106}))
    ],
    c:[
      every(40,105,z=>z.shot('sheath',z.b,z.target,6,{delay:12,speed:348}),z=>z.t-z.m.hurt>35),
      every(13,122,z=>{z.guard(4,100);z.hasten(13);}),
      near(69,102,z=>z.line('draw',z.b,offset(z.b,z.aim,74),11,9,2,{knockback:77})),
      near(55,133,z=>{z.jump(z.b,offset(z.b,z.aim+PI/2,28));z.guard(5,24);}),
      every(40,127,z=>{z.line('slash',z.past,z.target,8,4,5);z.line('echo',z.target,z.past,12,7,24);}),
      every(1,once,z=>{z.hasten(88);z.fan('fullmoon',z.b,z.e,3,.31,6);},z=>inZone(z,z.b))
    ]
  },
  portal:{
    a:[
      skill('portal',96,z=>z.jump(z.b,offset(z.e,heading(z.e),-44))),
      skill('portal',82,z=>{z.shove(z.b,z.aim,99);z.burst('exit',z.b,27,4,1,{part:'portal'});}),
      skill('portal',90,z=>z.burst('breach',z.b,47,7,2,{knockback:94})),
      skill('portal-warning',103,z=>{
        const exit=z.b.state?.portalExit;
        if(exit){const q=offset(z.e,heading(z.e),clamp(z.range*.19,4,32));
          exit.x=clamp(q.x,z.b.r,z.w-z.b.r);exit.y=clamp(q.y,z.b.r,z.h-z.b.r);z.active=true;}
        else z.shot('fold',z.b,z.target,7,{homing:.055});
      }),
      every(1,133,z=>{const start=z.m.entry??z.past;z.jump(z.b,start);z.shot('reentry',start,z.e,7,{part:'portal'});},
        z=>z.t-z.m.gate===25),
      zone(z=>{for(const i of [0,1])z.shot('gate',z.wall(i,z.e),z.e,8,{delay:7,r:11});})
    ],
    b:[
      skill('portal',105,z=>z.burst('entrance',z.m.entry??z.past,31,6,3,{life:101,part:'portal'})),
      every(28,108,z=>z.burst('sensor',z.m.entry??z.b,42,5,12,{life:73,slow:34})),
      every(42,130,z=>{const at=z.m.entry??z.past;
        if(dist(z.e,at)<39){z.jump(z.e,z.wall(z.farEdge^1,z.e));z.slow(11);}
        else z.burst('trapdoor',at,26,5,3,{life:51,part:'portal'});
      },z=>dist(z.e,z.m.entry??z.past)<39||z.t%180===0),
      every(1,103,z=>z.burst('rupture',z.e,30,8,7,{knockback:114}),
        z=>z.m.hits>=1&&dist(z.e,z.m.entry??z.past)<63),
      skill('portal',131,z=>z.burst('collapse',z.m.entry??z.past,49,10,33,{part:'portal'})),
      zone(z=>z.line('partition',z.wall(0,z.e),z.wall(1,z.e),19,8,13,{life:103,slow:31}))
    ],
    c:[
      skill('portal',100,z=>z.launch(z.b,offset(z.b,z.m.beforeGate??heading(z.b),74),253)),
      skill('portal',116,z=>z.burst('widegate',z.m.entry??z.past,53,6,1,{part:'portal',pull:7,life:18})),
      every(1,96,z=>{
        // Take only a direct, unreflected projectile. Never copy a hazard,
        // summon, another proc, an ultimate, or the opponent's attack root.
        const incoming=z.ctx.objects.find(o=>o.owner===z.e&&!o.signature&&!o.field&&!o.summon&&
          !o.reflected&&!o.cancelled&&o.hit?.size===0&&o.tags?.includes('reflectable')&&dist(z.b,o)<47);
        if(!incoming&&z.t-z.m.hurt!==1)return;
        if(incoming){incoming.cancelled=true;z.active=true;}
        else z.guard(4,65);
        z.shot('stored',z.m.exit??z.b,z.e,6,{speed:221,delay:27,part:'portal'});
      }),
      every(63,131,z=>z.shot('voidball',z.m.entry??z.past,z.e,8,{r:9,homing:.047,bounces:1}),z=>z.t-z.m.hurt>37),
      hurt(104,z=>z.fan('copied',z.m.exit??z.b,z.e,2,.28,6,{delay:11,bounces:1})),
      zone(z=>{for(const p of [z.m.entry??z.wall(0),z.m.exit??z.wall(1),z.center])z.shot('salvo',p,z.e,6,{delay:13});})
    ]
  },
  summoner:{
    a:[
      hit(once,z=>z.burst('imprint',z.b,22,7,11,{life:86,part:'wisp'})),
      every(26,88,z=>z.line('ribbon',z.past,z.b,11,5,1,{life:39})),
      every(41,91,z=>z.shot('double',z.past,z.b,7,{speed:322,pierce:true})),
      every(74,139,z=>z.shot('correct',z.past,z.target,7,{speed:204,homing:.062}),z=>z.t-z.m.hit>55),
      every(63,136,z=>{z.line('cross',z.past,z.target,7,6,8);z.line('cross',z.b,z.m.trail[0]??z.e,7,6,9);}),
      zone(z=>z.shot('oldest',z.m.path[0]??z.past,z.b,13,{r:12,bounces:2,pierce:true}))
    ],
    b:[
      near(69,92,z=>z.burst('scent',z.e,23,5,11,{life:38,slow:24})),
      every(47,125,z=>z.shot('claw',z.own('familiar')??z.past,z.e,5,{homing:.044,speed:209})),
      near(97,127,z=>z.shot('pounce',z.own('familiar')??z.last,z.target,6,{speed:331,r:8,delay:5})),
      near(116,152,z=>z.fan('twins',z.m.trail.at(-1)??z.e,z.target,2,1,4,{delay:16,homing:.038})),
      every(74,166,z=>{for(const i of [0,1])z.shot('flank',z.wall(i,z.e),z.e,5,{delay:9,homing:.044});}),
      every(1,118,z=>z.burst('transfer',z.e,26,8,13,{part:'wisp',slow:25}),z=>inZone(z,z.e))
    ],
    c:[
      every(125,160,z=>{z.heal(2);z.shot('collect',z.own('familiar')??z.past,z.b,4);}),
      every(17,124,z=>{z.guard(5,101);z.orbit('cloak',22,-.049,4,100);}),
      every(154,163,z=>z.burst('giant',z.b,38,7,8,{life:50,follow:true,knockback:79})),
      hurt(112,z=>{z.guard(3,30);z.shot('shed',z.b,z.e,7,{bounces:1,r:8});}),
      every(65,111,z=>z.shot('rejoin',z.own('shed')??z.wall(z.farEdge,z.e),z.b,10,{r:13,pierce:true,speed:331})),
      zone(z=>{z.guard(8,100);z.burst('fusion',z.b,62,9,6,{pull:16});},true)
    ]
  },
  crystal:{
    a:[
      hurt(82,z=>{z.guard(5,69);z.shove(z.b,z.aim+PI,41);}),
      every(7,137,z=>{z.guard(5,107);z.orbit('mirror',22,.044,4,88,z.aim);}),
      hurt(86,z=>z.shot('reflect',z.b,z.e,7,{speed:322,bounces:1,delay:3})),
      hurt(65,z=>z.shot('chip',z.b,z.target,6,{speed:339,r:5}),z=>z.range<71||z.event.attack==='block'),
      hurt(117,z=>{z.shot('mirror',z.b,z.e,5);z.shot('image',z.b,z.target,5,{delay:11,turn:.19});}),
      on('hurt',once,z=>z.fan('splitglass',z.b,z.e,2,.47,9,{bounces:1}))
    ],
    b:[
      hurt(77,z=>z.burst('residue',z.b,16,5,5,{life:74,part:'reflector'})),
      every(12,122,z=>z.orbit('lens',34,.089,6,115,z.b.angle,{pull:6})),
      hurt(104,z=>z.shot('release',z.own('lens')??offset(z.b,z.aim+1,19),z.e,8,{r:8,homing:.07})),
      every(81,120,z=>z.burst('embed',z.wall(z.farEdge,z.e),28,7,12,{part:'reflector',life:84}),z=>z.t-z.m.hit>41),
      every(89,142,z=>z.shot('retrieve',z.own('embed')??z.wall(z.farEdge,z.e),z.b,11,{r:9,pierce:true})),
      zone(z=>z.orbit('lastshard',39,.335,12,19,z.aim,{r:12}),true)
    ],
    c:[
      hit(once,z=>z.guard(12,169)),
      every(21,144,z=>{z.guard(5,97);for(const side of [-1,1])z.orbit('wing',27,.037,3,86,z.aim+side*PI/2);}),
      hurt(72,z=>{z.shove(z.e,z.aim,146);z.shove(z.b,z.aim,-43);}),
      every(1,95,z=>z.guard(9,79),z=>z.m.touch===z.t&&z.t-z.m.hurt<92),
      every(57,132,z=>{z.guard(5,49);z.launch(z.b,z.target,324);z.burst('ram',z.b,27,6,4,{follow:true,life:17});}),
      zone(z=>{for(const i of [0,1])z.burst('outpost',z.wall(i,z.b),31,7,5,{part:'reflector',life:125,knockback:100});})
    ]
  },
  beam:{
    a:[
      skill('beamcharge',once,z=>{z.b.next+=9;z.line('focus',z.b,offset(z.b,z.b.aim??z.aim,298),5,10,18);}),
      every(38,116,z=>z.line('lens',z.b,z.target,4,7,11,{life:14})),
      hit(105,z=>z.line('through',z.b,offset(z.b,z.aim,298),6,8,3,{pierce:true}),
        z=>z.event.attack==='beam'&&Math.abs(Math.sin(z.aim-(z.b.aim??z.aim))*z.range)<16),
      hurt(105,z=>{z.hasten(19);z.guard(4,36);}),
      skill('beam',87,z=>z.line('pushray',z.b,offset(z.b,z.b.aim??z.aim,310),10,8,1,{knockback:173})),
      zone(z=>{z.line('axis',z.b,z.center,12,7,6);z.line('repeat',z.center,z.target,16,8,17);})
    ],
    b:[
      every(14,112,z=>z.line('wide',z.b,offset(z.b,z.aim,71),20,6,7)),
      every(33,125,z=>{for(const i of [-1,1])z.shot('sidelens',offset(z.b,z.aim+i*PI/2,19),z.target,5,{r:6});}),
      skill('beam',103,z=>z.fan('fan',offset(z.b,z.aim,Math.min(z.range*.5,66)),z.target,3,.47,4,{speed:302})),
      hit(90,z=>z.fan('outward',z.e,z.b,2,PI,5,{bounces:2,r:8}),z=>z.range>87),
      every(89,148,z=>{for(const i of [-1,1])z.line('converge',offset(z.b,z.aim+i*PI/2,39),offset(z.e,z.aim,18),8,6,12);}),
      zone(z=>z.fan('refraction',z.wall(z.farEdge,z.e),z.e,3,.6,6,{bounces:2,life:86}))
    ],
    c:[
      every(10,once,z=>z.shot('quick',z.b,z.e,7,{speed:389,delay:3})),
      every(41,117,z=>{z.hasten(13);z.shot('battery',z.b,z.target,5,{speed:291,delay:8});}),
      every(1,106,z=>z.shot('retarget',z.b,z.e,8,{homing:.07,speed:326}),z=>z.t-z.m.beam===13),
      every(1,110,z=>z.shot('reserve',z.b,z.target,10,{homing:.052,speed:344,delay:10}),z=>z.t-z.m.beam===18&&z.m.hit<z.m.beam-2),
      hit(113,z=>z.shot('finale',z.b,z.target,11,{r:13,speed:278,knockback:90}),z=>z.t-z.m.previousContact<165),
      every(1,111,z=>z.shot('spare',z.center,z.e,9,{r:8,bounces:1,homing:.06}))
    ]
  },
  prism:{
    a:[
      every(25,once,z=>z.fan('spectrum',z.b,z.e,3,.44,5,{r:5})),
      every(24,112,z=>z.orbit('satellite',29,.09,6,97,z.aim)),
      every(82,108,z=>z.fan('split',z.wall(z.farEdge,z.e),z.e,2,.58,5,{bounces:1})),
      every(59,121,z=>z.fan('bend',z.b,z.e,2,1.82,5,{homing:.09}),z=>z.t-z.m.hit>38),
      hit(111,z=>z.burst('flash',z.e,37,11,6,{slow:15}),z=>z.m.hits%3===0),
      zone(z=>z.fan('rainbow',z.center,z.e,4,.54,5,{bounces:1,life:84}))
    ],
    b:[
      every(44,101,z=>z.line('core',z.b,z.target,4,7,11)),
      every(50,119,z=>z.shot('concave',z.wall(z.farEdge,z.e),z.e,7,{r:8,homing:.047})),
      every(43,130,z=>{for(const i of [-1,1])z.shot('gather',offset(z.b,z.aim+i*PI/2,45),z.target,6,{delay:5});}),
      every(66,123,z=>z.burst('intersect',middle(z.target,z.e),32,9,11,{knockback:71})),
      every(98,136,z=>z.shot('white',middle(z.b,z.e),z.target,10,{r:10,speed:351,pierce:true})),
      zone(z=>{for(const i of [0,1])z.line('rewind',z.wall(i,z.e),z.center,11,7,4);
        z.burst('focus',z.center,48,8,14);},true)
    ],
    c:[
      wall(93,z=>z.burst('facet',z.wall(),19,6,2,{part:'shard',life:82})),
      every(18,94,z=>z.orbit('glass',41,-.117,5,77,z.b.angle,{r:7})),
      every(54,111,z=>z.line('refract',z.m.wall??z.wall(),z.target,9,7,6)),
      every(84,128,z=>z.shot('rebound',z.m.wall??z.wall(),z.e,8,{homing:.04,bounces:2}),z=>z.t-z.m.hit>51),
      every(86,119,z=>z.burst('halo',middle(z.m.wall??z.wall(),z.e),48,8,11,{pull:8,life:27})),
      zone(z=>{for(const i of [0,1])z.line('glasswall',z.wall(i,{y:8}),z.wall(i,{y:z.h-8}),16,8,4,{life:125,knockback:105});})
    ]
  },
  gravity:{
    a:[
      near(88,67,z=>z.shove(z.e,z.aim+PI,117)),
      every(12,126,z=>z.orbit('inward',38,.092,5,97,z.aim,{pull:9})),
      near(63,91,z=>z.burst('corequake',z.b,35,7,5,{knockback:62})),
      every(69,117,z=>z.burst('well',z.past,42,6,6,{life:64,pull:11}),z=>z.t-z.m.hit>51),
      every(55,133,z=>{z.burst('binary',z.target,33,4,4,{pull:12,life:19});
        z.burst('collapse',middle(z.target,z.e),41,7,17,{knockback:83});}),
      zone(z=>z.burst('singularity',z.center,67,12,6,{pull:15,life:74}))
    ],
    b:[
      hurt(73,z=>z.burst('dispel',z.b,58,4,1,{knockback:127})),
      every(18,114,z=>z.orbit('outward',43,-.083,6,96,z.aim,{knockback:104})),
      wall(86,z=>z.shot('antigravity',z.wall(),z.e,7,{r:13,knockback:129})),
      near(75,95,z=>z.shove(z.e,z.aim,253-z.range*2)),
      every(1,96,z=>z.shot('reverse',z.b,z.target,10,{knockback:-100,r:14,delay:9}),z=>z.m.touch===z.t),
      zone(z=>z.burst('outburst',z.center,82,14,13,{knockback:216}))
    ],
    c:[
      every(1,121,z=>z.orbit('star',33,.079,6,105)),
      every(9,138,z=>z.orbit('planet',47,-.067,8,125,z.b.angle+PI,{r:8})),
      near(67,86,z=>z.shot('eject',offset(z.b,z.aim,26),z.e,7,{r:8,speed:331,bounces:1})),
      every(54,117,z=>z.orbit('ellipse',clamp(z.range*.52,44,84),.121,8,87,z.aim-1.35),z=>z.range>85),
      every(53,123,z=>z.line('meteor',offset(z.e,z.aim,55),z.b,11,9,9,{knockback:95})),
      every(1,118,z=>{for(const i of [-1,1])z.shot('eclipse',offset(z.e,z.aim+i*PI/2,46),z.e,7,{homing:.16,speed:158});},
        z=>inZone(z,z.e))
    ]
  },
  hourglass:{
    a:[
      hurt(106,z=>{z.burst('trace',z.m.wound,35,6,17,{life:40,part:'gear'});
        z.shot('reprise',z.m.wound,z.e,6,{delay:13,homing:.12});}),
      hurt(100,z=>{z.guard(5,80);z.orbit('memory',34,.087,6,94);}),
      hurt(74,z=>z.shot('sand',z.b,z.e,9,{delay:18,homing:.116,speed:273})),
      hurt(103,z=>z.line('lastrecord',z.m.wound,z.target,9,8,14),z=>z.t-z.m.prevHurt<125),
      hurt(115,z=>z.line('chronicle',z.m.prevWound,z.e,13,10,11,{life:16}),z=>!!z.m.prevWound),
      on('hurt',once,z=>{for(const delay of [10,23])z.shot('duplicate',z.m.wound,z.e,7,{delay,homing:.1});})
    ],
    b:[
      every(24,79,z=>z.line('trace',z.past,z.b,11,7,8,{life:53,slow:16})),
      every(7,124,z=>z.orbit('hand',38,.064,7,119,-PI/2,{interval:47})),
      every(46,95,z=>z.shot('playback',z.past,z.b,8,{speed:332,pierce:true,bounces:1,homing:.045})),
      every(76,111,z=>z.shot('amend',z.past,z.target,8,{homing:.11,delay:9}),z=>z.t-z.m.hit>63),
      every(99,145,z=>{z.shot('future',offset(z.b,z.aim,54),z.e,6,{delay:8});z.shot('past',z.past,z.e,6,{delay:8});}),
      zone(z=>z.line('reverse',z.b,z.m.path[0]??z.past,16,12,5,{life:44,slow:29}))
    ],
    c:[
      wall(95,z=>{z.m.returnTo??=pos(z.b);z.burst('bookmark',z.m.returnTo,29,7,5,{part:'gear',life:86});
        z.line('recall',z.b,z.m.returnTo,11,5,13,{life:16});}),
      wall(99,z=>z.burst('sandring',z.m.returnTo??z.wall(),45,9,9,{life:91,slow:27,pull:6})),
      hurt(123,z=>{z.jump(z.b,z.m.returnTo??z.past);z.guard(6,58);},z=>z.event.damage>=9),
      hurt(128,z=>{z.jump(z.b,z.m.returnTo??z.past);z.burst('sandburst',z.m.wound,41,8,7);}),
      hurt(139,z=>{const p=z.m.returnTo??z.m.wall??z.past;z.line('path',z.m.wound,p,12,10,1,{pierce:true});z.jump(z.b,p);}),
      zone(z=>{const p=z.m.returnTo??z.m.wall??z.past;z.line('return',z.b,p,19,13,6);z.jump(z.b,p);},true)
    ]
  }
};

import {mergeArmor} from './unstoppable-v393.js';
import {paint,paintView} from './paint314.js';
const rad=Math.PI/180;
const maxHP=c=>c.b.maxHp;
const state=c=>c.s.state.v314;
const warm=(until,t)=>until!=null&&t<=until;

// Physical contact and the optional technique share a root and an HP receipt.
// A recontact during the normal body cooldown cannot manufacture another H0.
function strike(c,e,kind,units,push=0){
  const amount=units*c.skillUnit,r=c.root(amount,e);
  const {x,y,nx,ny}=e;
  if(e.body){
    const direct=amount*r.scale;
    Object.assign(e.body,{kind,nx,ny,x,y,push:push*c.J,signatureDirect:direct,
      signatureLimit:r.bodyAllocated+direct,power:e.body.power+direct/c.b.atk});
  }else c.hit(r,kind,amount,{x,y,nx,ny,push:push*c.J});
}
export function arc314(c,zone){
  const s=state(c),p=c.p;
  return {
    outer:Math.min(90,60+5*(p(3)==='b')+15*(s.fails>=(p(9)==='c'?1:2))+
      10*!!s.step+15*(zone==='b')+8*!!(zone&&s.dance)+30*warm(s.garde,c.tick)),
    center:Math.min(30,18+4*(p(3)==='a')+7*!!(zone&&p(18)==='a'))
  };
}
// A thrust changes the exposed side of one opponent. Only body state
// (movement, parry and the one-contact-per-tick gate) follows the owner.
const rivalFields=['axis','fails','chain','mark','pair','garde','step','dance','rhythm','riposte'];
function loadRival(f,id){
  if(f.rival===id)return;
  if(f.rival!=null){
    const saved={};
    for(const k of rivalFields)saved[k]=f[k];
    (f.rivals??=new Map()).set(f.rival,saved);
  }
  const history=f.rivals?.get(id)??{axis:-1,fails:0,chain:0};
  f.rivals?.delete(id);
  for(const k of rivalFields)f[k]=history[k];
  f.rival=id;
}
export function forgetRival314(f,id){
  if(f.rival===id){
    f.rival=undefined;
    for(const k of rivalFields)f[k]=undefined;
    f.axis=-1;f.fails=f.chain=0;
  }
  f.rivals?.delete(id);
}
function fencing(c,phase,e){
  const {s,p,b,tick}=c;
  if(phase==='init')return s.state.v314={axis:-1,fails:0,chain:0};
  const f=state(c);
  if(phase==='before'){
    if(c.a.duo)loadRival(f,c.t.id);
    s.state.drive=tick<=f.fast?1.10:1;
    if(!s.zone){
      f.dance=f.riposte=false;
      if(f.rivals)for(const v of f.rivals.values())v.dance=v.riposte=false;
    }
    return;
  }
  if(phase!=='contact'||f.last===tick||!(e.measuredClosing>0))return;
  f.last=tick;
  if(c.a.duo)loadRival(f,c.t.id);
  f.slipApply=warm(f.slip,tick)?tick:undefined;f.slip=undefined;
  const z=c.zone(e),{outer,center}=arc314(c,z);
  const dot=-e.ny*f.axis;
  const success=dot+1e-10>=Math.cos(outer*rad),precise=dot+1e-10>=Math.cos(center*rad);
  const mark=warm(f.mark,tick),cadence=warm(f.rhythm,tick),second=warm(f.pair,tick),retry=warm(f.garde,tick);
  f.mark=f.garde=undefined;f.step=false;
  if(z)f.dance=false;
  const note={x:e.x,y:e.y,nx:e.nx,ny:e.ny,rootAttackId:e.rootAttackId,misses:f.fails,outer,precise};
  if(!success){
    f.fails++;f.chain=0;
    if(p(6)==='c')f.parry=tick;
    if(p(12)==='c')f.slip=tick+54;
    if(z&&p(18)==='c')f.riposte=true;
    if(c.ult==='c'){c.use();f.garde=tick+180}
    c.note('fencing-miss',note);return;
  }
  let u=(precise?.72:.48)+.1*(precise&&s.focus==='a')+.13*(f.fails>0&&s.focus==='c')+.05*(p(6)==='a')+.07*(p(3)==='c'&&f.fails>0)
    +.24*(p(15)==='c'&&f.fails>=2);
  if(precise){
    if(p(9)==='a'&&f.chain)u+=.17;
    if(p(12)==='a')u+=.12;
    if(z==='a')u+=.24;
    if(p(15)==='a'&&!mark)f.mark=tick+150;
  }
  if(mark)u+=.22;
  if(p(15)==='b'){if(cadence)u+=.13;f.rhythm=cadence?undefined:tick+100}
  if(z&&f.riposte){u+=.16;f.riposte=false}
  if(z&&p(18)==='b')f.dance=true;
  if(p(9)==='b')f.step=true;
  if(p(6)==='b'||s.focus==='b')f.fast=tick+42*(p(6)==='b')+18*(s.focus==='b');
  if(p(12)==='b')c.kick(b,-e.nx,-e.ny,c.J*.10);
  if(second){u+=.55;f.pair=undefined}
  if(retry)u+=.85;
  if(c.ult==='a'){c.use();u+=precise?.90:.60}
  if(c.ult==='b'){c.use();u+=.32;f.pair=tick+150}
  f.axis*=-1;f.chain++;f.fails=0;
  strike(c,e,'fencing-thrust',Math.min(2.1,u));
  c.note('fencing-touch',{...note,second,retry});
}

// One independent approach record per enemy. Cooldown and wing count
// belong to the attacker and are settled once, even on two crossing paths.
function visitor(c,g){
  if(!c.a.duo)return g;
  const records=g.records??=new Map();
  if(!records.has(c.t.id))records.set(c.t.id,{});
  return records.get(c.t.id);
}
function assistTangent(c,g){
  const {b,t,a}=c;
  if(!g.wings||g.assisted||b.grip||t.grip||a.sig.grip39||!t.alive)return;
  const x=t.x-b.x,y=t.y-b.y,d=Math.hypot(x,y),R=b.r+t.r;
  if(d<=R*1.2||x*b.vx+y*b.vy<=0)return;
  const delta=Math.atan2(y,x)-Math.atan2(b.vy,b.vx);
  const diff=Math.atan2(Math.sin(delta),Math.cos(delta));
  const desired=diff-(diff<0?-1:1)*Math.asin(1.2*R/d);
  const angle=Math.max(-12*rad,Math.min(12*rad,desired));
  const co=Math.cos(angle),si=Math.sin(angle);
  [b.vx,b.vy]=[co*b.vx-si*b.vy,si*b.vx+co*b.vy];
  g.assisted=c.tick;
}

function eclosion(c,phase,e){
  const {a,b,t,s,p,tick}=c;
  if(phase==='init')return s.state.v314={phase:'larva',wings:0,ready:0,outside:false};
  const g=state(c);
  if(phase==='before'){
    const adult=g.phase==='adult';
    s.state.formBody=adult?1.25:.92;
    b.cl.bodyPower=b.baseCombat.bodyPower*s.state.formBody;
    s.state.drive=(adult?1.25:1)+.03*(p(3)==='c')+.09*(tick<=g.fast);
    if(!c.zone()){g.shield=0;g.discount=0}
    if(g.wings&&tick>=g.flightEnd){g.wings=0;g.phase='adult'}
    assistTangent(c,g);
  }
  if(phase==='contact'){
    const track=visitor(c,g);
    if(track.visit)c.note('graze-cancel');
    track.touch=tick;track.outside=false;track.visit=null;
    if(g.phase==='shell')return;
    let u=warm(g.fang,tick)?.16:0;g.fang=undefined;
    if(c.ult==='c'){
      c.use();u+=.32;g.glide=tick+120;
      c.kick(b,-e.nx,-e.ny,.18*c.J);
    }
    if(u)strike(c,e,'eclosion-contact',u);
  }
  if(phase==='step'){
    if(!a.duo)graze(c,g);
    else{
      const prev=s.eventTarget;
      for(const foe of b.foes)if(foe.alive&&foe.hp>0){
        s.eventTarget=foe;
        graze(c,g);
      }
      s.eventTarget=prev;
    }
  }
  if(phase!=='post'||b.hp<=0||t.hp<=0&&(!a.duo||!b.foes.some(o=>o.alive&&o.hp>0)))return;
  if(!g.once&&b.hp<=b.maxHp*(p(9)==='a'?.39:.35)){
    g.once=true;g.phase='shell';g.outside=false;g.visit=null;
    g.shell=g.shellMax=b.maxHp*(.105+.03*(c.s.focus==='a')+.012*(p(3)==='a')+.014*(p(12)==='a'));
    g.absorbed=0;g.enter=tick;g.end=tick+48-6*(p(15)==='a');
    c.note('eclosion-cocoon',{until:g.end});return;
  }
  if(g.phase==='shell'&&tick>=g.end){
    g.shell=0;g.wings=2;g.phase='adult';g.opened=tick;g.flightEnd=tick+360+60*(c.s.focus==='c')+90*(p(12)==='c');
    mergeArmor(a,b,'eclosion-open',b.id+':open',30);
    g.ready=tick+1;g.discount=0;c.note('eclosion-open');
  }
}
function width(c,g,z){
  return Math.min(g.wings?.92:.58,(g.wings?.66:.30)+.06*(c.p(6)==='b')+.14*(z==='b')+
    .10*!!(z&&c.p(18)==='c')+.12*warm(g.glide,c.tick));
}
function readyAt(g,tick){
  const base=g.ready-(g.discount||0);
  return warm(g.duet,tick)&&!g.wings?Math.min(base,g.last+36):base;
}
// Minimise relative distance over each physical segment, including a one-tick pass.
// A visit remains invalid through the clearance band after any real contact.
function graze(c,g){
  const {a,b,t,p,tick}=c;
  const track=visitor(c,g);
  if(track.touch===tick||g.phase==='shell'||a.sig.grip39||b.grip||t.grip||
    [b,t].some(o=>o.teleportedAt===tick||o.correctedAt===tick||o.forcedUntil>=tick)){
    if(track.visit)c.note('graze-cancel');
    track.visit=null;track.outside=false;return;
  }
  const R=b.r+t.r,ux=b.px-t.px,uy=b.py-t.py,x=b.x-t.x,y=b.y-t.y;
  const dx=x-ux,dy=y-uy,d2=dx*dx+dy*dy,dist=Math.hypot(x,y);
  if(d2<1e-10)return;
  const approach=-(ux*dx+uy*dy),k=Math.min(1,Math.max(0,approach/d2));
  const cx=b.px+k*(b.x-b.px),cy=b.py+k*(b.y-b.py);
  const nx=ux+k*dx,ny=uy+k*dy,d=Math.hypot(nx,ny);
  const point={x:cx-nx*.5,y:cy-ny*.5},zone=c.zone()&&c.zone(point);
  const edge=R*(1+width(c,g,zone));
  // Subtracting two arena coordinates loses ulps at both inclusive boundaries.
  const eps=1e-10;
  if(d<=1.02*R+eps){
    if(track.visit)c.note('graze-cancel');
    track.visit=null;track.outside=false;
  }else if(track.outside&&approach>0&&d<=edge+eps){
    track.outside=false;
    if(tick>=readyAt(g,tick)){track.visit={d,...point,zone};c.note('graze-enter',point)}
  }
  if(track.visit&&track.visit.d>d)track.visit={d,...point,zone};
  if(track.visit&&dist>edge+eps&&x*dx+y*dy>0){
    const v=track.visit;track.visit=null;
    const z=v.zone&&c.zone()&&c.zone(v);
    if(g.last!==tick&&tick>=readyAt(g,tick)&&v.d<=R*(1+width(c,g,z))+eps)cut(c,g,v,z);
    else c.note('graze-cancel');
  }
  if(dist>=edge+.15*R)track.outside=true;
}
function cut(c,g,v,z){
  const {tick,p,s,b,t}=c,large=g.wings>0,last=g.wings===1;
  let u=large?1.50+(c.s.focus==='b'?(last?.30:.08):0)+.1*(p(9)==='b')+.2*(last&&p(15)==='b'):
    (g.phase==='adult'?.65:g.torn?.55+.2*(p(15)==='b'):.35)+.05*(p(3)==='b');
  let j=large?.35:0;
  if(!large){
    g.torn=false;
    if(p(12)==='b')g.fang=tick+60;
    if(z==='a')g.shield=tick+36;
  }
  if(p(9)==='c')g.fast=tick+18;
  if(z&&p(18)==='b')u+=.12;
  if(warm(g.glide,tick)){u+=.65;g.glide=undefined}
  if(warm(g.duet,tick)){u+=.65;g.duet=undefined}
  if(c.ult==='a'){c.use();u+=.88;j+=.2}
  if(c.ult==='b'){c.use();u+=.4;g.duet=tick+120}
  if(large)u*=last?1.25:1.15;
  const ready=large?18-6*(p(15)==='c'):90-12*(p(6)==='c')-10*(p(15)==='c');
  g.last=tick;g.ready=tick+ready;g.discount=z==='b'?Math.min(10,ready-(large?12:48)):0;
  const root=c.root(u*c.skillUnit),len=Math.hypot(t.x-b.x,t.y-b.y)||1;
  g.graze={at:tick,x:v.x,y:v.y,wing:g.wings};
  c.hit(root,'eclosion-cut',u*c.skillUnit,{...(large?{reward317:'eclosion'}:{}),x:v.x,y:v.y,nx:(t.x-b.x)/len,ny:(t.y-b.y)/len,push:j*c.J});
  c.note('eclosion-graze',{x:v.x,y:v.y,large,wing:g.wings,rootAttackId:root.id});
  if(large)g.wings--;
}
function silk(c,g,v,h){
  const {b,p,tick}=c,z=c.zone();
  if(h.source!==c.t)return v;
  if(g.phase==='shell'&&tick>g.enter&&tick<=g.end){
    const rate=Math.min(.8,.65+.05*(p(6)==='a')+.08*(z==='a'));
    const cost=z&&p(18)==='a'?.85:1;
    const use=Math.min(v*rate,g.shell/cost,.16*b.maxHp-g.absorbed);
    g.absorbed+=use;g.shell-=use*cost;
    if(g.shell<=1e-8||g.absorbed+1e-8>=.16*b.maxHp){
      g.phase='larva';g.shell=0;g.torn=true;c.note('eclosion-rupture');
    }
    return v-use;
  }
  if(g.shield>=tick&&z==='a'&&h.share314!=null){
    g.shield=0;return v-Math.min(.12*v,.025*b.maxHp);
  }
  return v;
}

const opposite=k=>k==='fist'?'star':'fist';
function polarity(c,phase,e){
  const {p,s,tick,b}=c;
  if(phase==='init')return s.state.v314={guard:'fist',at:0,lock:0,miss:0,used:0,roots:new Set()};
  const f=state(c);
  if(phase==='before'){
    // The bonus can be spent on the first collision. The form persists independently.
    // The last tick of a link still belongs to the full counter. A single
    // guard that actually expires grants the form only, never a free wave.
    if(f.first&&tick>f.first.until&&b.alive){
      f.first=null;f.until=0;
      f.formStart=tick;f.formEnd=tick+90;
    }
    const attack=tick>=f.formStart&&tick<f.formEnd;
    if(f.form==='attack'&&!attack)f.primed=false;
    f.form=attack?'attack':'defense';
    s.state.drive=attack?1.30:.90;
    s.state.formBody=attack?1.45:.80;
    s.state.formPush=attack?1.40:1;
    s.state.formResistance=attack?1:.70;
    b.cl.mass=b.baseCombat.mass*(attack?.90:1.20);
    b.cl.bodyPower=b.baseCombat.bodyPower*s.state.formBody;
    if(tick>f.until)f.until=0;
    if(attack)return;
    if(tick>=f.lock&&tick-f.at>=Math.max(72,120-12*(c.s.focus==='b')-18*(p(6)==='b')-12*(p(12)==='b'))&&
      f.miss>=(p(15)==='b'&&!f.auto?1:2)){
      f.guard=opposite(f.guard);f.first=null;f.primed=false;f.miss=0;f.auto=true;f.at=tick;
      f.lock=tick+Math.max(8,12-4*(p(12)==='b'));f.buffer=false;
      c.note('polarity-auto',{guard:f.guard});
    }
  }
  if(phase!=='contact'||f.contact===tick)return;
  f.contact=tick;
  const pair=!!e.body&&f.until>=tick&&tick>f.earned,z=c.zone(e);
  let units=0,j=0;
  if(pair){
    units=.32+.15*(c.s.focus==='c')+.08*(p(3)==='c')+.15*(p(15)==='c')+.16*!!(z&&p(18)==='c');
    j=.12+.12*(p(12)==='c');f.until=0;
    c.note('polarity-wave',{x:e.x,y:e.y,nx:e.nx,ny:e.ny,rootAttackId:e.rootAttackId});
  }
  if(f.cycle>=tick&&f.linked&&tick>f.linked){units+=.58;f.cycle=0}
  if(c.ult==='b'){c.use();units+=.38;f.cycle=tick+120;f.linked=0}
  if(c.ult==='c'){c.use();units+=.56+(pair?.30:0);j+=.18}
  if(e.body&&f.form==='attack'&&f.primed){
    units+=.15;f.primed=false;
  }
  if(units)strike(c,e,'polarity-cross',units,j);
}
function pool(c){
  return (.33+.035*(c.p(12)==='a'))*maxHP(c);
}
function block(c,f,h,v){
  const {tick,p}=c,H=maxHP(c),id=h.attackId;
  if(f.form==='attack')return h.share314==null?v:v*1.15;
  if(h.share314==null||!id||f.roots.has(id))return v;
  f.roots.add(id);
  const normal=Math.max(0,pool(c)-f.used);
  if(tick<f.lock){
    if(!f.buffer)return v;
    const n=Math.min(v*.08,.012*H,normal);
    if(n>0){f.buffer=false;f.used+=n;h.block314='buffer'}
    return v-n;
  }
  const ult=c.ult==='a';
  let key=f.guard,share=key==='fist'?h.share314:1-h.share314;
  if(share<=0&&ult){key=opposite(key);share=1}
  if(share<=0){f.miss++;return v}
  const z=c.zone(),fist=key==='fist',favored=z===(fist?'a':'b');
  const rate=.55+.05*(p(fist?6:9)==='a')+.04*(p(15)==='a')+.12*favored+.15*ult;
  const cap=.07+.008*(p(3)==='a')+.012*!!(z&&p(18)==='a')+.020*ult;
  const n=Math.min(v*share*Math.min(.65,rate),Math.min(.1,cap)*H,.4*H-f.used,normal+.035*H*ult);
  if(!(n>0))return v;
  if(ult)c.use();
  h.block314=key;f.used+=n;
  if(c.s.focus==='a'&&share===1)f.primed=true;
  if(fist&&favored&&h.push)h.push*=.8;
  f.guard=opposite(key);f.miss=0;f.at=tick;
  f.lock=tick+Math.max(8,18-3*(p(3)==='b')-4*!!(z&&p(18)==='b')-6*(!fist&&favored));
  f.buffer=p(9)==='b';
  if(f.cycle>=tick&&!ult)f.linked=tick;
  const paired=f.first&&key!==f.first.key&&tick<=f.first.until;
  if(paired){
    f.until=tick+90+42*(p(9)==='c');f.earned=tick;f.formStart=tick+1;f.formEnd=tick+181;f.first=null;
  }else f.first={key,until:tick+150+36*(p(6)==='c')};
  c.note('polarity-switch',{guard:key,paired:!!paired,absorbed:n,rootAttackId:id});
  return v-n;
}
export const adapters314={sig_fencing:fencing,sig_eclosion:eclosion,sig_polarity:polarity,sig_paint:paint};
export function guard314(c,h,v){
  if(!(v>0))return v;
  const f=state(c);
  if(f.guard)return block(c,f,h,v);
  if(f.phase)return silk(c,f,v,h);
  if(f.axis&&h.share314>0&&f.last===c.tick){
    if(f.slipApply===c.tick&&h.push)h.push*=.85;
    if(f.parry===c.tick)return v*(1-.06*h.share314);
  }
  return v;
}
export function view314(c){
  const f=state(c),tick=c.tick;
  if(f.axis)return {axis:f.axis,...arc314(c),zone:c.s.zone?arc314(c,c.s.domain.direction):undefined,
    misses:f.fails,mark:Math.max(f.mark||0,f.pair||0,f.garde||0)};
  if(f.phase)return {phase:f.phase,opened:f.opened,graze:f.graze,wings:f.wings,ready:readyAt(f,tick),end:f.end,flightEnd:f.flightEnd,
    shell:f.shellMax?Math.round(100*f.shell/f.shellMax):0};
  if(f.guard)return {guard:f.guard,form:f.form??'defense',
    formDuration:f.formEnd-f.formStart||0,formTicks:f.form==='attack'?f.formEnd-tick:0,lock:f.lock,pair:!!f.first,interlock:f.until>=tick&&tick>0,until:f.until,
    remaining:Math.max(0,Math.round(pool(c)-f.used))};
  return paintView(c);
}

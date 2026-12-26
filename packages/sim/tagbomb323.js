import {ally,attack,init,nearest,spend,stopped,turn,risk323} from './shared323.js';
import {applyDomainAwareSlow} from './domain-control.js';

// More contacts in doubles: keep the final-second gamble before an
// automatic chain of passes can wash it out. A transfer never restarts it.
export const TAG_FUSE323={solo:[300,240],duo:[192,156]};
function issue(c,f){
  const {b,tick}=c,natural=f.charge>=2;
  const ult=c.ult==='c'?spend(c):undefined;
  const skull=!!ult||natural;
  if(skull){f.stats.skulls++;f.charge=0;}
  f.bomb={id:c.a.id+':tag:'+b.id+':'+(++f.stats.issued),holderId:b.id,start:tick,
    end:tick+TAG_FUSE323[c.a.duo?'duo':'solo'][+skull],lastPass:0,passes:0,skull,ult,stack:0,natural};
  f.pulse=tick;
  c.note('tag-issue',{bombId:f.bomb.id,skull});
}

function steer(c,f,q){
  const {b,p,s,tick}=c,holder=c.a.index.get(q.holderId),own=holder===b;
  b.cl.mass=f.mass*(own&&p(15)==='a'?1.2:1);
  if(!holder||!own&&ally(b,holder)||stopped(c))return;
  const t=own?nearest(c):holder;
  if(!t)return;
  const delta=q.end-tick;
  const target=own?Math.atan2(t.y-b.y,t.x-b.x):Math.atan2(b.y-t.y,b.x-t.x);
  const focus=s.focus==='a'&&own&&delta<=72&&!q.sprint;
  const burst=c.ult==='a'&&own&&delta<=60&&!q.ult;
  if(focus||burst){
    if(focus){q.sprint=tick;f.stats.focus++;}
    if(burst){q.ult=spend(c);q.dash=tick;}
    const overlap=q.dash&&q.sprint&&Math.abs(q.dash-q.sprint)<=18;
    const speed=Math.hypot(b.vx,b.vy);
    const rush=overlap?Math.max(speed,(focus&&burst?speed+95:f.speed)*1.2):speed+95;
    f.speed=rush;f.rushUntil=tick+15;
    b.vx=rush*Math.cos(target);b.vy=rush*Math.sin(target);
    f.pulse=tick+36;
    c.note('tag-rush',{angle:target});
  }else if(tick>=f.pulse){
    const z=c.zone();
    const angle=turn(Math.atan2(b.vy,b.vx),target,((own&&p(12)==='a'?37:25)+(own&&delta<=60?23:0))*Math.PI/180);
    const speed=Math.hypot(b.vx,b.vy)+30*(1+.12*(p(3)===(own?'a':'b'))+.25*(own&&delta<=60&&p(9)==='a')+
      .30*(!!z&&p(18)===(own?'a':'b')));
    b.vx=speed*Math.cos(angle);b.vy=speed*Math.sin(angle);
    f.pulse=tick+36-9*(own?p(6)==='a':p(9)==='b');
  }
}

// Pairs arrive in swept time, seat order. A per-bomb tick lock means a
// simultaneous exchange reads exactly the pre-contact holder of each bomb.
export function transfer323(a,b,t,x,y){
  for(const owner of a.tags323){
    const c=owner.sig.adapter,f=c.s.state.v323,q=f.bomb;
    if(!q||q.end<=a.tick||q.lastPass===a.tick)continue;
    const from=q.holderId===b.id?b:q.holderId===t.id?t:null;
    if(!from)continue;
    const to=from===b?t:b;
    q.lastPass=a.tick;q.fromId=from.id;q.holderId=to.id;q.passX=x;q.passY=y;
    q.passes++;f.stats.passes++;
    if(c.zone({x,y})==='b'&&q.stack<3){q.stack++;f.stats.zone++;}
    if(from===owner){
      const {p,s,tick}=c;
      owner.cl.mass=f.mass;
      f.rushUntil=0;
      if(c.zone()==='a'&&!ally(owner,to)&&(f.frost.get(to.id)??0)<=tick){
        applyDomainAwareSlow(a,to,{ticks:18,factor:.75,source:owner});
        f.frost.set(to.id,tick+60);f.stats.zone++;
      }
      if(q.ult==='a'&&tick<q.dash+15&&!ally(owner,to))q.boost=true;
      if(c.ult==='b'&&!q.ult){
        q.ult=spend(c);f.evade=tick+24;
      }
      if(p(15)==='b')f.haste=tick+30;
      if(p(6)==='b'){owner.vx*=1.15;owner.vy*=1.15;}
      if(s.focus==='b'){
        const angle=Math.atan2(owner.y-to.y,owner.x-to.x);
        c.m.addKick(owner,Math.cos(angle),Math.sin(angle),65);f.stats.focus++;
      }
    }
    c.note('tag-pass',{bombId:q.id,x,y,fromId:from.id,holderId:to.id});
  }
}

function clear(c,f){
  f.bomb=null;f.next=c.tick+120;c.b.cl.mass=f.mass;
}
function explode(c,f,q){
  const {p,b,s,tick}=c,t=c.a.index.get(q.holderId);
  const clutch=q.passes>0&&q.end-q.lastPass<=60,friendly=ally(b,t);
  const extra=s.focus==='c',inside=!!c.zone(t)&&p(18)==='c';
  const passed=1+(.15+.05*(p(12)==='c')+.05*extra)*Math.min(4+(p(15)==='c')+extra,q.passes)+.10*q.stack;
  const mult=q.skull?q.natural&&q.ult==='c'?1.7:1.5:1;
  const units=3.1*passed*(clutch?q.ult==='b'?1.65:1.4:1)*mult*(1+.10*(p(3)==='c')+.20*inside+.20*!!q.boost);
  if(extra&&q.passes)f.stats.focus++;
  if(inside)f.stats.zone++;
  if(clutch)f.stats.clutch++;
  f.stats[t===b?'self':friendly?'ally':'enemy']++;
  f.last={tick,x:t.x,y:t.y,holderId:t.id,clutch,skull:q.skull,friendly,id:q.id};
  c.note('tag-detonate',{...f.last,bombId:q.id});
  if(friendly){
    const raw=Math.min(7.5,units*risk323.scale)*c.D*.5*(t===b&&p(6)==='c'?.85:1);
    (c.a.losses323??=[]).push({b:t,raw,cause:t===b?'self-bomb':'ally-bomb',id:q.id});
  }else attack(c,c.root(7.5*c.D),t,'tag-blast',units,.85*(p(9)==='c'?1.3:1),{skull323:q.skull,bombId:q.id});
  clear(c,f);
  // A completed blast starts a new chase. Cancellation keeps the 2s lock.
  f.next=c.tick+(c.a.duo?15:Math.min(120,51+9*(19-b.level)));
}
export function tagbomb(c,phase,e){
  if(phase==='init'){
    init(c,'tagbomb',{issued:0,passes:0,clutch:0,skulls:0,self:0,ally:0,enemy:0,hits:0},
      {next:90,frost:new Map()});
    (c.a.tags323??=[]).push(c.b);
    return;
  }
  const f=c.s.state.v323;
  if(phase==='before'){
    if(!f.bomb&&c.tick>=f.next)issue(c,f);
    c.s.state.drive=1+.20*(f.haste>c.tick)+.45*(f.evade>c.tick);
    if(f.bomb)steer(c,f,f.bomb);
  }else if(phase==='step'&&f.bomb?.end===c.tick)explode(c,f,f.bomb);
  else if(phase==='hit'&&e.h.kind==='tag-blast'){
    if(!e.h.skull323)f.charge=Math.min(2,f.charge+1);
    f.stats.hits++;
  }
}

export function clearDeadBombs(a){
  for(const b of a.tags323){
    const c=b.sig.adapter,f=b.sig.state.v323;
    if(!f.bomb)continue;
    const t=a.index.get(f.bomb.holderId);
    if(!b.alive||b.hp<=0||!t?.alive||t.hp<=0)clear(c,f);
  }
}
export function tagView(c,f){
  return {charge:f.charge,bomb:f.bomb?{...f.bomb}:null,last:f.last};
}

// Visual projection only. The HP ledger and the replay always see both original
// hits. One swept contact, including a dry bounce, owns one physical response.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const movement=/^(?:dash|portal|rewind|teleport|blink|fold|swap|phoenix-flight|shadowdash|backstep)$/;
const indexOfBall=(frame,id)=>frame.balls.findIndex(b=>b.id===id);
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const wallId=e=>e.sourceId??e.ownerId;
const isWall=e=>e.type==='wall';
const paid=e=>e.type==='hit'&&e.damage>0;
const wallMatches=(e,w)=>paid(e)&&e.kind==='wallslam'&&e.targetId===wallId(w)&&e.tick===w.tick&&
  (!e.nx&&!e.ny||e.nx*w.nx+e.ny*w.ny>0);

export function contactKey(frame,c){
  const pair=[frame.balls[c.i]?.id,frame.balls[c.j]?.id];
  if(!pair[0]||!pair[1]||pair[0]===pair[1])return null;
  return JSON.stringify([frame.id,c.tick,...pair.sort()]);
}

// Walls resolve before body collisions. Give simultaneous waypoints separate
// fractions of the same tick, without adding any ticks to the display clock.
export function pointAt(p,q,t,prevTick,frame){
  if(!p||t>=1)return q;
  if(t<=0)return p;
  const index=indexOfBall(frame,p.id),tick=prevTick+(frame.tick-prevTick)*t;
  if(q.teleportedAt>prevTick)return tick<q.teleportedAt?p:q;
  const points=[];
  for(const w of frame.events||[]){
    if(isWall(w)&&wallId(w)===p.id&&w.tick>prevTick&&w.tick<=frame.tick)
      points.push({tick:w.tick,order:-1,x:w.x,y:w.y});
  }
  for(const c of frame.contacts||[]){
    if(c.tick<=prevTick||c.tick>frame.tick||c.i!==index&&c.j!==index)continue;
    const offset=(c.i===index?-1:1)*p.r;
    points.push({tick:c.tick,order:c.order,x:c.x+c.nx*offset,y:c.y+c.ny*offset});
  }
  if(!points.length)return mix(p,q,t);
  points.sort((a,b)=>a.tick-b.tick||a.order-b.order);
  const edge=(frame.inset||0)+p.r;
  let last=p,lastTick=prevTick;
  for(let i=0;i<points.length;i++){
    const point=points[i];
    point.x=clamp(point.x,edge,frame.width-edge);
    point.y=clamp(point.y,edge,frame.height-edge);
    let at=point.tick,end=i;
    while(points[end+1]?.tick===at)end++;
    if(end>i)at-=1-1/(end-i+1);
    if(tick<=at)return mix(last,point,(tick-lastTick)/(at-lastTick));
    last=point;lastTick=at;
  }
  return mix(last,q,clamp((tick-lastTick)/Math.max(.001,frame.tick-lastTick),0,1));
}

// During an interval with several paid events, animate only the changes the
// server has already reported for this tick. Never project a KO or heal.
export function displayHealth(frame,next,tick){
  if(frame===next||!(frame.abilityRevision>=7))return frame;
  const changes=(next.events||[]).filter(e=>e.tick>frame.tick&&(paid(e)||e.type==='heal'&&e.healing>0));
  if(!changes.some(e=>e.tick<=tick))return frame;
  const balls=frame.balls.map((b,i)=>{
    // A leech receipt retains its victim as target; HP returns to the caster.
    const events=changes.filter(e=>{
      if(e.type!=='heal')return e.targetId===b.id;
      return (e.kind==='vampire-heal'?e.sourceId:e.targetId??e.sourceId)===b.id;
    });
    if(!events.some(e=>e.tick<=tick))return b;
    if(!events.some(e=>e.tick>tick)&&next.balls[i]?.id===b.id)return {...b,hp:next.balls[i].hp};
    const hp=events.reduce((v,e)=>e.tick>tick?v:v+(paid(e)?-e.damage:e.healing),b.hp);
    return {...b,hp:clamp(hp,0,b.maxHp)};
  });
  return {...frame,balls};
}

function eventFor(frame,c,hits,key){
  const a=frame.balls[c.i],b=frame.balls[c.j];
  // Enrich the physical spark with the most forceful paid ability's ink,
  // keeping unrelated projectiles and counters in their own layer.
  const accent=hits.filter(paid).sort((a,b)=>b.impulse-a.impulse||b.damage-a.damage)[0];
  const reverse=accent?accent.sourceId===b.id:c.di>c.dj;
  const source=reverse?b:a,target=reverse?a:b;
  const affected=[];
  if(c.paid&1)affected.push(a.id);
  if(c.paid&2)affected.push(b.id);
  return {type:'contact',kind:accent?.kind||'body',matchId:frame.id,eventId:key,seq:accent?.seq??c.tick,
    tick:c.tick,x:c.x,y:c.y,nx:c.nx*(reverse?-1:1),ny:c.ny*(reverse?-1:1),
    sourceId:source.id,targetId:target.id,sourceClassId:source.classId,affected,
    impactStrength:c.strength,impulse:accent?.impulse||0,contact:c,
    joinedRoots:hits.map(e=>e.attackId)};
}

export class ImpactTrack{
  constructor(){this.keys=new Set();this.launch=new Map();this.trails=new Map();}
  reset(){this.keys.clear();this.launch.clear();this.trails.clear();}
  clear(id){this.launch.delete(id);this.trails.delete(id);}
  // Return local copies. The same replay and spectator snapshots can feed
  // several views, including another one with effects switched off.
  events(frame,fresh,from,to){
    const events=fresh.map(e=>({...e}));
    if(!(frame.abilityRevision>=7))return events;
    for(const c of frame.contacts||[]){
      if(c.tick<=from||c.tick>to||!(c.speed>0))continue;
      const key=contactKey(frame,c);
      if(!key||this.keys.has(key))continue;
      this.keys.add(key);
      if(this.keys.size>64)this.keys.delete(this.keys.values().next().value);
      const hits=events.filter(e=>e.type==='hit'&&e.bodyContact&&e.tick===c.tick&&
        (e.sourceId===frame.balls[c.i].id&&e.targetId===frame.balls[c.j].id||
         e.targetId===frame.balls[c.i].id&&e.sourceId===frame.balls[c.j].id));
      for(const e of hits)e.joined=true;
      events.push(eventFor(frame,c,hits,key));
    }
    // Overlap resolution can settle damage without a physical impulse. A
    // paid body receipt alone never proves another rebound or collision sound.
    for(const e of events){
      if(e.type==='hit'&&(e.kind==='body'||e.kind==='ragebody'))e.joined=true;
    }
    for(const w of events.filter(isWall)){
      const slam=events.find(e=>wallMatches(e,w));
      if(slam){
        w.joined=true;
        slam.wall=w;
      }
    }
    for(const ko of events.filter(e=>e.type==='ko')){
      const hit=events.filter(e=>paid(e)&&e.targetId===ko.targetId&&e.tick===ko.tick&&
        (!ko.lethalAttackId||ko.lethalAttackId===e.attackId)&&(!ko.lethalKind||ko.lethalKind===e.kind))
        .sort((a,b)=>b.damage-a.damage)[0];
      const owner=hit?.joined?events.find(e=>e.contact&&e.joinedRoots.includes(hit.attackId)):hit;
      if(owner){
        owner.finishing=true;
        if(owner.contact)owner.affected=[ko.targetId];
        ko.joined=true;
      }
    }
    const order=e=>isWall(e)||e.wall?-2:e.contact?-1:0;
    events.sort((a,b)=>a.tick-b.tick||order(a)-order(b)||(a.contact?.order??a.seq)-(b.contact?.order??b.seq));
    return events;
  }

  expire(balls,tick,history){
    for(const b of balls){
      const flight=this.launch.get(b.id),trail=this.trails.get(b.id);
      const since=flight?.tick??trail?.tick;
      if(since!=null&&b.teleportedAt>=since&&b.teleportedAt<=tick){
        this.clear(b.id);history.delete(b.id);
      }
      if(flight&&tick-flight.tick>24)this.launch.delete(b.id);
      if(trail&&tick-trail.tick>trail.length)this.trails.delete(b.id);
    }
  }

  mark(e,frame,history){
    const {tick,contact:c}=e;
    const reset=id=>{this.clear(id);history.delete(id);};
    const launch=(b,nx,ny,accelerated,balanced)=>{
      reset(b.id);
      if(b.teleportedAt===tick||b.alive===false&&frame.tick===tick)return;
      this.launch.set(b.id,{tick,nx,ny,accelerated});
      if(accelerated)this.trails.set(b.id,{tick,length:10,count:balanced?1:3});
    };
    if(c&&c.paid&&(c.strength>=.6||e.impulse>=100)){
      const balanced=Math.max(c.di,c.dj)<1.15*Math.min(c.di,c.dj);
      for(const [i,delta,other,direction,faster] of [[c.i,c.di,c.dj,-1,c.ai],[c.j,c.dj,c.di,1,c.aj]]){
        const b=frame.balls[i];
        if(delta>=35&&(balanced||delta>other))launch(b,c.nx*direction,c.ny*direction,faster,balanced);
        else reset(b.id);
      }
    }else if(isWall(e)||e.wall){
      const wall=e.wall||e,id=wallId(wall),flight=this.launch.get(id);
      reset(id);
      if(flight&&tick>flight.tick&&tick-flight.tick<=24&&flight.nx*wall.nx+flight.ny*wall.ny>.25&&
        wall.impactStrength>=.6&&(e.impactOriginTick==null||e.impactOriginTick===flight.tick)){
        e.secondary=true;
        if(flight.accelerated)this.trails.set(id,{tick,length:5,count:1});
      }
    }else if(paid(e)&&e.impulse>=100&&e.impactKind!=='dot'&&(!e.signal||e.signal.weight||e.accelerated)){
      const b=frame.balls.find(b=>b.id===e.targetId);
      if(b)launch(b,e.nx,e.ny,e.accelerated===true,false);
    }else if(e.type==='swap'){for(const b of frame.balls)reset(b.id);}
    else if(e.type==='control-start'||e.type==='ko')reset(e.targetId);
    else if(movement.test(e.kind)&&['skill','signature','signature-cue'].includes(e.type))reset(e.sourceId);
  }
}

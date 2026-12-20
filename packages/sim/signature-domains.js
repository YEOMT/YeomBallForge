import {inside,pointDistance,makeContext,rememberLink} from './signature-primitives.js';
export const DOMAIN_TIMING=Object.freeze({warning:120,start:165,duration:480});
function event(a,b,m,type,extra={}){
  const s=b.sig;
  m.emit(a,type,s.domain.id,b,null,b.x,b.y,{domainId:s.domain.id,abilityId:s.domain.id,
    rootAttackId:a.id+':domain:'+b.tie,procDepth:1,...extra});
}
export function closeDomain(a,b,m,reason){
  const s=b.sig;
  if(!s.domain||!['active','warning'].includes(s.status))return;
  const finalZone=s.zone, strike=s.closingStrike;
  s.closingStrike=null;
  s.zone=null;s.status='spent';s.field={};
  event(a,b,m,'domain-end',{reason});
  // A warning is not a cast. Release just the reserved shape, on the
  // natural closing tick, against the original partition and locked point.
  if(!strike)return;
  if(reason!=='elapsed'||strike.from!==a.tick||strike.retired||strike.cancelled||
     !b.alive||!s.enemy.alive||!a.sig.objects.includes(strike)){
    strike.cancelled=true;
    return;
  }
  strike.finalZone=finalZone;
  const pick=s.picks.find(p=>p.id===strike.abilityId);
  const ctx=makeContext(a,b,s.enemy,m).select(pick,strike.root);
  ctx.note('signature','augment',{trigger:'domain-end',domainId:finalZone.id,chain:rememberLink(ctx,pick)});
}
export function updateZones(a,m){
  const {warning,start,duration}=DOMAIN_TIMING;
  for(const b of a.balls){
    const s=b.sig;if(!s.domain||!b.alive)continue;
    const offset=s.offset??0;
    if(a.tick===warning+offset){
      s.status='warning';event(a,b,m,'domain-warning',{from:start+offset});
    }
    if(a.tick===start+offset){
      s.status='active';s.until=a.tick+duration;s.startedAt=a.tick;
      s.queue.push({kind:'domain',tick:a.tick});
      event(a,b,m,'domain-start',{duration,endsAt:s.until});
    }
    if(s.status==='active'&&a.tick>=s.until)closeDomain(a,b,m,'elapsed');
    if(s.status==='active'){
      if(a.tick===s.until-13&&b.classId==='mace'&&s.public.augmentPicks[18]==='c')
        s.queue.push({kind:'landfall-warning',tick:a.tick});
      if(a.tick===s.until-20)s.queue.push({kind:'domain-end',tick:a.tick});
    }
  }
  partitionZones(a);
}
export function partitionZones(a){
  const active=a.balls.filter(b=>b.alive&&b.sig.status==='active');
  const count=active.length;
  for(const b of active){
    const s=b.sig;
    if(a.duo){
      const mid=a.width/2,half=a.height/2;
      const split=active.some(t=>t!==b&&b.teamId===t.teamId);
      const left=b.teamId==='A'?0:mid,right=left+mid;
      const top=split&&b.seat%2?half:0,bottom=split?top+half:a.height;
      s.zone={id:s.domain.id,ownerId:b.id,teamId:b.teamId,x:(left+right)/2,y:(top+bottom)/2,
        left,right,top,bottom,xMin:left,xMax:right,yMin:top,yMax:bottom,
        rightClosed:right===a.width,bottomClosed:bottom===a.height,until:s.until};
      continue;
    }
    const left=count===2&&!s.left?a.width/2:0,right=count===2&&s.left?a.width/2:a.width;
    s.zone={id:s.domain.id,x:(left+right)/2,y:a.height/2,left,right,rightClosed:right===a.width,top:0,bottom:a.height,until:s.until};
  }
}

// Clip old paths to the *current* partition without bending a missed slash
// toward the defender. Each subsequent collision still tests its centre.
function segment(zone,p,q){
  const dx=q.x-p.x,dy=q.y-p.y;
  let lo=0,hi=1;
  for(const [v,w] of [[-dx,p.x-zone.left],[dx,zone.right-p.x],[-dy,p.y-zone.top],[dy,zone.bottom-p.y]]){
    if(!v&&w<0)return;
    if(v<0)lo=Math.max(lo,w/v);
    if(v>0)hi=Math.min(hi,w/v);
    if(hi<lo)return;
  }
  return [{x:p.x+lo*dx,y:p.y+lo*dy},{x:p.x+hi*dx,y:p.y+hi*dy}];
}
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const point=p=>({x:p.x,y:p.y});
const wallPoint=p=>({x:p.wallX??p.x,y:p.wallY??p.y});
const active=(o,t)=>o&&!o.cancelled&&!o.retired&&o.expires>t;
function aim(o,q,speed){
  const a=Math.atan2(q.y-o.y,q.x-o.x);
  o.vx=speed*Math.cos(a);o.vy=speed*Math.sin(a);o.angle=a;
}

export function runDomain(ctx,pick,s,events){
  const {self:b,enemy:e,zone:z,tick:t}=ctx,f=s.field;
  // Leave the first network sample to the selected Lv.18 augment.
  const age=t-s.startedAt,elapsed=(n,offset=12)=>age>=offset&&(age-offset)%n===0;
  const own=inside(z,b),invading=inside(z,e);
  const wall=events.find(q=>q.kind==='wall'),hit=events.find(q=>q.kind==='hit'),hurt=events.find(q=>q.kind==='hurt');
  const enemyWall=events.find(q=>q.kind==='enemy-wall');
  const A=pick.direction==='a',left=z.left+6,right=z.right-6;
  const target={x:Math.max(left,Math.min(right,e.x)),y:e.y};
  const edge=i=>({x:i%2?right:left,y:i%4<2?z.top+8:z.bottom-8});
  const blob=(kind,p,r,damage,extra={})=>ctx.spawn({kind,x:p.x,y:p.y,r,damage,life:10,delay:10,...extra});
  const line=(kind,p,q,r,d,extra)=>{
    const ends=segment(z,p,q);
    if(ends)return blob(kind,ends[0],r,d,{x2:ends[1].x,y2:ends[1].y,...extra});
  };
  const shot=(kind,p,q,d,part,extra={})=>{
    const dir=Math.atan2(q.y-p.y,q.x-p.x);
    return blob(kind,p,8,d,{vx:260*Math.cos(dir),vy:260*Math.sin(dir),life:66,part,...extra});
  };
  const base=kind=>ctx.objects.filter(o=>o.owner===b&&o.kind===kind&&!o.signature&&!o.cancelled&&!o.retired);
  const cue=(kind,phase,p,count,objectId)=>ctx.cue(kind,{phase,x:p.x,y:p.y,count,objectId});
  const tape=s.history;
  switch(b.classId){
    case 'gomu_pirate':
      if(A&&own&&wall&&inside(z,wallPoint(wall))&&(f.next??0)<=t){
        f.next=t+54;
        const p=wallPoint(wall);
        line('spring-deck',p,target,14,10,{part:'fist',delay:7,knockback:109});
        ctx.launch(b,target.x,target.y,282);
        cue('deck-kick','link',p,1);
      }
      if(!A&&elapsed(96)){
        const y=target.y;
        for(const i of [0,1]){
          const p={x:i?right:left,y};
          line('deck-salvo',p,{x:i?left:right,y},12,7,{part:'fist',delay:9+i*17,wave:i,knockback:85});
        }
      }
      break;
    case 'muhahan':{
      // Give the opponent a longer gap between folds before transcendence.
      const period=b.level<19?92:86;
      if(A&&elapsed(period)){
        // Alternate horizontal and vertical folds. Both endpoints stay
        // inside this owner's current allocation of the arena.
        const horizontal=elapsed(period*2);
        const p=horizontal?{x:left,y:target.y}:{x:target.x,y:6};
        const q=horizontal?{x:right,y:target.y}:{x:target.x,y:z.bottom-6};
        line('seam-entry',p,q,17,3,{part:'pull',knockback:-98,delay:8,life:10});
        line('seam-exit',q,p,10,5,{part:'push',knockback:-153,delay:23,life:11});
      }
      if(!A&&elapsed(112)){
        for(const side of [-1,1]){
          const p={x:z.x,y:z.y+side*51};
          blob('absolute-gap',p,35,4,{part:'barrier',barrier:true,delay:7,life:b.level<19?68:92,interval:40,knockback:54,pierce:true});
        }
      }
      break;
    }
    case 'mace':
      if(A&&invading&&enemyWall&&!f.rebounded&&inside(z,wallPoint(enemyWall))){
        const head={x:b.x+Math.cos(b.angle)*b.cl.orbit,y:b.y+Math.sin(b.angle)*b.cl.orbit};
        f.rebounded=true;
        ctx.launch(e,head.x,head.y,362);
        cue('return-wall','link',wallPoint(enemyWall),1);
        line('return-wall',wallPoint(enemyWall),head,7,14,{knockback:115,delay:7});
      }
      if(!A&&hit&&inside(z,hit)){
        // A second settled contact raises the stored fault, not the latest aim.
        if(f.fault){
          ctx.select(pick,f.fault.root);
          blob('uplift',f.fault,46,15,{knockback:174,delay:8});
          f.fault=null;
        }else{
          const x=hit.x,y=hit.y;
          const crack=line('fault',{x:left,y},{x:right,y},6,5,{life:96,delay:14,slow:25});
          if(crack)f.fault={x,y,root:crack.root};
        }
      }
      break;
    case 'seed':
      if(elapsed(A?80:106)){
        const nodes=ctx.objects.filter(o=>o.owner===b&&['seed','sprout','seedling'].includes(o.kind)&&
          inside(z,o)&&active(o,t)).slice(0,3);
        // Two temporary, visible buds anchor the domain when the base seeds
        // have already bloomed. No detached line without both anchors.
        for(let i=nodes.length;i<2;i++){
          const p=edge(i?3:0);
          const bud=blob('garden-bud',p,8,0,{part:'bud',delay:0,life:80,field:false});
          if(bud)nodes.push(bud);
        }
        if(nodes.length<2)break;
        if(A){
          for(let i=1;i<nodes.length;i++)
            line('thorn-maze',nodes[i-1],nodes[i],7,8,{life:70,interval:30,slow:30});
        }else{
          for(const [i,flower] of [nodes[0],nodes.at(-1),nodes[0]].entries())
            blob('bloom-chain',flower,45,i===2?11:6,{part:'bloom',delay:9+15*i,wave:i});
        }
      }
      break;
    case 'cue_master': {
      const cueBall=base('hero-cue')[0];
      if(!A&&elapsed(100)){
        f.pockets=[0,1,2,3].map(i=>blob('pocket',edge(i),23,2,{delay:6,life:94,pull:4,field:i<2}));
      }
      if(!cueBall)break;
      const bounced=f.cueId===cueBall.id&&cueBall.bounces>f.bounces;
      f.cueId=cueBall.id;f.bounces=cueBall.bounces??0;
      if(!inside(z,cueBall))break;
      if(A&&bounced){
        const rail=[cueBall.x,ctx.width-cueBall.x,cueBall.y,ctx.height-cueBall.y];
        const side=rail.indexOf(Math.min(...rail));
        if(rail[side]<=cueBall.r+1&&side!==f.rail){
          f.rail=side;f.energy=Math.min(4,(f.energy??0)+1);
          const p=point(cueBall);
          if(side<2)p.x=side?ctx.width:0;else p.y=side===2?0:ctx.height;
          cue('rail-charge','link',p,f.energy,cueBall.id);
          ctx.impulse(b,(cueBall.x-b.x)*.18,(cueBall.y-b.y)*.18);
          blob('rail-charge',p,15+f.energy*5,3*f.energy,{knockback:50*f.energy,delay:6});
        }
      }
      if(!A&&(f.next??0)<=t&&f.pockets){
        const i=f.pockets.findIndex(p=>active(p,t)&&p.from<=t&&distance(p,cueBall)<=p.r+cueBall.r);
        const dest=i>=0?f.pockets[3-i]:null;
        if(active(dest,t)){
          f.next=t+54;cueBall.x=dest.x;cueBall.y=dest.y;cueBall.teleportedAt=t;
          aim(cueBall,e,340);cue('pocket-return','link',dest,1,cueBall.id);
          blob('pocket-return',dest,24,8,{delay:7});
        }
      }
      break;
    }
    case 'scrap_mech': {
      // A live orbital blade anchors a magnetic rail. Its proxy remains
      // controlled by the hero module. The detached return has its own ID.
      if(elapsed(A?75:95)){
        const part=base('hero-scrap-blade').find(q=>inside(z,q));
        if(!part)break;
        const p={x:part.x<z.x?left:right,y:part.y};
        if(A){
          line('magnet-rail',part,p,4,3,{delay:6,life:12});
          shot('magnet-dive',p,target,12,'armor',{delay:20,homing:.065,r:11});
        }else{
          const to=own?b:z;
          line('hangar',part,to,6,7,{delay:9,life:12});
          f.returning=shot('recall-armor',part,to,4,'armor',{life:72,delay:6,pierce:true,r:10});
        }
      }
      if(!A&&active(f.returning,t)&&f.returning.from<=t&&inside(z,f.returning)){
        const o=f.returning;
        aim(o,own?b:z,330);
        if(own&&distance(o,b)<=o.r+b.r&&ctx.objects.includes(o)){
          o.retired=true;f.returning=null;
          b.hero.resource=Math.min(3,b.hero.resource+1);
          ctx.select(pick,o.root);ctx.shield(6,94);ctx.launch(b,e.x,e.y,315);
          ctx.audit('returnedParts');cue('reassembly','resolve',b,b.hero.resource,o.id);
          blob('reassembly',b,37,11,{follow:true,delay:12,life:19});
        }
      }
      break;
    }
    case 'frost':
      if(A){
        if(elapsed(118))for(const x of [left,right])line('ice-wall',{x,y:0},{x,y:z.bottom},9,4,{life:111,interval:54});
        if(invading&&enemyWall&&inside(z,wallPoint(enemyWall))&&(f.next??0)<=t){
          f.next=t+45;
          ctx.impulse(e,e.vx*.4,e.vy*.4);
          blob('ice-break',wallPoint(enemyWall),34,9,{slow:20,delay:8});
        }
      }else if(elapsed(90)){
        // The two advancing waves count actual entries for the final shatter.
        f.waves=[32,72].map((r,i)=>blob('winter-wave',z,r,3,{delay:7+i*13,slow:24,wave:i}));
      }else if(elapsed(90,44)){
        const caught=f.waves.filter(o=>o?.contactTick).length;
        const root=f.waves.find(Boolean)?.root;
        if(root)ctx.select(pick,root);
        blob('winter-shatter',z,104,3+caught*4,{delay:8,slow:24,knockback:80+caught*30,wave:2});
      }
      break;
    case 'bolt':
      if(A&&elapsed(74)){
        const y=elapsed(148)?target.y:z.y;
        line('storm-wire',{x:left,y},{x:right,y},9,11,{life:31,interval:24,delay:12});
      }else if(!A&&elapsed(51)&&invading){
        // Lock once on the observed target. No tracking after the mark.
        blob('lightning-mark',e,36,11,{part:'spark',delay:13,knockback:152});
      }
      break;
    case 'blade':
      if(A&&elapsed(54)){
        const origin={x:elapsed(108)?left:right,y:target.y};
        shot('lunar-dance',origin,{x:z.x,y:origin.y},9,'crescent',{r:11,pierce:true,delay:11});
      }
      if(!A){
        const marks=f.marks??=[];
        const slash=events.find(v=>v.kind==='skill'&&v.attack==='bladecharge');
        if(marks.length<3&&(slash||hit)&&own){
          const p=slash??b,q=hit??target,ends=segment(z,p,q);
          if(ends){
            const trace=line('eclipse-mark',...ends,4,0,{delay:0,life:96});
            if(trace)marks.push({ends,trace});
          }
        }
        if(age%105===100){
          for(const {ends,trace} of marks){
            trace.retired=true;
            line('eclipse-slash',...ends,12,11,{delay:10,life:16});
          }
          f.marks=[];
        }
      }
      break;
    case 'portal':
      if(A&&own&&wall&&inside(z,wallPoint(wall))&&(f.next??0)<=t){
        f.next=t+47;
        const dest={x:left+right-b.x,y:ctx.height-b.y};
        const gate=blob('mirror-gate',dest,31,9,{part:'portal',delay:6});
        if(gate){
          ctx.teleport(b,dest.x,dest.y);ctx.launch(b,e.x,e.y,310);
          cue('mirror-gate','link',b,1,gate.id);
        }
      }
      if(!A&&elapsed(90)){
        const gate=s.state.augments;
        const pair=[gate?.entry,gate?.exit].every(p=>p&&inside(z,p))?
          [gate.entry,gate.exit]:[target,{x:left+right-target.x,y:ctx.height-target.y}];
        for(const [i,p] of pair.entries())blob('rift-lock',p,45,12,{delay:11+i*14,part:'portal',pull:10,wave:i});
      }
      break;
    case 'summoner':
      if(A&&elapsed(117))blob('mirror-shadow',z,15,9,{mirror:true,life:116,delay:0,interval:36,part:'wisp'});
      if(!A&&elapsed(95)){
        f.mark=target;f.hunt=[];
        for(let i=0;i<3;i++){
          const a=i*Math.PI*2/3;
          const shadow=blob('night-hunt',target,9,7,{delay:23,life:43,part:'wisp'});
          if(shadow){shadow.phaseAngle=a;f.hunt.push(shadow);}
        }
      }
      if(!A&&f.hunt){
        for(const o of f.hunt){
          if(o.from<t)continue;
          if(o.from===t){aim(o,f.mark,307);continue;}
          o.phaseAngle+=.072;
          o.x=Math.max(left,Math.min(right,f.mark.x+Math.cos(o.phaseAngle)*50));
          o.y=Math.max(z.top+6,Math.min(z.bottom-6,f.mark.y+Math.sin(o.phaseAngle)*50));
          o.angle=Math.atan2(f.mark.y-o.y,f.mark.x-o.x);
        }
      }
      break;
    case 'crystal':
      if(A&&!f.reflected){
        if(elapsed(118))f.mirrors=[left,right].map(x=>
          line('castle-wall',{x,y:0},{x,y:z.bottom},6,0,{delay:6,life:112,part:'reflector'}));
        if(!f.mirrors||f.reflected)break;
        // Only a real non-derived projectile may be intercepted. A melee hit
        // cannot manufacture a reflected missile in a projectile-free fight.
        const incoming=ctx.objects.find(o=>(o.owner===e||b.teamId&&o.owner?.teamId!==b.teamId)&&!o.signature&&inside(z,o)&&!o.field&&!o.retired&&!o.cancelled&&
          !o.derived&&!o.reflected&&!o.hero&&!o.procDepth&&o.vx&&f.mirrors.some(m=>
            active(m,t)&&m.from<=t&&pointDistance(m,o)<=m.r+o.r&&(m.x<z.x?o.vx<0:o.vx>0)));
        if(incoming){
          const reflected=shot('castle-mirror',incoming,{x:incoming.x-incoming.vx,y:incoming.y+incoming.vy},
            18,'reflector',{homing:.052,delay:6});
          if(reflected){
            incoming.cancelled=true;reflected.reflected=true;f.reflected=true;
            reflected.creatorId=incoming.creatorId??incoming.owner.id;
            for(const m of f.mirrors)if(m)m.retired=true;
            ctx.shield(10,85);
            cue('castle-mirror','link',incoming,1,reflected.id);
          }
        }
      }
      if(!A&&(hurt||elapsed(112))&&(f.next??0)<=t){
        f.next=t+75;f.fragments=[];
        for(let i=0;i<3;i++){
          const a=i*Math.PI*2/3;
          const part=blob('glass-gale',z,8,7,{delay:19,life:56,homing:.074,part:'reflector'});
          if(part){part.phaseAngle=a;f.fragments.push(part);}
        }
      }
      if(!A&&f.fragments)for(const o of f.fragments){
        if(o.from<t)continue;
        if(o.from===t){aim(o,target,305);continue;}
        o.phaseAngle+=.14;o.x=z.x+Math.cos(o.phaseAngle)*42;o.y=z.y+Math.sin(o.phaseAngle)*42;
        o.angle=Math.atan2(target.y-o.y,target.x-o.x);
      }
      break;
    case 'beam':
      if(A){
        const pulse=events.find(v=>v.kind==='skill'&&v.attack==='beam'&&Number.isFinite(v.endX+v.endY));
        if(pulse)line('beam-trace',pulse,{x:pulse.endX,y:pulse.endY},10,14,{delay:22,life:14});
      }else if(elapsed(100)){
        for(let i=0;i<4;i++)line('lens',edge(i),target,6,6,{delay:15,field:i<2});
      }
      break;
    case 'prism': {
      const period=b.level<19?88:69;
      if(A&&elapsed(period)){
        const i=Math.floor((age-12)/period)%4;
        const p=i<2?{x:i?right:left,y:z.y}:{x:z.x,y:i===2?z.top+8:z.bottom-8};
        for(let j=-1;j<=1;j++)shot('rainbow',p,{x:target.x+(i<2?0:j*42),y:target.y+(i<2?j*42:0)},6,'shard',{bounces:1,wave:i});
      }
      if(!A&&elapsed(b.level<19?132:105)){
        for(let i=0;i<3;i++){
          const p=edge(i);
          shot('bleach',p,z,4,'shard',{life:30,delay:6,vx:(z.x-p.x)*2,vy:(z.y-p.y)*2,pierce:true});
        }
        blob('white-night',z,86,b.level<19?13:15,{delay:36});
      }
      break;
    }
    case 'gravity':
      if(A&&elapsed(114))blob('well',z,111,4,{life:106,delay:8,pull:13,interval:50});
      if(!A&&invading&&Math.min(e.x-left,right-e.x,e.y-z.top,z.bottom-e.y)<35&&(f.next??0)<=t){
        f.next=t+42;
        const p=point(e);
        const sides=[e.x-left,right-e.x,e.y-z.top,z.bottom-e.y];
        const side=sides.indexOf(Math.min(...sides));
        if(side<2)p.x=side?right:left;else p.y=side===2?z.top:z.bottom;
        blob('reverse-well',p,41,7,{life:15,delay:8,pull:-19,bank:true,knockback:178});
      }
      break;
    case 'hourglass':
      if(A&&elapsed(82)){
        const path=tape.slice(-8,-1);
        for(let i=0;i+2<path.length;i+=2)
          line('yesterday',path[i],path[i+2],12,7,{delay:9+i*5,life:12,wave:i/2});
      }
      if(!A&&elapsed(100)&&invading){
        const marks=s.wounds.filter(v=>t-v.tick<100).slice(-3);
        ctx.slow(e,23,.52);
        blob('noon',target,47,7+marks.length,{delay:23,part:'gear'});
        for(const p of marks)line('time-return',p,target,6,4,{delay:23,life:9});
      }
      break;
    case 'crimson':
      if(A&&wall&&inside(z,wallPoint(wall)))blob('crater',wallPoint(wall),36,8,{life:83,knockback:100,interval:42});
      if(!A&&own&&elapsed(33)){
        const path=tape.at(-3)??b;
        const old=ctx.objects.find(o=>o.kind==='fire-road'&&o.owner===b&&active(o,t)&&o.born<t-10&&pointDistance(o,b)<o.r+b.r);
        line('fire-road',b,path,11,5,{life:66,delay:0});
        if(old){ctx.launch(b,e.x,e.y,350);cue('fire-road','link',b,1,old.id);}
      }
      break;
  }
}

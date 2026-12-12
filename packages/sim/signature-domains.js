import {inside} from './signature-primitives.js';
export const DOMAIN_TIMING=Object.freeze({warning:120,start:165,duration:480});
function event(a,b,m,type,extra={}){
  const s=b.sig;
  m.emit(a,type,s.domain.id,b,null,b.x,b.y,{domainId:s.domain.id,abilityId:s.domain.id,
    rootAttackId:a.id+':domain:'+b.tie,procDepth:1,...extra});
}
export function closeDomain(a,b,m,reason){
  const s=b.sig;
  if(!s.domain||!['active','warning'].includes(s.status))return;
  s.zone=null;s.status='spent';s.field={};
  event(a,b,m,'domain-end',{reason});
}
export function updateZones(a,m){
  const {warning,start,duration}=DOMAIN_TIMING;
  let count=0;
  for(const b of a.balls){
    const s=b.sig;if(!s.domain)continue;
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
      count++;
      if(a.tick===s.until-20)s.queue.push({kind:'domain-end',tick:a.tick});
    }
  }
  for(const b of a.balls){
    const s=b.sig;
    if(s.status!=='active')continue;
    const left=count===2&&!s.left?a.width/2:0,right=count===2&&s.left?a.width/2:a.width;
    s.zone={id:s.domain.id,x:(left+right)/2,y:a.height/2,left,right,rightClosed:right===a.width,top:0,bottom:a.height,until:s.until};
  }
}
export function runDomain(ctx,pick,s,events){
  const {self:b,enemy:e,zone:z,tick:t}=ctx,f=s.field;
  const age=t-s.startedAt,elapsed=n=>age%n===0;
  const own=inside(z,b),invading=inside(z,e);
  const wall=events.find(q=>q.kind==='wall'),hit=events.find(q=>q.kind==='hit'),hurt=events.find(q=>q.kind==='hurt');
  const target={x:Math.max(z.left+5,Math.min(z.right-5,e.x)),y:e.y};
  const A=pick.direction==='a',left=z.left+6,right=z.right-6;
  const edge=i=>({x:i%2?right:left,y:i%4<2?8:z.bottom-8});
  const blob=(kind,p,r,damage,extra={})=>ctx.spawn({kind,x:p.x,y:p.y,r,damage,life:10,delay:9,...extra});
  const line=(kind,p,q,r,d,extra)=>blob(kind,p,r,d,{x2:q.x,y2:q.y,...extra});
  const shot=(kind,p,q,d,part,extra={})=>{
    const dir=Math.atan2(q.y-p.y,q.x-p.x);
    return blob(kind,p,8,d,{vx:260*Math.cos(dir),vy:260*Math.sin(dir),life:66,part,...extra});
  };
  const base=kind=>ctx.objects.filter(o=>o.owner===b&&o.kind===kind&&!o.signature);
  const tape=s.history;
  switch(b.classId){
    case 'frost':
      if(A){
        if(elapsed(118))for(const x of [left,right])line('ice-wall',{x,y:0},{x,y:z.bottom},9,4,{life:114,interval:54});
        if(invading&&(e.x<=e.r+1||e.x>=ctx.width-e.r-1||e.y<=e.r+1||e.y>=ctx.height-e.r-1)&&(f.next??0)<=t){
          f.next=t+45;ctx.impulse(e,e.vx*.4,e.vy*.4);blob('ice-break',e,34,9,{slow:20,delay:2});
        }
      }else if(elapsed(90)){
        f.chill=invading?Math.min(3,(f.chill??0)+1):0;
        for(let i=0;i<3;i++)blob('winter-wave',z,32+i*40,3+(i===2?f.chill*2:0),{delay:4+i*12,slow:24});
      }
      break;
    case 'bolt':
      if(A&&elapsed(74)){
        const y=age%148?z.y:target.y;
        line('storm-wire',{x:left,y},{x:right,y},9,11,{life:33,interval:24});
      }else if(!A&&elapsed(51))blob('lightning-mark',target,34,10,{part:'spark',delay:13,knockback:152});
      break;
    case 'seed': {
      const seeds=base('seed').filter(o=>inside(z,o));
      if(elapsed(A?80:106)){
        const p=seeds[0]??edge(0),q=seeds[1]??edge(3);
        if(A)line('thorn-maze',p,q,7,8,{life:76,interval:30,slow:30});
        else for(const [i,flower] of [p,q,p].entries())
          blob('bloom-chain',flower,44,i===2?11:6,{part:'bloom',delay:5+13*i});
      }
      break;
    }
    case 'blade':
      if(A&&elapsed(54))shot('lunar-dance',{x:age%108?right:left,y:target.y},target,8,'crescent',{r:11,pierce:true});
      if(!A){
        if((hit||elapsed(32))&&(f.marks??=[]).length<3)f.marks.push({x:target.x,y:target.y});
        if(age%105===100){
          for(const p of f.marks)line('eclipse-slash',{x:left,y:p.y-34},{x:right,y:p.y+34},11,9);
          f.marks=[];
        }
      }
      break;
    case 'portal':
      if(A&&own&&wall&&(f.next??0)<=t){
        f.next=t+47;
        const dest={x:left+right-b.x,y:ctx.height-b.y};
        ctx.teleport(b,dest.x,dest.y);ctx.launch(b,e.x,e.y,310);
        blob('mirror-gate',dest,28,8,{part:'portal',delay:1});
      }
      if(!A&&elapsed(90)){
        for(const [i,p] of [target,{x:left+right-target.x,y:ctx.height-target.y}].entries())
          blob('rift-lock',p,45,12,{delay:10+i*12,part:'portal',pull:10});
      }
      break;
    case 'summoner':
      if(A&&elapsed(117))blob('mirror-shadow',z,15,9,{mirror:true,life:116,delay:0,interval:36,part:'wisp'});
      if(!A&&elapsed(95)){
        for(let i=0;i<3;i++){
          const a=i*Math.PI*2/3;
          shot('night-hunt',{x:z.x+Math.cos(a)*48,y:z.y+Math.sin(a)*65},target,6,'wisp',{delay:22,homing:.075});
        }
      }
      break;
    case 'crystal':
      if(A&&!f.reflected){
        const incoming=ctx.objects.find(o=>o.owner===e&&inside(z,o)&&!o.field&&!o.retired&&!o.cancelled&&
          (o.vx||o.vy)&&!o.reflected&&!o.hero&&Math.min(o.x-z.left,z.right-o.x,o.y,z.bottom-o.y)<22);
        if(incoming||hurt&&own){
          if(incoming)incoming.cancelled=true;
          f.reflected=true;ctx.shield(14,104);
          shot('castle-mirror',incoming??b,target,18,'reflector',{homing:.11,delay:2});
        }
      }
      if(!A&&(hurt||elapsed(96))&&(f.next??0)<=t){
        f.next=t+64;
        for(let i=0;i<3;i++)shot('glass-gale',edge(i),target,6,'reflector',{delay:14,homing:.064});
      }
      break;
    case 'beam':
      if(A&&(events.some(v=>v.attack==='beam')||elapsed(120))&&(f.next??0)<=t){
        f.next=t+70;
        const p=own?b:edge(0);
        line('beam-trace',p,target,9,13,{delay:24,life:11});
      }
      if(!A&&elapsed(100))for(let i=0;i<4;i++)line('lens',edge(i),target,6,6,{delay:14,field:false});
      break;
    case 'prism':
      if(A&&elapsed(69)){
        const p=edge(age/69);
        for(let i=-1;i<=1;i++)shot('rainbow',p,{x:target.x,y:target.y+i*42},6,'shard',{bounces:1});
      }
      if(!A&&elapsed(105)){
        for(let i=0;i<3;i++)shot('bleach',edge(i),z,4,'shard',{life:31,delay:0});
        blob('white-night',z,86,15,{delay:30});
      }
      break;
    case 'gravity':
      if(A&&elapsed(114))blob('well',z,111,4,{life:112,delay:1,pull:13,interval:50});
      if(!A&&invading&&Math.min(e.x-left,right-e.x,e.y,z.bottom-e.y)<35&&(f.next??0)<=t){
        f.next=t+42;ctx.launch(e,z.x,z.y,360);
        blob('reverse-well',target,34,6,{delay:0,pull:-16});
      }
      break;
    case 'hourglass':
      if(A&&elapsed(82)){
        const p=tape.at(-8)??z,q=tape.at(-3)??target;
        line('yesterday',p,{x:Math.max(left,Math.min(right,q.x)),y:q.y},14,12,{delay:16,life:21});
      }
      if(!A&&elapsed(100)){
        const count=s.wounds.filter(v=>t-v.tick<100).length;
        if(invading)ctx.slow(e,29,.43);
        blob('noon',target,47,7+Math.min(count,4)*3,{delay:23,part:'gear'});
      }
      break;
    case 'crimson':
      if(A&&wall)blob('crater',wall,29,8,{life:83,knockback:100,interval:42});
      if(!A&&own&&elapsed(33)){
        const path=tape.at(-3)??b;
        line('fire-road',b,{x:Math.max(left,Math.min(right,path.x)),y:path.y},11,5,{life:66,delay:0});
        if(ctx.objects.some(o=>o.kind==='fire-road'&&o.owner===b&&o.born<t-10&&Math.hypot(o.x-b.x,o.y-b.y)<43))
          ctx.launch(b,e.x,e.y,350);
      }
      break;
    case 'mace':
      if(A&&invading&&!f.rebounded&&(e.x<=e.r+1||e.y<=e.r+1||e.y>=ctx.height-e.r-1||e.x>=ctx.width-e.r-1)){
        const x=b.x+Math.cos(b.angle)*b.cl.orbit,y=b.y+Math.sin(b.angle)*b.cl.orbit;
        ctx.launch(e,x,y,362);f.rebounded=true;
        line('return-wall',e,{x:Math.max(left,Math.min(right,x)),y},7,14,{knockback:115,delay:3});
      }
      if(!A){
        if(f.fault&&hit){blob('uplift',f.fault,46,15,{knockback:174});f.fault=null;}
        if(!f.fault&&(elapsed(95)||hit)){
          f.fault=target;line('fault',{x:left,y:e.y},{x:right,y:e.y},6,5,{life:65,delay:14,slow:25});
        }
      }
      break;
    case 'cue_master': {
      const cue=base('hero-cue')[0];
      if(!cue||!inside(z,cue))break;
      if(A){
        const rail=[cue.x,ctx.width-cue.x,cue.y,ctx.height-cue.y];
        const side=rail.indexOf(Math.min(...rail));
        if(rail[side]<cue.r+4&&side!==f.rail){
          f.rail=side;f.energy=Math.min(4,(f.energy??0)+1);
          ctx.impulse(b,(cue.x-b.x)*.18,(cue.y-b.y)*.18);
          blob('rail-charge',cue,12+f.energy*5,3*f.energy,{knockback:50*f.energy,delay:2});
        }
      }else{
        if(elapsed(100))for(let i=0;i<4;i++)blob('pocket',edge(i),23,2,{delay:0,life:96,pull:4,field:false});
        if((f.next??0)<=t&&Math.min(...[0,1,2,3].map(i=>Math.hypot(edge(i).x-cue.x,edge(i).y-cue.y)))<32){
          f.next=t+54;cue.x=left+right-cue.x;cue.y=z.bottom-cue.y;cue.teleportedAt=t;
          const angle=Math.atan2(e.y-cue.y,e.x-cue.x);
          cue.vx=340*Math.cos(angle);cue.vy=340*Math.sin(angle);
          blob('pocket-return',cue,24,8,{delay:1});
        }
      }
      break;
    }
    case 'scrap_mech': {
      const parts=base('hero-scrap-blade').filter(q=>inside(z,q));
      if(A&&elapsed(75)){
        for(const p of parts.length?parts:[target]){
          const wall={x:p.x<z.x?left:right,y:p.y};
          shot('magnet-dive',wall,target,10,'armor',{delay:20,homing:.065});
        }
      }
      if(!A&&elapsed(95)){
        for(const p of parts.length?parts:[edge(0)]){
          const to={x:Math.max(left,Math.min(right,b.x)),y:b.y};
          line('hangar',p,to,9,7,{delay:5});
          shot('recall-armor',p,to,5,'armor',{life:26,delay:0});
        }
        if(own){ctx.shield(6,94);ctx.launch(b,e.x,e.y,315);blob('reassembly',b,37,9,{follow:true,delay:18,life:14});}
      }
      break;
    }
  }
}

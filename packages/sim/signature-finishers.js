import {observePlateLoss} from './moments324.js';
// Each cast owns one attack budget for every wave. The announcement locks
// the point of aim. Every damaging shape has a real, non-damaging preview.
const TAU=Math.PI*2;
const point=(x,y)=>({x,y});
// Closely overlapping projectiles in a single cast share one impact
// window. Separate casts and the other fighter never share a lock.
const burstWindows=Object.freeze({
  ambush:8,'rift-salvo':8,'cluster-fall':8,airborne:12,assemble:6,eject:8,
  'shard-storm':6,eclipse:8,'clock-echo':7,rewind:7
});
const radial=(p,angle,r)=>point(p.x+Math.cos(angle)*r,p.y+Math.sin(angle)*r);
const towards=(p,q)=>Math.atan2(q.y-p.y,q.x-p.x);
export const ULTIMATE_RULES=Object.freeze({first:42,windup:28,interval:220,waves:6,spacing:10,damageScale:.84,minLead:6});

export function runFinisher(ctx,pick,s,events){
  const {tick:t,self:b,enemy:e,width:w,height:h}=ctx;
  const {first,windup,interval,waves,spacing,minLead}=ULTIMATE_RULES;
  if(t>=first&&(t-first)%interval===0){
    const pos=point(e.x,e.y),initial={x:b.x,y:b.y,vx:b.vx,vy:b.vy};
    s.cast={pos,initial,heading:towards(initial,pos),root:ctx.rootFor(),at:t,history:s.history.slice(),wounds:s.wounds.slice()};
    s.ultimateAt=t;s.castUntil=t+windup+spacing*waves;
    ctx.note('signature-warning','transcend',{...pos,from:t+windup,duration:windup});
  }
  const cast=s.cast;
  if(!cast||t>s.castUntil)return;
  const age=t-cast.at-windup;
  const A=pick.direction==='a',B=pick.direction==='b';
  if(b.classId==='frost'&&!A&&!B&&events.some(o=>o.kind==='hurt'))cast.riposte=true;
  if(age<0||age%spacing!==0||age>=waves*spacing)return;
  ctx.select(pick,cast.root);
  const n=age/spacing,P=cast.pos,S=cast.initial,C=point(w/2,h/2),theta=cast.heading;
  const clip=p=>point(Math.max(0,Math.min(w,p.x)),Math.max(0,Math.min(h,p.y)));
  const edge=(i,p=P)=>[point(1,p.y),point(w-1,p.y),point(p.x,1),point(p.x,h-1)][i%4];
  const around=(i,count,r=94,origin=P)=>clip(radial(origin,TAU*i/count,r));
  // Reacquire a point at the start of each new volley. Once its warning
  // appears the line, contact destination and projectile velocity are fixed.
  const lead=seconds=>clip(point(e.x+e.vx*seconds,e.y+e.vy*seconds));
  const burst=(kind,p,r,d,opts={})=>ctx.spawn({kind,x:p.x,y:p.y,r,damage:d*ULTIMATE_RULES.damageScale,life:12,knockback:95,
    ...opts,wave:n,burstWindow:burstWindows[kind],delay:Math.max(minLead,opts.delay??8)});
  const line=(kind,p,q,r,d,opts)=>burst(kind,p,r,d,{x2:q.x,y2:q.y,...opts});
  const shot=(kind,p,q,d,part,opts={})=>{
    const a=towards(p,q);
    return burst(kind,p,11,d,{vx:335*Math.cos(a),vy:335*Math.sin(a),life:52,homing:.055,part,...opts});
  };
  const lance=(kind,p,q,r,d,opts)=>{
    const a=towards(p,q),dx=Math.cos(a),dy=Math.sin(a);
    const reach=Math.min(dx>0?(w-p.x)/dx:dx<0?-p.x/dx:Infinity,dy>0?(h-p.y)/dy:dy<0?-p.y/dy:Infinity);
    return line(kind,p,clip(radial(p,a,reach)),r,d,opts);
  };
  // These are real converging projectiles. In particular, the return
  // point is recorded once and the velocity is not re-aimed each frame.
  const converge=(kind,p,q,d,part,travel=20,opts={})=>
    shot(kind,p,q,d,part,{vx:(q.x-p.x)*60/travel,vy:(q.y-p.y)*60/travel,life:travel+2,
      homing:0,delay:7,pierce:true,...opts});
  const dash=(p,q,v=390)=>{ctx.launch(b,q.x,q.y,v);ctx.impulse(b,(q.x-p.x)*.75,(q.y-p.y)*.75);};

  switch(b.classId){
    case 'gomu_pirate':
      if(A){
        // Six committed jabs. The wind-up records the first target, then
        // alternate fists reacquire a point only at the start of each wave.
        const mark=n?point(e.x,e.y):P;
        const shoulder=clip(radial(b,towards(b,mark)+(n%2?1:-1)*Math.PI/2,16));
        line('tempest-fist',shoulder,mark,n===5?24:11,n===5?24:10,
          {part:'fist',delay:7,life:6,knockback:n===5?212:38});
      }else if(B){
        if(!n)cast.heavy=line('titan-fist',S,P,38,53,{part:'fist',delay:17,life:10,knockback:266});
        if(n===3&&cast.heavy?.contactTick){
          burst('titan-rupture',point(cast.heavy.contactX,cast.heavy.contactY),80,26,{part:'burst',knockback:155});
          ctx.impulse(b,-Math.cos(theta)*188,-Math.sin(theta)*188);
        }
      }else{
        if(!n){
          cast.kick=edge(Math.abs(Math.cos(theta))>Math.abs(Math.sin(theta))?(P.x>S.x?0:1):(P.y>S.y?2:3),S);
          dash(b,cast.kick,350);
          line('coil-load',S,cast.kick,15,11,{part:'fist'});
        }
        if(n===2){
          dash(b,e);
          lance('meteor-fist',b,e,21,32,{part:'fist',knockback:183});
        }
        if(n===4)burst('meteor-crash',b,59,32,{part:'burst',life:14,follow:true,knockback:218});
      }
      break;
    case 'muhahan':
      if(A){
        // Close the two parallel seams on the recorded x-axis.
        if(n<3)for(const side of [-1,1]){
          const x=clip(point(P.x+side*(63-n*24),P.y)).x;
          line('fold-seam',point(x,0),point(x,h),10,8,{part:'pull',life:10,
            angle:side===1?Math.PI:0,knockback:105,delay:6});
        }
        if(n===4)line('fold-cut',point(P.x,0),point(P.x,h),28,44,{part:'pull',slow:22});
      }else if(B){
        if(n===2)cast.tide=towards(S,e);
        const center=clip(radial(S,cast.tide??theta,n*44));
        burst('violet-tide',center,32+n*6,18,{part:'push',knockback:154,pull:-12,life:9});
      }else{
        if(!n)burst('infinite-gap',S,77,17,{part:'barrier',barrier:true,pierce:true,life:50,interval:20,knockback:32});
        if(n===1)burst('gap-lure',P,61,15,{part:'pull',pull:16,life:19});
        if(n===4)line('gap-split',S,P,31,43,{part:'push',knockback:250,life:19});
      }
      break;
    case 'mace':
      if(A&&!n){
        for(let i=0;i<4;i++)converge('wall-crush',edge(i),P,27,'head',17,{r:31,knockback:175});
      }else if(B&&!n){
        for(let i=0;i<2;i++)burst('titan-mace',clip(radial(b,b.angle+i*Math.PI,66)),29,23,
          {part:'head',orbit:66,angle:b.angle+i*Math.PI,spin:.15,life:98,interval:22,knockback:201});
      }else if(!A&&!B){
        if(n===0)converge('sky-hammer',edge(2),P,35,'head',16,{r:31});
        if(n===2)burst('quake',P,99,37,{life:15,knockback:250,slow:28});
        if(n===4)line('fissure',edge(0),edge(1),14,16,{knockback:172});
      }
      break;
    case 'seed':
      if(A&&n<3){
        const center=lead(.2);
        for(const i of [n,n+3])converge('root-cage',around(i,6,94,center),center,13,'hook',22-4*n,{r:17,slow:47});
      }
      if(B)for(const i of [n,n+6])
        burst('spiral-bloom',around(i,12,14+n*16,n?e:P),40,10,{part:'bloom',life:12,delay:7});
      if(!A&&!B){
        if(!n)cast.fruit=burst('fruit',P,88,48,{part:'basket',delay:15,life:20,pull:5});
        if(n===3&&cast.fruit){
          ctx.heal(cast.fruit.contactTick?12:6);
          for(let i=0;i<3;i++)burst('rebirth',around(i,3,54),42,12,{part:'bud',life:80});
        }
      }
      break;
    case 'cue_master':
      if(A){
        const route=[edge(0),edge(2),edge(1),edge(3),edge(0)];
        if(n<4)line('four-cushion',route[n],route[n+1],10,9,{life:10});
        if(n===4)shot('gold-cue',route[4],e,53,'cue_ball',{r:19,bounces:4,homing:.18});
      }else if(B&&n<5){
        // Five timed rows of three. Respect the shared projectile limit.
        if(n===2)cast.cue=towards(S,e);
        const heading=cast.cue??theta;
        for(let j=0;j<3;j++){
          const p=clip(radial(S,heading+(3*n+j-7)*.11,26+n*18));
          shot('break',p,radial(p,heading+(3*n+j-7)*.15,110),12,'cue_ball',{r:12,bounces:1,life:12,delay:6,homing:0});
        }
      }else if(!A&&!B&&!n)shot('final-cue',S,P,72,'cue_ball',{r:24,homing:0,pierce:true,bounces:3,life:100,knockback:268});
      break;
    case 'scrap_mech':
      if(A&&n<4)shot('airborne',point((n+.5)*w/4,0),e,21,n%2?'armor':'drone',{r:18,homing:.12});
      if(B){
        if(!n){
          cast.assembly=point(b.x,b.y);
          for(let i=0;i<3;i++)converge('assemble',around(i,3),cast.assembly,8,'armor',22,{r:14});
        }
        if(n===3){
          ctx.shield(9,65);dash(b,e);
          burst('colossus',b,78,55,{follow:true,life:26,knockback:247});
        }
      }
      if(!A&&!B){
        if(n===0){
          observePlateLoss(b,b.hero.resource);
          b.hero.resource=0;
          for(let i=0;i<4;i++)shot('eject',b,radial(b,i*TAU/4,100),12,'armor',{homing:.04,bounces:1});
        }
        if(n===2){dash(b,e);lance('orbital-break',b,e,29,46,{life:18,knockback:225});}
      }
      break;
    case 'frost':
      if(A){
        if(!n)for(let i=0;i<4;i++)converge('glacier',edge(i),P,9,'shard',22,{r:16,slow:40});
        if(n===3)burst('glacial-shatter',P,108,48,{slow:42,knockback:185});
      }else if(B&&n<5){
        const x=(n+.5)*w/5;
        line('avalanche',point(x,0),point(x,h),28,24,{delay:7,life:17,slow:20,knockback:160});
      }else if(!A&&!B){
        if(!n)ctx.shield(18,75);
        if(n%2===0||cast.riposte){
          const radius=(3-n*.45)*w/6;
          shot('ice-riposte',clip(radial(C,n*TAU/3,radius)),e,cast.riposte?23:17,'shard',{r:16,homing:.18,slow:33});
          cast.riposte=false;
        }
      }
      break;
    case 'bolt':
      if(A&&!n){
        const p=point(b.x,b.y);
        lance('white-flash',p,e,36,70,{life:18,delay:7,knockback:214});dash(b,e);
      }
      if(B&&n<5){
        if(n===2)cast.pin=point(e.x,e.y);
        const target=cast.pin??P;
        const pin=edge(n,target),to=n===4?target:edge(n+1,target);
        line('conduction',pin,to,13,19,{delay:7,life:13,knockback:53});
      }
      if(!A&&!B){
        if(!n)burst('thundercloud',P,105,8,{pull:14,life:22});
        if(n===2)burst('discharge',P,87,61,{knockback:214});
      }
      break;
    case 'blade':
      if(A){
        const center=n?lead(.12):P;
        for(let k=0;k<2;k++)converge('twelve-moons',around(n+k*6,12,74,center),center,10,'crescent',11,{r:14});
      }
      if(B&&!n)shot('full-moon',edge(0,e),edge(1,e),32,'crescent',{r:42,bounces:2,interval:14,pierce:true,life:94,homing:0});
      if(!A&&!B){
        if(!n)lance('draw',S,P,14,20);
        if(n===3)for(const p of cast.history.slice(-5))lance('shadow-cut',p,e,8,13,{delay:8,life:13});
      }
      break;
    case 'portal':
      if(A&&!n){
        const gates=s.state.augments;
        for(const p of [gates?.entry??edge(0),gates?.exit??edge(1),edge(2),edge(3)])
          shot('ambush',clip(p),P,20,'portal',{homing:.12,delay:11,r:16});
      }
      if(B&&n<5){
        const p=n%2?around(n,5,58):n===4?point(e.x,e.y):P;
        burst('collapse',p,51,20,{part:'portal',pull:11,life:17,delay:8});
      }
      if(!A&&!B&&n%2===0){
        const entry=edge(n+1,e);
        ctx.teleport(b,entry.x,entry.y);
        for(const i of [-1,1])shot('rift-salvo',b,point(e.x+i*24,e.y),15,'portal',{r:10,life:52,bounces:1});
      }
      break;
    case 'summoner':
      if(A&&n<4){
        const p=cast.history.at(-1-n*2)??S;
        const most=cast.history.reduce((v,q)=>Math.hypot(q.vx,q.vy)>Math.hypot(v.vx,v.vy)?q:v,S);
        shot('legion-dash',p,point(p.x+most.vx,p.y+most.vy),23,'wisp',{homing:.12,r:18});
      }
      if(B&&n<2){
        const center=cast.swarm??=lead(.3);
        for(let i=0;i<3;i++)converge('swarm',around(i*2+n,6,94,center),center,16,'wisp',16,{delay:16-10*n,r:19});
      }
      if(!A&&!B){
        if(!n)for(let i=0;i<3;i++)converge('fuse-shadow',around(i,3),C,6,'wisp',19);
        if(n===3)shot('giant',C,e,68,'wisp',{delay:6,homing:.16,r:39,knockback:230});
      }
      break;
    case 'crystal':
      if(A&&!n){
        ctx.shield(16,78);
        for(let i=0;i<4;i++){
          // Each edge reaches through the focal point to the opposite quarter.
          const end=edge(i^1);
          line('backflow',edge(i),point(.5*(P.x+end.x),.5*(P.y+end.y)),14,18,{life:s.domain?.direction==='a'?31:19,delay:11});
        };
      }
      if(B&&!n)for(let i=0;i<6;i++)
        shot('shard-storm',C,radial(C,i*TAU/6,90),14,'reflector',{homing:.085,bounces:2,r:14,delay:10});
      if(!A&&!B&&n<=4){
        for(const x of n===4?[w/2]:[n*w/8,w-n*w/8])
          line('crush-gate',point(x,0),point(x,h),18,21,{life:14,knockback:130});
      }
      break;
    case 'beam':
      if(A&&!n)lance('star-core',S,P,27,69,{life:43,interval:24,delay:11,knockback:232});
      if(B&&n<5){
        const y=(n+.5)*h/5;
        line('horizon',point(0,y),point(w,y),27,24,{life:23,delay:7,interval:18});
      }
      if(!A&&!B)shot('light-rain',point((n*79)%w,0),e,16,'pulse',{pierce:true,r:13,homing:.12});
      break;
    case 'prism':
      if(A){
        for(const i of [[-3,-2],[0],[-1,1],[],[2,3]][n]??[])
          shot('spectrum',S,radial(S,theta+i*.23,160),18,'shard',{r:15,life:28,homing:.09});
      }else if(B){
        if(!n)for(let i=0;i<4;i++)converge('converge',edge(i),P,9,'shard',15);
        if(n===2)burst('white-star',P,109,60,{knockback:216});
      }else{
        for(let i=n;i<7;i+=6)line('chroma-cage',around(i,7,67),around(i+1,7,67),14,20,{slow:22,life:45});
      }
      break;
    case 'gravity':
      if(A){
        if(!n)burst('singularity',C,143,6,{life:34,pull:24});
        if(n===4)burst('implosion',C,98,55,{knockback:-182});
      }else if(B&&!n)burst('supernova',b,147,53,{pull:-21,bank:true,knockback:295,life:24});
      else if(!A&&!B)shot('cluster-fall',around(n,6,116-n*8),around(n+2,6,36),15,'satellite',{r:15,bounces:2,homing:.105});
      break;
    case 'hourglass':
      if(A&&!n){
        const last=cast.wounds.length?cast.wounds:[S];
        // Only the new hit is elemental. The wound is a share of HP already lost.
        const base=62/last.length;
        for(const p of last){
          const power=Math.min(65,base+(p.damage??0)*.2);
          line('return-time',clip(p),e,16,power,{life:18,delay:9,damageCopy:p.damage>0,freshShare:base/power});
        }
      }
      if(!A){
        // The second fixed imprint pays more only on a real crossing.
        // The first three waves and same-root cooldown stay unchanged.
        if(n===3)cast.imprint=point(e.x,e.y);
        const mark=cast.imprint??P;
        for(const i of [n,n+6]){
          if(B)burst('clock-echo',around(i,12,43,mark),34,n>=3?15:11,{part:'gear',delay:6,life:12});
          else line('rewind',around(i,12,135,mark),mark,12,n>=3?18:10,{delay:7,life:12,slow:18});
        }
      }
      break;
    case 'crimson':
      if(A){
        if(!n)burst('solar-core',P,115,5,{pull:18,life:29});
        if(n===3)burst('sunburst',P,102,63,{knockback:242,delay:8});
      }else if(B){
        if(n<3)line('eclipse',edge(n*2),edge(n*2+1),28,23,{life:26});
        if(n===4)line('corona',point(0,e.y),point(w,e.y),18,17);
      }else if(n%2===0){
        lance('phoenix-flight',b,e,25,25,{life:16,knockback:153});dash(b,e);
      }
      break;
  }
  // A warning can outlive a cancelled cast. Wait for the first committed
  // action (including guard/movement) and never repeat it on a later wave.
  if(!cast.released&&ctx.effects>0){
    cast.released=true;s.releasedAt=t;
    ctx.note('signature','transcend',{...P});
  }
}

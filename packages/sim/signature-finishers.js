// Ultimate waves have one shared root and absolute tick deadlines. The
// telegraph stores the point of aim so evasion remains possible.
const TAU=Math.PI*2;
const point=(x,y)=>({x,y});
const radial=(p,angle,r)=>point(p.x+Math.cos(angle)*r,p.y+Math.sin(angle)*r);
const towards=(p,q)=>Math.atan2(q.y-p.y,q.x-p.x);
export const ULTIMATE_RULES=Object.freeze({first:42,windup:28,interval:220,waves:6,spacing:10,damageScale:.84});
export function runFinisher(ctx,pick,s,events){
  const {tick:t,self:b,enemy:e,width:w,height:h}=ctx;
  const {first,windup,interval,waves,spacing}=ULTIMATE_RULES;
  if(t>=first&&(t-first)%interval===0){
    const pos=point(e.x,e.y),initial={x:b.x,y:b.y,vx:b.vx,vy:b.vy};
    s.cast={pos,initial,heading:towards(initial,pos),root:ctx.rootFor(),at:t,history:s.history.slice(),wounds:s.wounds.slice()};
    s.ultimateAt=t;s.castUntil=t+windup+spacing*waves;
    ctx.note('signature-warning','transcend',{...pos,from:t+windup,duration:windup});
  }
  const cast=s.cast;
  if(!cast||t>s.castUntil)return;
  ctx.select(pick,cast.root);
  const age=t-cast.at-windup;
  if(age<0||age%spacing!==0||age>=waves*spacing)return;
  const n=age/spacing,P=cast.pos,S=cast.initial,C=point(w/2,h/2),theta=cast.heading;
  if(n===0)ctx.note('signature','transcend',{...P});
  const edge=(i,p=P)=>[point(1,p.y),point(w-1,p.y),point(p.x,1),point(p.x,h-1)][i%4];
  const around=(i,count,r=94)=>radial(P,TAU*i/count,r);
  const burst=(kind,p,r,d,opts)=>ctx.spawn({kind,x:p.x,y:p.y,r,damage:d*ULTIMATE_RULES.damageScale,life:10,delay:5,knockback:95,...opts});
  const line=(kind,p,q,r,d,opts)=>burst(kind,p,r,d,{x2:q.x,y2:q.y,...opts});
  const shot=(kind,p,q,d,part,opts={})=>{
    const a=towards(p,q);
    return burst(kind,p,11,d,{vx:335*Math.cos(a),vy:335*Math.sin(a),life:52,homing:.07,part,...opts});
  };
  const lance=(kind,p,q,r,d,opts)=>line(kind,p,radial(p,towards(p,q),370),r,d,opts);
  const dash=(p,q,v=390)=>{ctx.launch(b,q.x,q.y,v);ctx.impulse(b,(q.x-p.x)*.75,(q.y-p.y)*.75);};
  const A=pick.direction==='a',B=pick.direction==='b';
  switch(b.classId){
    case 'frost':
      if(A){
        if(!n){ctx.slow(e,40,.5);for(let i=0;i<4;i++)shot('glacier',edge(i),P,8,'shard',{life:24});}
        if(n===3)burst('glacial-shatter',P,108,48,{slow:42,knockback:185});
      }else if(B&&n<5){
        const x=(n+.5)*w/5;
        line('avalanche',point(x,0),point(x,h),28,24,{delay:3,life:17,slow:20,knockback:160});
      }else if(!A&&!B){
        if(!n)ctx.shield(18,75);
        if(n%2===0||events.some(o=>o.kind==='hurt'))shot('ice-riposte',edge(n,e),e,20,'shard',{r:16,homing:.2,slow:33});
      }
      break;
    case 'bolt':
      if(A&&!n){lance('white-flash',b,e,36,70,{delay:1,life:18});dash(b,e);}
      if(B&&n<5)line('conduction',edge(n,e),e,13,16,{delay:4,life:8,knockback:53});
      if(!A&&!B){
        if(!n)burst('thundercloud',P,105,8,{pull:14,life:22});
        if(n===2)burst('discharge',P,87,61,{knockback:214});
      }
      break;
    case 'seed':
      if(A&&n<3)for(const i of [n,n+3])shot('root-cage',around(i,6),P,13,'hook',{r:13,slow:47,homing:.11});
      if(B)for(const i of [n,n+6])burst('spiral-bloom',around(i,12,14+n*16),40,11,{part:'bloom',life:12,delay:3});
      if(!A&&!B){
        if(!n)burst('fruit',P,88,48,{part:'basket',delay:15,life:20,pull:5});
        if(n===3){ctx.heal(12);for(let i=0;i<3;i++)burst('rebirth',around(i,3,54),42,12,{part:'bud',life:80});}
      }
      break;
    case 'blade':
      if(A)for(let k=0;k<2;k++)shot('twelve-moons',around(n+k*6,12,74),P,9,'crescent',{r:12,life:18,delay:1});
      if(B&&!n)shot('full-moon',edge(0),edge(1),26,'crescent',{r:42,bounces:2,interval:17,pierce:true,life:94});
      if(!A&&!B){
        if(!n)lance('draw',S,P,12,20,{delay:0});
        if(n===3)for(const p of cast.history.slice(-5))lance('shadow-cut',p,e,8,13,{delay:4,life:9});
      }
      break;
    case 'portal':
      if(A&&!n)for(let i=0;i<4;i++)shot('ambush',edge(i),P,20,'portal',{homing:.12,delay:8,r:16});
      if(B&&n<5){
        const p=n%2?around(n,5,58):n===4?e:P;
        burst('collapse',p,51,20,{part:'portal',pull:11,life:17,delay:6});
      }
      if(!A&&!B&&n%2===0){
        const entry=edge(n+1,e);
        ctx.teleport(b,entry.x,entry.y);
        for(const i of [-1,1])shot('rift-salvo',b,point(e.x+i*24,e.y),15,'portal',{r:9,life:52,bounces:1});
      }
      break;
    case 'summoner':
      if(A&&n<4){
        const p=cast.history.at(-1-n*2)??S;
        shot('legion-dash',p,point(p.x+p.vx,p.y+p.vy),23,'wisp',{homing:.16,r:18});
      }
      if(B&&n<2)for(let i=0;i<3;i++)shot('swarm',around(i*2+n,6),P,14,'wisp',{delay:12-10*n,homing:.12});
      if(!A&&!B){
        if(!n)for(let i=0;i<3;i++)shot('fuse-shadow',around(i,3),C,6,'wisp',{life:23,homing:0});
        if(n===3)shot('giant',C,e,60,'wisp',{homing:.16,r:39,knockback:230});
      }
      break;
    case 'crystal':
      if(A&&!n){
        ctx.shield(16,78);
        for(let i=0;i<4;i++)line('backflow',edge(i),P,13,15,{life:19,delay:11});
      }
      if(B&&!n)for(let i=0;i<6;i++)shot('shard-storm',C,radial(C,i*TAU/6,90),14,'reflector',{homing:.1,bounces:2});
      if(!A&&!B&&n<4){
        for(const x of [n*w/8,w-n*w/8])line('crush-gate',point(x,0),point(x,h),18,21,{life:14,knockback:130});
      }
      break;
    case 'beam':
      if(A&&!n)lance('star-core',S,P,26,74,{life:26,delay:7,knockback:232});
      if(B&&n<5){
        const y=(n+.5)*h/5;
        line('horizon',point(0,y),point(w,y),27,24,{life:24,delay:3,interval:18});
      }
      if(!A&&!B)shot('light-rain',point((n*79)%w,0),e,16,'pulse',{pierce:true,r:13,homing:.12});
      break;
    case 'prism':
      if(A){
        for(const i of [[-3,-2,-1],[0],[1,2,3]][n]??[])
          shot('spectrum',S,radial(S,theta+i*.23,160),16,'shard',{r:15,life:36,homing:.09});
      }else if(B){
        if(!n)for(let i=0;i<4;i++)shot('converge',edge(i),P,6,'shard',{homing:0,life:27});
        if(n===3)burst('white-star',P,109,48,{knockback:216});
      }else{
        for(let i=n;i<7;i+=6)line('chroma-cage',around(i,7,67),around(i+1,7,67),14,16,{slow:22,life:34});
      }
      break;
    case 'gravity':
      if(A){
        if(!n)burst('singularity',C,143,6,{life:34,pull:24,delay:0});
        if(n===4)burst('implosion',C,98,60,{knockback:-182});
      }else if(B&&!n)burst('supernova',b,147,57,{pull:-21,knockback:295,life:24,interval:21});
      else if(!A&&!B)shot('cluster-fall',around(n,6,116),around(n+2,6,36),15,'satellite',{r:14,bounces:2,homing:.105});
      break;
    case 'hourglass':
      if(A&&!n){
        const last=cast.wounds.length?cast.wounds:[S];
        for(const p of last)line('return-time',p,e,16,Math.min(65,62/last.length+(p.damage??0)*.2),{life:18,delay:5});
      }
      if(B)for(const i of [n,n+6])burst('clock-echo',around(i,12,43),34,11,{part:'gear',delay:2,life:12});
      if(!A&&!B)for(const i of [n,n+6])line('rewind',around(i,12,135),P,12,10,{delay:6,life:13,slow:18});
      break;
    case 'crimson':
      if(A){
        if(!n)burst('solar-core',P,115,7,{pull:18,delay:0,life:29});
        if(n===3)burst('sunburst',P,102,68,{knockback:242,delay:2});
      }else if(B){
        if(n<3)line('eclipse',edge(n*2),edge(n*2+1),28,26,{life:26,interval:17});
        if(n===4)line('corona',point(0,e.y),point(w,e.y),18,19);
      }else if(n%2===0){
        lance('phoenix-flight',b,e,25,29,{life:16,knockback:153});dash(b,e);
      }
      break;
    case 'mace':
      if(A&&n===0)for(let i=0;i<4;i++)shot('wall-crush',edge(i),P,20,'head',{r:26,homing:0,knockback:175});
      else if(B&&!n)for(let i=0;i<2;i++)burst('titan-mace',b,29,23,{part:'head',orbit:66,angle:i*Math.PI,spin:.15,life:98,interval:22,knockback:201});
      else if(!A&&!B){
        if(n===0)shot('sky-hammer',edge(2),P,35,'head',{r:28,life:28});
        if(n===2)burst('quake',P,99,37,{knockback:250,slow:28});
        if(n===4)line('fissure',edge(0,e),edge(1,e),13,16);
      }
      break;
    case 'cue_master':
      if(A){
        if(n<4)line('four-cushion',edge(n),edge(n+1),9,9,{delay:1,life:10});
        if(n===4)shot('gold-cue',edge(0),e,53,'cue_ball',{r:19,bounces:4,homing:.22});
      }else if(B&&n<5){
        for(let j=0;j<3;j++)shot('break',b,radial(b,towards(b,e)+(3*n+j-7)*.107,120),10,'cue_ball',{r:9,bounces:1,life:18,delay:1});
      }else if(!A&&!B&&!n)shot('final-cue',S,P,72,'cue_ball',{r:23,homing:.16,pierce:true,bounces:2,life:90,knockback:268});
      break;
    case 'scrap_mech':
      if(A&&n<4)shot('airborne',point(n*w/4+24,0),e,23,'armor',{r:17,homing:.13});
      if(B){
        if(!n)for(let i=0;i<3;i++)shot('assemble',around(i,3),b,8,'armor',{life:22,homing:0});
        if(n===3){ctx.shield(12,65);dash(b,e);burst('colossus',b,78,55,{follow:true,life:26,knockback:247});}
      }
      if(!A&&!B){
        if(n===0)for(let i=0;i<4;i++)shot('eject',b,radial(b,i*TAU/4,100),12,'armor',{homing:.04,bounces:1});
        if(n===2){dash(b,e);lance('orbital-break',b,e,29,46,{life:18});}
      }
      break;
  }
}

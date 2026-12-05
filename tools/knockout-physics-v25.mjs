import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {BALL_CATALOG} from '../packages/content/balls.js';
// Disclosed physical fixture: two legal normal-HP balls, periodic skills held,
// real orbit contact, real impulse integration and wall collision. No hit is
// injected and the 100/200/350ms coordinates are unrounded engine values.
const engine=await import('../packages/sim/arena.js');
const previous=process.argv[2]?await import(pathToFileURL(resolve(process.argv[2],'packages/sim/arena.js'))):null;
function measure(api,variant,{wall=false,combatTuning}={}){
 const build=(classId,id)=>{const f=BALL_CATALOG.find(f=>f.classId===classId&&f.level===14);return {...f,id,name:classId,ballId:f.id};};
 const a=api.createArena([build('mace','mace'),build('cannon','target')],{seed:25017,combatTuning}),[b,q]=a.balls;
 for(const p of [b,q]){p.cl.speed=0;p.vx=p.vy=p.kx=p.ky=0;p.y=p.py=109;p.next=99999;}
 b.x=b.px=wall?210:80;q.x=q.px=wall?255:125;b.angle=-b.cl.spin;b.previousAngle=b.angle;
 const start={x:q.x,y:q.y},initial={sourceBallId:b.ballId,targetBallId:q.ballId,radius:b.r,atk:b.atk,hp:q.hp,baseSpeed:q.cl.speed,mass:q.cl.mass};let primary=null;const positions=[],wallHits=[];
 for(let i=0;i<23;i++){api.stepArena(a);for(const e of a.tickEvents){if(e.type==='hit'&&e.kind==='mace'&&!primary)primary={tick:e.tick,root:e.rootAttackId,impulse:e.impulse,damage:e.damage,nx:e.nx,ny:e.ny};if(e.type==='hit'&&e.kind==='wallslam')wallHits.push({...e});}
  if(primary&&[6,12,21].includes(a.tick-primary.tick))positions.push({ms:(a.tick-primary.tick)*1000/60,x:q.x,y:q.y,displacement:Math.hypot(q.x-start.x,q.y-start.y),speed:Math.hypot(q.vx+q.kx,q.vy+q.ky)});
 }
 return {variant,wall,initial,primary,positions,wallHits:wallHits.map(e=>({tick:e.tick,root:e.rootAttackId,source:e.sourceId,damage:e.damage,x:e.x,y:e.y,nx:e.nx,ny:e.ny,wallContact:e.wallContact})),effectiveDamage:b.damage};
}
const rows=[];for(const wall of [false,true]){if(previous)rows.push(measure(previous,'v2.4',{wall}));rows.push(measure(engine,'v2.5 heavyScale1 isolated control',{wall,combatTuning:{heavyScale:1}}),measure(engine,'v2.5 default',{wall}));}
console.log(JSON.stringify({kind:'prepared-real-contact',seed:25017,naturalFrequencyClaim:false,rows},null,2));

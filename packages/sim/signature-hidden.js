import {SIGNATURE_PROFILES} from '../content/classes.js';

// Baselines are not cards. They stay available after a level drop even
// when the build has no active augments. All work uses the arena clock.
export function hiddenBase(classId){
  if(Object.hasOwn(SIGNATURE_PROFILES,classId))
    return {classId,id:'v3:'+classId+':base:a',effectType:'base',level:2};
}
const clamp=(value,max)=>Math.max(0,Math.min(max,value));
function stretch(ctx,events){
  const {tick:t,self:b,enemy:e,state,width,height}=ctx;
  // Walls compress the coil. An actual hit, not a warning or a timeout,
  // releases it. Both blows are charged against the same attack budget.
  if(events.some(v=>v.kind==='wall'))state.compression=Math.min(2,(state.compression??0)+1);
  const hand=state.hand;
  if(hand&&hand.contactTick===t-1){
    ctx.select(ctx.pick,hand.root);
    state.prevKnuckle=state.knuckle;
    state.knuckle={x:hand.contactX,y:hand.contactY,tick:t};
    const force=82+20*hand.layers;
    ctx.impulse(b,-Math.cos(hand.angle)*force,-Math.sin(hand.angle)*force);
    ctx.cue('snap-back',{x:hand.contactX,y:hand.contactY,count:hand.layers+1});
    ctx.spawn({kind:'piston-burst',part:'burst',x:hand.contactX,y:hand.contactY,angle:hand.angle,
      r:18+hand.layers*7,damage:1.8+hand.layers*.55,knockback:100,delay:6,life:7});
    state.hand=null;
  }else if(hand&&t>=hand.expires){
    // A miss breaks the consecutive-contact condition for Lv.15 A.
    state.hand=state.knuckle=state.prevKnuckle=null;
  }
  if(t<b.next||Math.hypot(e.x-b.x,e.y-b.y)>b.cl.range)return;
  const a=Math.atan2(e.y-b.y,e.x-b.x),layers=state.compression??0;
  const x2=clamp(b.x+Math.cos(a)*b.cl.range,width),y2=clamp(b.y+Math.sin(a)*b.cl.range,height);
  const o=ctx.spawn({kind:'piston',part:'fist',x2,y2,r:10+2*layers,damage:3+b.level*.1,
    knockback:72,delay:6,life:5});
  if(!o)return;
  o.layers=layers;
  state.hand=o;state.compression=0;b.next=t+b.cl.cooldown;
}
function spacing(ctx){
  const {tick:t,self:b,enemy:e,state,width,height}=ctx;
  if(state.ward?.contactTick===t-1){
    state.intercept={x:state.ward.contactX,y:state.ward.contactY,tick:t};
    state.ward=null;
  }
  if(t<b.next)return;
  // A short segment, centred on the projected path and locked at cast.
  // A lateral dodge escapes the same capsule seen in the warning.
  if(!state.wardNext){
    const x=clamp(e.x+e.vx*.13,width),y=clamp(e.y+e.vy*.13,height);
    const heading=Math.atan2(e.vy,e.vx),dx=Math.cos(heading)*24,dy=Math.sin(heading)*24;
    if(!ctx.spawn({kind:'blue-fold',part:'pull',x:clamp(x-dx,width),y:clamp(y-dy,height),
      x2:clamp(x+dx,width),y2:clamp(y+dy,height),r:10,pull:13,damage:3.2+b.level*.08,
      knockback:-50,delay:10,life:14}))return;
    state.fold={x,y,tick:t};
  }else{
    state.ward=ctx.spawn({kind:'gap-ward',part:'barrier',barrier:true,r:43,damage:2,
      delay:5,life:26,follow:true,knockback:36,pierce:true});
    if(!state.ward)return;
    // Release is a timed attack in the same root, not evidence of a block.
    ctx.spawn({kind:'gap-release',part:'push',r:67,damage:3+b.level*.13,delay:17,life:10,
      follow:true,knockback:137});
  }
  state.wardNext=!state.wardNext;b.next=t+b.cl.cooldown;
}
export function runHiddenBase(ctx,events){
  if(ctx.self.classId==='gomu_pirate')stretch(ctx,events);
  else if(ctx.self.classId==='muhahan')spacing(ctx);
}

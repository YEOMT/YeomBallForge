import {deniesMotion} from './unstoppable-v393.js';
import {NEW_PROFILES} from '../content/new-profiles.js';
import {VAMPIRE_MATCH_HEAL_CAP,CURRENT_MIN_TURN_RADIANS} from '../content/evolution.js';
import {interactionAllowed,reflectOwnership} from './hero-contracts.js';
import {ordinaryDomainFieldHit,domainFieldValue} from './domain-restoration.js';
import {applyDomainAwareSlow,assignDomainBodyValue} from './domain-control.js';
const ids=new Set(NEW_PROFILES.map(p=>p.id));
const TAU=Math.PI*2;
const sq=(x,y)=>x*x+y*y;
const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const direct=h=>h.reasonTags?.includes('direct');
export const COPYABLE_ATTACKS=Object.freeze({ring:'cleave',mace:'cleave',thorn:'cleave',trinity:'cleave',saw:'cleave',greatsword:'cleave',elastic:'cleave',blade:'crescent',frost:'coldwave',fracture:'coldwave',cannon:'bolt',sniper:'bolt'});
function heal(a,b,amount,c,kind,attackId){let value=Math.max(0,Math.min(amount,b.maxHp-b.hp));const drain=b.classId==='vampire'&&['lifesteal','mythic-lifesteal','domain-lifesteal'].includes(kind);if(drain)value=Math.min(value,Math.max(0,b.maxHp*VAMPIRE_MATCH_HEAL_CAP-(b.state.lifestealTotal??0)));if(!value)return;if(drain)b.state.lifestealTotal=(b.state.lifestealTotal??0)+value;b.hp+=value;c.emit(a,'heal',kind,b,b,b.x,b.y,{healing:value,rootAttackId:attackId,domainId:kind==='domain-lifesteal'?b.domainState?.id:undefined});}
function turnBetween(x,y,nx,ny){return Math.hypot(x,y)>1e-6&&Math.hypot(nx,ny)>1e-6?Math.abs(Math.atan2(x*ny-y*nx,x*nx+y*ny)):0;}
function target(a,b,c){return ['returner','reactor','sniper','captor'].includes(b.classId)?c.aimTarget(a,b):c.nearby(a,b,Infinity,b,1)[0];}
function aimAt(b,t){return Math.atan2(t.y-b.y,t.x-b.x);}
// Solve a bounded linear intercept at the instant a fixed warning is drawn.
// Subsequent movement is never re-aimed; changing direction remains a counter.
function interceptAim(origin,target,speed,delay=0){
  const vx=target.vx??0,vy=target.vy??0,dx=target.x+vx*delay-origin.x,dy=target.y+vy*delay-origin.y;
  const aa=vx*vx+vy*vy-speed*speed,bb=2*(dx*vx+dy*vy),cc=dx*dx+dy*dy,disc=bb*bb-4*aa*cc;
  let flight=0;if(disc>=0&&Math.abs(aa)>1e-6){const roots=[(-bb-Math.sqrt(disc))/(2*aa),(-bb+Math.sqrt(disc))/(2*aa)].filter(t=>t>=0);flight=roots.length?Math.min(...roots):0;}else if(Math.abs(bb)>1e-6)flight=Math.max(0,-cc/bb);
  return Math.atan2(dy+vy*Math.min(.6,flight),dx+vx*Math.min(.6,flight));
}
function ray(a,b,angle,range,width,power,kind,c,extra={}){
  const dx=Math.cos(angle),dy=Math.sin(angle);
  for(const t of c.nearby(a,b,range+30,b,4)){
    const x=t.x-b.x,y=t.y-b.y,along=x*dx+y*dy;
    if(along>=0&&along<=range&&Math.abs(x*dy-y*dx)<=t.r+width)c.hit(a,b,t,kind,power,b,extra);
  }
  c.emit(a,'skill',kind,b,null,b.x,b.y,{endX:b.x+dx*range,endY:b.y+dy*range,angle,r:width});
}
function arc(a,b,angle,range,halfAngle,power,kind,c,extra={}){
  for(const t of c.nearby(a,b,range,b,4))if(Math.abs(angleDelta(aimAt(b,t),angle))<=halfAngle)c.hit(a,b,t,kind,power,b,extra);
  c.emit(a,'skill',kind,b,null,b.x,b.y,{angle,r:range,halfAngle});
}
function warning(a,b,kind,c,props){c.emit(a,'skill',kind,b,null,b.x,b.y,props);}
export function newTimer(a,b,c){
  const s=b.state,t=a.tick,cl=b.cl,id=b.classId;
  if(!ids.has(id))return false;
  if(id==='decoy'&&s.mirrorReturns){
    for(const q of s.mirrorReturns)if(t>=q.at){c.shoot(a,b,'mirror-return',q.angle,{origin:q,power:cl.power,shotSpeed:cl.counterSpeed??360,shotLife:38,shotR:5,maxTargets:1,summon:true,rootAttackId:q.root,projectile:{awakeningId:q.awakeningId,awakeningRoot:q.awakeningRoot,budgetIds:q.budgetIds,domainBase:q.domainBase}});}
    s.mirrorReturns=s.mirrorReturns.filter(q=>t<q.at);
  }
  if(id==='returner'&&s.away&&!a.objects.some(o=>o.owner===b&&o.returnShield&&!o.cancelled)){s.away=false;b.next=Math.max(b.next,t+60);c.emit(a,'skill','shield-lost',b,null,b.x,b.y,{duration:60});}
  if(s.queued){for(const q of s.queued){if(q.at<=t&&q.target.alive)c.hit(a,b,q.target,q.kind,q.power,b,{reactive:true,attackId:q.root});}s.queued=s.queued.filter(q=>q.at>t);}
  if(id==='rewind'&&t%15===0){s.history??=[];s.history.push({x:b.x,y:b.y,hp:b.hp});if(s.history.length>9)s.history.shift();}
  if(id==='captor'){
    s.held??=[];
    for(const o of [...a.objects])if(!o.field&&o.owner!==b&&interactionAllowed('captureOrbit',o)&&!o.returning&&s.held.length<2&&sq(o.x-b.x,o.y-b.y)<48**2){
      a.objects.splice(a.objects.indexOf(o),1);o.cancelled=true;s.held.push({power:Math.min(1.2,o.power),kind:o.kind,rootAttackId:o.rootAttackId??o.id,creatorId:o.creatorId??o.owner.id,causalRootId:o.causalRootId??o.rootAttackId??o.id,budgetIds:[...(o.budgetIds??[])]});
      s.releaseAt??=t+60;c.emit(a,'block','capture',b,o.owner,o.x,o.y,{blocked:0,captured:true,rootAttackId:o.rootAttackId??o.id});
    }
    if(s.held.length&&t>=s.releaseAt){c.action(a,b,'captured');const enemy=target(a,b,c);if(enemy)s.held.forEach((o,i)=>c.shoot(a,b,'captured',aimAt(b,enemy)+(i-.5)*.15,{power:o.power*.75,shotSpeed:280,shotLife:65,reflected:1,rootAttackId:o.rootAttackId,projectile:{creatorId:o.creatorId,damageOwnerId:b.id,causalRootId:o.causalRootId,budgetIds:o.budgetIds,lineageDepth:1}}));s.held=[];s.releaseAt=null;}
  }
  if(id==='saw'&&(s.lastContact??-999)<t-60)s.heat=0;
  if(t<b.next)return true;
  const enemy=target(a,b,c);
  switch(id){
    case 'returner':
      if(s.away){b.next=t+8;break;}
      if(enemy){c.action(a,b,'returnshield');c.shoot(a,b,'returnshield',aimAt(b,enemy),{power:cl.power,shotSpeed:cl.shotSpeed,shotLife:180,shotR:9,maxTargets:2,projectile:{returnShield:true,returning:false,turnAt:t+35}});s.away=true;}
      b.next=t+cl.cooldown;break;
    case 'pendulum': {
      if(s.swing){b.next=t+8;break;}
      const edges=[{x:0,y:b.y,d:b.x},{x:a.width,y:b.y,d:a.width-b.x},{x:b.x,y:0,d:b.y},{x:b.x,y:a.height,d:a.height-b.y}].sort((x,y)=>x.d-y.d);
      const anchor=edges[0];s.swing={x:anchor.x,y:anchor.y,r:Math.max(b.r+2,anchor.d),angle:Math.atan2(b.y-anchor.y,b.x-anchor.x),until:t+48};
      c.emit(a,'skill','tether-swing',b,null,b.x,b.y,{fromX:anchor.x,fromY:anchor.y,duration:48});b.next=t+cl.cooldown;break;
    }
    case 'reactor':
      if((s.coolUntil??0)>t){b.next=s.coolUntil;break;}
      if(!s.aiming){s.aiming=true;b.aim=enemy?aimAt(b,enemy):b.heading;b.next=t+cl.windup;warning(a,b,'salvocharge',c,{angle:b.aim});}
      else{c.action(a,b,'salvo');for(const angle of [-.24,0,.24])c.shoot(a,b,'missile',b.aim+angle*c.combatScale(b,'spread'),{power:cl.power,shotSpeed:cl.shotSpeed,shotLife:65,maxTargets:1});b.kx-=Math.cos(b.aim)*c.evolutionEffect(b,'recoil',90);b.ky-=Math.sin(b.aim)*c.evolutionEffect(b,'recoil',90);c.emit(a,'skill','salvo-fired',b,null,b.x,b.y);s.aiming=false;s.heat=(s.heat??0)+1;if(s.heat>=3){s.coolUntil=t+180;s.heat=0;b.cl.speed=120;c.emit(a,'skill','overheat',b,null,b.x,b.y,{duration:180});}else b.cl.speed=172;b.next=s.coolUntil>t?s.coolUntil:t+cl.cooldown;}
      break;
    case 'captor':b.next=t+10;break;
    case 'rewind':
      if(!s.used&&s.history?.length>3&&s.history[0].hp-b.hp>=b.maxHp*.18){c.action(a,b,'rewind');const old=s.history[0],fromX=b.x,fromY=b.y;s.used=true;b.x=c.clamp(old.x,a.inset+b.r,a.width-a.inset-b.r);b.y=c.clamp(old.y,a.inset+b.r,a.height-a.inset-b.r);b.px=b.x;b.py=b.y;b.teleportedAt=t;heal(a,b,Math.min(b.maxHp*.12*c.combatScale(b,'rewindRestore'),(old.hp-b.hp)*.5),c,'rewind');c.emit(a,'skill','rewind',b,null,b.x,b.y,{fromX,fromY});}
      b.next=t+15;break;
    case 'mason': {
      let x=c.clamp(b.x+(b.vx>0?65:-65),40,a.width-40),y=c.clamp(b.y,45,a.height-45);
      if(a.balls.some(p=>p.alive&&Math.abs(p.x-x)<p.r+8&&Math.abs(p.y-y)<48)){b.next=t+20;break;}
      c.action(a,b,'wallsegment');c.spawn(a,b,'wallsegment',{x,y:y-35,x2:x,y2:y+35,r:3,armAt:t+20,expires:t+185,warning:true},true);b.next=t+cl.cooldown;break;
    }
    case 'morph':
      s.form=((s.form??-1)+1)%3;c.action(a,b,'morph');s.gapUntil=t+18;b.cl.speed=[218,160,145][s.form]*(s.form===0?c.combatScale(b,'formSpeed'):1);b.cl.bodyPower=[1.1,.7,.85][s.form];
      if(s.form===1&&enemy)c.shoot(a,b,'morphshot',aimAt(b,enemy),{power:.9,shotSpeed:280,shotLife:65});
      c.emit(a,'skill','morph',b,null,b.x,b.y,{form:s.form,nextForm:(s.form+1)%3});b.next=t+cl.cooldown;break;
    case 'titan':
      s.large=!s.large;b.r=(s.large?19:9)*(b.baseRadius??17)/13;b.cl.mass=s.large?1.7:.65;b.cl.speed=s.large?135:215;b.cl.bodyPower=s.large?1.4:.7;c.action(a,b,'resize');if(s.large)assignDomainBodyValue(a,b,'cl','mass',Math.min(2,1.7*c.combatScale(b,'bodyMass')),Math.min(2,1.7*(b.evolution?.effects?.bodyMass??1)));
      b.x=c.clamp(b.x,a.inset+b.r,a.width-a.inset-b.r);b.y=c.clamp(b.y,a.inset+b.r,a.height-a.inset-b.r);
      c.emit(a,'skill','resize',b,null,b.x,b.y,{r:b.r,large:s.large});b.next=t+cl.cooldown;break;
    case 'phoenix':b.next=t+cl.cooldown;break;
    case 'thermal':
      if(!s.sweeping){s.sweeping=true;s.sweep=0;s.sweepRoot=`${a.id}:${b.id}:${t}:thermal`;b.aim=(enemy?aimAt(b,enemy):b.heading)-.35;b.next=t+cl.windup;warning(a,b,'thermalcharge',c,{angle:b.aim+.35,r:cl.range});}
      else {c.action(a,b,'thermal');ray(a,b,b.aim,cl.range,8*c.combatScale(b,'beamR')*(b.trait?.id==='pulse_focus'?b.trait.params.width:1),cl.power,'thermal',c,{attackId:s.sweepRoot});b.aim+=.175;if(++s.sweep>=5){s.sweeping=false;b.next=t+cl.cooldown;}else b.next=t+12;}
      break;
    case 'curse':if(enemy&&Math.hypot(enemy.x-b.x,enemy.y-b.y)<85)c.hit(a,b,enemy,'curse-touch',cl.power,b);b.next=t+cl.cooldown;break;
    case 'cards':
      s.card=((s.card??-1)+1)%3;c.action(a,b,'card');
      if(s.card===0)s.guardUntil=t+Math.round(100*c.combatScale(b,'cardDuration'));
      if(s.card===1&&enemy)c.shoot(a,b,'cardshot',aimAt(b,enemy),{power:.9,shotSpeed:285,shotLife:65});
      if(s.card===2&&enemy&&Math.hypot(enemy.x-b.x,enemy.y-b.y)<105)c.hit(a,b,enemy,'cardbind',.45,b,{slowTicks:Math.round(75*c.combatScale(b,'cardDuration')),slowFactor:.7});
      c.emit(a,'skill','card',b,null,b.x,b.y,{card:s.card,nextCard:(s.card+1)%3,acted:s.card===0||!!enemy&&(s.card===1||Math.hypot(enemy.x-b.x,enemy.y-b.y)<105)});b.next=t+cl.cooldown;break;
    case 'saw':b.next=t+10;break;
    case 'sniper':
      if(!s.aiming){s.aiming=true;b.aim=enemy?Math.atan2(enemy.y+(enemy.vy??0)*.22-b.y,enemy.x+(enemy.vx??0)*.22-b.x):b.heading;b.next=t+cl.windup;warning(a,b,'snipercharge',c,{angle:b.aim,r:350});}
      else{c.action(a,b,'snipe');c.shoot(a,b,'snipe',b.aim,{power:cl.power,shotSpeed:cl.shotSpeed,shotLife:45,shotR:4,maxTargets:2});b.kx-=Math.cos(b.aim)*c.evolutionEffect(b,'recoil',70);b.ky-=Math.sin(b.aim)*c.evolutionEffect(b,'recoil',70);s.aiming=false;b.next=t+cl.cooldown;}
      break;
    case 'trail':
      if(s.point){c.action(a,b,'lighttrail');c.spawn(a,b,'lighttrail',{x:s.point.x,y:s.point.y,x2:b.x,y2:b.y,r:2,expires:t+70,power:cl.power,hit:new Set()},true);}
      s.point={x:b.x,y:b.y};b.next=t+cl.cooldown;break;
    case 'mimic':
      if(enemy){s.copied=COPYABLE_ATTACKS[enemy.classId]??null;
        if(!s.copied){c.emit(a,'skill','copy-unavailable',b,enemy,b.x,b.y);c.shoot(a,b,'memory-bolt',aimAt(b,enemy),{power:cl.fallbackPower??.55,shotSpeed:245,shotLife:45,shotR:5,maxTargets:1});b.next=t+cl.cooldown;break;}
        c.action(a,b,'copy');if(s.copied==='cleave')arc(a,b,aimAt(b,enemy),75*c.combatScale(b,'copyRange')*c.combatScale(b,'range'),1.3,.75,'copy-cleave',c,{push:70});
        else if(s.copied==='coldwave')c.pulse(a,b,'copy-cold',b,70*c.combatScale(b,'copyRange')*c.combatScale(b,'range'),.4,3,0,false);
        else c.shoot(a,b,s.copied==='crescent'?'copy-crescent':'copybolt',interceptAim(b,enemy,300),{power:cl.power,shotSpeed:300,shotLife:60,shotR:s.copied==='crescent'?8:5,maxTargets:2});
        if(s.copied==='coldwave')for(const p of c.nearby(a,b,70*c.combatScale(b,'copyRange')*c.combatScale(b,'range'),b,3))applyDomainAwareSlow(a,p,{ticks:45,factor:.8,replaceFactor:true,source:b});
        c.emit(a,'skill','copy',b,enemy,b.x,b.y,{copied:s.copied});}
      b.next=t+cl.cooldown;break;
    case 'greatsword':
      s.travel=(s.travel??0)+Math.hypot(b.x-(s.lastX??b.x),b.y-(s.lastY??b.y));s.lastX=b.x;s.lastY=b.y;
      if(s.aiming){c.action(a,b,'greatslash');arc(a,b,b.aim,cl.range*c.combatScale(b,'range'),b.trait?.id==='pulse_focus'?b.trait.params.width:1,cl.power,'greatslash',c,{push:180});s.travel=0;s.aiming=false;b.next=t+cl.cooldown;}
      else if(s.travel>=70){s.aiming=true;b.aim=enemy?aimAt(b,enemy):b.heading;b.next=t+cl.windup;warning(a,b,'great-charge',c,{angle:b.aim,r:cl.range});}else b.next=t+4;
      break;
    case 'storm':
      if(enemy){c.action(a,b,'cloudmark');for(let i=0;i<3;i++)c.spawn(a,b,'cloudmark',{x:c.clamp(enemy.x+enemy.vx*(.3+i*.24),18,a.width-18),y:c.clamp(enemy.y+enemy.vy*(.3+i*.24),18,a.height-18),r:28,expires:t+30+i*24,power:cl.power,warning:true,lastMark:i===2},true);}
      b.next=t+cl.cooldown;break;
    case 'current':c.action(a,b,'watercurrent');c.spawn(a,b,'watercurrent',{x:enemy?(b.x+enemy.x)/2:b.x,y:enemy?(b.y+enemy.y)/2:b.y,r:65,angle:enemy?Math.atan2(b.y-enemy.y,b.x-enemy.x):b.heading,expires:t+135},true);b.next=t+cl.cooldown;break;
    case 'decoy': {
      const limit=b.trait?.id==='squad_focus'?b.trait.params.count:2,mine=a.objects.filter(o=>o.owner===b&&o.kind==='decoy');if(mine.length>=limit)a.objects.splice(a.objects.indexOf(mine[0]),1);
      const hp=24*(b.trait?.id==='squad_focus'?b.trait.params.hp:1);
      const theta=enemy?aimAt(b,enemy):b.heading;
      c.action(a,b,'decoy');c.spawn(a,b,'decoy',{x:c.clamp(b.x+Math.cos(theta)*35,a.inset+12,a.width-a.inset-12),y:c.clamp(b.y+Math.sin(theta)*35,a.inset+12,a.height-a.inset-12),r:12,hp,maxHp:hp,expires:t+150},true);b.next=t+cl.cooldown;break;
    }
    case 'mycelium':c.action(a,b,'mycelium');c.spawn(a,b,'mycelium',{x:b.x,y:b.y,r:5,expires:t+230},true);b.next=t+cl.cooldown;break;
    case 'vampire':b.next=t+cl.cooldown;break;
    case 'fracture':if(enemy&&Math.hypot(enemy.x-b.x,enemy.y-b.y)<cl.range)c.hit(a,b,enemy,'frost-touch',cl.power,b,{slowTicks:70,slowFactor:.75});b.next=t+cl.cooldown;break;
    case 'combo':if(enemy&&Math.hypot(enemy.x-b.x,enemy.y-b.y)<cl.range)c.hit(a,b,enemy,'jab',cl.power,b);b.next=t+cl.cooldown;break;
  }
  return true;
}
export function newMove(a,b,c){
  const s=b.state;
  if(s.swing){const p=s.swing;if(a.tick>=p.until){c.action(a,b,'swing-release');c.emit(a,'skill','swing-release',b,null,b.x,b.y);b.vx=-Math.sin(p.angle)*280*c.combatScale(b,'releaseSpeed');b.vy=Math.cos(p.angle)*280*c.combatScale(b,'releaseSpeed');b.dashUntil=a.tick+24;assignDomainBodyValue(a,b,'cl','dashSpeed',280*c.combatScale(b,'releaseSpeed'),280*(b.evolution?.effects?.releaseSpeed??1));s.swing=null;return false;}
    p.angle+=.035;b.x=c.clamp(p.x+Math.cos(p.angle)*p.r,a.inset+b.r,a.width-a.inset-b.r);b.y=c.clamp(p.y+Math.sin(p.angle)*p.r,a.inset+b.r,a.height-a.inset-b.r);b.vx=-Math.sin(p.angle)*172;b.vy=Math.cos(p.angle)*172;return true;}
  return false;
}
export function newContact(a,b,other,c){
  if(b.classId==='pendulum'&&b.dashUntil>=a.tick){c.hit(a,b,other,'swingdash',b.cl.power,b,{push:120});return true;}
  if(b.classId==='morph'&&(b.state.gapUntil??0)>a.tick){c.hit(a,b,other,'morph-gap',b.cl.bodyPower*.5,b);return true;}
  return false;
}
export function newDefend(a,h,damage,c){
  const b=h.target,s=b.state,id=b.classId;let fraction=0;
  if(h.reactive)return null;
  if(id==='returner'){
    if(s.away)return damage;
    return null; // Original directional guard applies while the shield is held.
  }
  if(id==='morph'&&s.form===2&&(s.gapUntil??0)<a.tick)fraction=.25;
  if(id==='cards'&&(s.guardUntil??-1)>=a.tick)fraction=.32;
  if(fraction&&a.tick-b.blockedAt>=35){if(b.trait?.id==='guard_riposte')fraction*=b.trait.params.block;b.blockedAt=a.tick;fraction=Math.min(.55,fraction*c.combatScale(b,'guard'));const blocked=damage*fraction;b.blocked+=blocked;c.emit(a,'block',id,b,h.source,h.x,h.y,{blocked,rootAttackId:h.attackId});c.tacticBlock(a,b,h,blocked,c.emit);return damage-blocked;}
  return null;
}
export function newAfterHit(a,h,amount,c){
  const b=h.source;if(!b||amount<=0||!direct(h))return;const s=b.state,t=a.tick,target=h.target;
  s.seen??=[];if(s.seen.includes(h.attackId))return;s.seen.push(h.attackId);if(s.seen.length>64)s.seen.shift();
  if(b.classId==='saw'&&h.kind==='saw'){
    if(t-(s.lastContact??-999)>60)s.heat=0;s.lastContact=t;s.heat=(s.heat??0)+1;
    if(s.heat>=6){s.overheatUntil=t+100;s.heat=0;c.emit(a,'skill','saw-overheat',b,null,b.x,b.y,{duration:100});}
  }
  if(b.classId==='vampire'&&['body','ragebody'].includes(h.kind)&&t-(s.healAt??-999)>=60){s.healAt=t;c.action(a,b,'lifesteal');a.healing??=[];a.healing.push({ball:b,amount:Math.min(amount*.3*c.combatScale(b,'heal'),b.maxHp*c.evolutionEffect(b,'healCap',.035)),kind:'lifesteal'});}
  if(['curse','fracture','combo'].includes(b.classId)){
    // The delayed curse will receive burning at its own application tick.
    // Bank the effective hit without its already-applied burning factor so a
    // post-30s mark cannot multiply burning again through the derived release.
    const stored=b.classId==='curse'?amount/(h.burningMultiplier??1):amount;
    const same=s.targetId===target.id&&t-(s.markAt??-999)<180;s.targetId=target.id;s.marks=same?(s.marks??0)+1:1;s.markAt=t;s.stored=same?(s.stored??0)+stored:stored;
    const max=b.classId==='combo'?4:3;
    if(s.marks>=max){s.queued??=[];s.queued.push({at:t+(b.classId==='curse'?30:1),target,kind:{curse:'curse-release',fracture:'ice-shatter',combo:'combo-finish'}[b.classId],power:b.classId==='curse'?Math.min(1.3,s.stored/b.atk*.35):b.classId==='fracture'?.8:1.2,root:h.attackId});s.marks=0;s.stored=0;c.emit(a,'skill','marks-release',b,target,target.x,target.y,{rootAttackId:h.attackId});}
  }
}
function segmentHit(o,p,r=0){const dx=o.x2-o.x,dy=o.y2-o.y,l=dx*dx+dy*dy;const t=l?Math.max(0,Math.min(1,((p.x-o.x)*dx+(p.y-o.y)*dy)/l)):0;return sq(p.x-o.x-dx*t,p.y-o.y-dy*t)<(p.r+r)**2;}
function fieldLine(a,o,target){
  if(!o.domainBase&&!o.domainOriginal)return o;
  return {x:domainFieldValue(a,o,target,'x',o.x),y:domainFieldValue(a,o,target,'y',o.y),x2:domainFieldValue(a,o,target,'x2',o.x2),y2:domainFieldValue(a,o,target,'y2',o.y2)};
}
function mirrorReturn(a,o,enemy,c){
  if(o.returnQueued||!enemy?.alive)return;o.returnQueued=true;const b=o.owner,t=a.tick;
  b.state.mirrorReturns??=[];if(b.state.mirrorReturns.length>=2)return;
  const base=o.domainBase??o.domainOriginal;
  const q={x:o.x,y:o.y,r:5,angle:interceptAim(o,enemy,b.cl.counterSpeed??360,(b.cl.counterDelay??18)/60),at:t+(b.cl.counterDelay??18),root:o.rootAttackId??o.id,awakeningId:o.awakeningId,awakeningRoot:o.awakeningRoot,budgetIds:o.budgetIds,domainBase:base?{r:5,power:b.cl.power,push:0,maxTargets:1,budgetIds:[...(base.budgetIds??[])],awakeningId:base.awakeningId,awakeningRoot:base.awakeningRoot}:undefined};b.state.mirrorReturns.push(q);
  c.emit(a,'skill','mirror-return-charge',b,enemy,o.x,o.y,{angle:q.angle,endX:o.x+Math.cos(q.angle)*228,endY:o.y+Math.sin(q.angle)*228,duration:b.cl.counterDelay??18,rootAttackId:q.root});
}
export function newField(a,o,live,expired,c){
  if(!o.field||!['wallsegment','lighttrail','cloudmark','watercurrent','decoy','mycelium','phoenixfire'].includes(o.kind))return false;
  const b=o.owner,t=a.tick;
  if(!b.alive||t>=o.expires){
    if(o.kind==='cloudmark'&&b.alive)c.pulse(a,b,'lightningstrike',o,o.r,o.power,3,65);
    expired.add(o);return true;
  }
  if(o.kind==='wallsegment'){
    o.warning=t<o.armAt;if(o.warning)return true;
    for(const p of live){const geometry=fieldLine(a,o,p);if(segmentHit(geometry,p,3)&&Math.abs(p.x-geometry.x)<p.r+4){if(!deniesMotion(a,p,b,'wallsegment')){const left=p.px<geometry.x;p.x=geometry.x+(left?-1:1)*(p.r+4);p.vx=(left?-1:1)*Math.abs(p.vx);p.kx=(left?-1:1)*Math.abs(p.kx);c.emit(a,'skill','wall-deflect',b,p,p.x,p.y,{rootAttackId:o.id});}
      o.struck??=new Set();if(p!==b&&!o.struck.has(p.id)){o.struck.add(p.id);c.hit(a,b,p,'wall-rebound',b.cl.power,geometry,{reactive:true,field:true,push:65,attackId:o.rootAttackId??o.id,awakeningId:o.awakeningId,awakeningRoot:o.awakeningRoot,evolutionId:o.evolutionId,...ordinaryDomainFieldHit(o,{shape:'line',...geometry,r:4},b.cl.power,65)});}}}
    for(const shot of a.objects)if(!shot.field&&interactionAllowed('wall',shot)&&segmentHit(fieldLine(a,o,shot),{...shot,r:shot.r??4},3)&&shot.lastWall!==o.id){const original=shot.owner;shot.vx*=-1;shot.lastWall=o.id;if(original!==b&&interactionAllowed('reflect',shot)&&!shot.returnShield){if(a.objects.filter(p=>!p.field&&p.owner===b&&!p.cancelled).length>=6){shot.cancelled=true;expired.add(shot);}else if(reflectOwnership(shot,b))shot.hit.clear();}c.emit(a,'skill','wall-deflect',b,original,shot.x,shot.y,{rootAttackId:shot.rootAttackId??shot.id,reflected:shot.reflected,creatorId:shot.creatorId,damageOwnerId:shot.damageOwnerId});}
  }
  if(o.kind==='lighttrail')for(const p of live)if(p!==b&&!o.hit.has(p.id)&&segmentHit(fieldLine(a,o,p),p,2)){o.hit.add(p.id);c.hit(a,b,p,'trail-cross',domainFieldValue(a,o,p,'power',o.power),o,{reactive:true,slowTicks:40,slowFactor:.82,attackId:o.rootAttackId??o.id,awakeningId:o.awakeningId,awakeningRoot:o.awakeningRoot,evolutionId:o.evolutionId,...ordinaryDomainFieldHit(o,{shape:'line',x:o.x,y:o.y,x2:o.x2,y2:o.y2,r:2,slowTicks:40,slowFactor:.82},o.power,0)});}
  if(o.kind==='watercurrent'){
    const dx=Math.cos(o.angle),dy=Math.sin(o.angle);
    for(const q of o.releases??[])if(t>=q.at&&!q.done){q.done=true;const p=a.index.get(q.targetId);if(p?.alive&&sq(p.x-o.x,p.y-o.y)<domainFieldValue(a,o,p,'r',o.r)**2)c.hit(a,b,p,'current-release',b.cl.power,o,{reactive:true,field:true,push:70,attackId:o.rootAttackId??o.id,awakeningId:o.awakeningId,awakeningRoot:o.awakeningRoot,evolutionId:o.evolutionId,...ordinaryDomainFieldHit(o,o.r,b.cl.power,70)});}
    for(const p of live)if(p!==b&&sq(p.x-o.x,p.y-o.y)<domainFieldValue(a,o,p,'r',o.r)**2){if(deniesMotion(a,p,b,'current'))continue;const vx=p.vx+p.kx,vy=p.vy+p.ky,impulse=4*domainFieldValue(a,o,p,'currentPower',domainFieldValue(a,o,p,'forceScale',1))/p.cl.mass;p.kx+=dx*impulse;p.ky+=dy*impulse;const turnAngle=turnBetween(vx,vy,p.vx+p.kx,p.vy+p.ky);if(p.state.currentField!==o.id&&turnAngle>=CURRENT_MIN_TURN_RADIANS){p.state.currentField=o.id;c.emit(a,'skill','current-bend',b,p,p.x,p.y,{rootAttackId:o.id,impulse,turnAngle});o.releases??=[];if(o.releases.length<3&&!o.releases.some(q=>q.targetId===p.id)){o.releases.push({targetId:p.id,at:t+(b.cl.releaseDelay??18),done:false});c.emit(a,'skill','current-release-charge',b,p,o.x,o.y,{r:domainFieldValue(a,o,p,'r',o.r),duration:b.cl.releaseDelay??18,rootAttackId:o.rootAttackId??o.id});}}}
    for(const shot of a.objects)if(!shot.field&&sq(shot.x-o.x,shot.y-o.y)<domainFieldValue(a,o,shot,'r',o.r)**2){const vx=shot.vx,vy=shot.vy,impulse=3*domainFieldValue(a,o,shot,'currentPower',domainFieldValue(a,o,shot,'forceScale',1));shot.vx+=dx*impulse;shot.vy+=dy*impulse;const turnAngle=turnBetween(vx,vy,shot.vx,shot.vy);if(shot.currentField!==o.id&&turnAngle>=CURRENT_MIN_TURN_RADIANS){shot.currentField=o.id;c.emit(a,'skill','current-bend',b,shot.owner,shot.x,shot.y,{rootAttackId:shot.rootAttackId??shot.id,impulse,turnAngle});}}
  }
  if(o.kind==='decoy'){
    for(const shot of [...a.objects])if(o.hp>0&&!shot.field&&!shot.cancelled&&shot.owner!==b&&c.swept(shot.x,shot.y,shot.x+shot.vx/60,shot.y+shot.vy/60,{...o,px:o.x,py:o.y},o.r+shot.r)){
      const damage=Math.min(o.hp,shot.owner.atk*shot.power);o.hp-=damage;expired.add(shot);shot.cancelled=true;c.emit(a,'block','decoy',b,shot.owner,o.x,o.y,{blocked:damage,rootAttackId:shot.rootAttackId??shot.id});if(damage>0)mirrorReturn(a,o,shot.owner,c);
    }
    for(const p of live)if(o.hp>0&&p!==b&&sq(p.x-o.x,p.y-o.y)<(p.r+o.r)**2&&t-(o.contactAt??-999)>30){const blocked=Math.min(o.hp,p.atk*.7);o.contactAt=t;o.hp-=blocked;if(!deniesMotion(a,p,b,'decoy')){p.vx*=-1;p.vy*=-1;}if(blocked>0){c.emit(a,'block','decoy',b,p,o.x,o.y,{blocked,rootAttackId:`${o.id}:body:${p.id}:${t}`,interceptedKind:'body'});mirrorReturn(a,o,p,c);}}
    if(o.hp<=0){expired.add(o);c.emit(a,'skill','decoy-break',b,null,o.x,o.y);}
  }
  if(o.kind==='mycelium'){
    const nodes=a.objects.filter(n=>n.owner===b&&n.kind==='mycelium');const i=nodes.indexOf(o),next=nodes[i+1];
    const baseline=o.domainBase||o.domainOriginal?{...o.domainOriginal,...o.domainBase}:o;
    if(next){o.x2=next.x;o.y2=next.y;for(const p of live)if(p!==b&&segmentHit(fieldLine(a,o,p),p,2)&&t-(p.state.webAt??-999)>60){p.state.webAt=t;const power=b.cl.power+domainFieldValue(a,o,p,'webPulse',0);c.hit(a,b,p,'web-cross',power,o,{reactive:true,slowTicks:Math.round(50*domainFieldValue(a,o,p,'slowScale',1)),slowFactor:.65,attackId:o.rootAttackId??o.id,awakeningId:o.awakeningId,awakeningRoot:o.awakeningRoot,evolutionId:o.evolutionId,...ordinaryDomainFieldHit(o,{shape:'line',x:o.x,y:o.y,x2:o.x2,y2:o.y2,r:2,slowTicks:Math.round(50*(baseline.slowScale??1)),slowFactor:.65},b.cl.power+(baseline.webPulse??0),0)});}}else{o.x2=undefined;o.y2=undefined;}
  }
  if(o.kind==='phoenixfire'&&t-(o.pulseAt??-999)>=30){o.pulseAt=t;c.pulse(a,b,'phoenixfire',o,o.r,.35,3,0,true);}
  return true;
}
export function newProjectile(a,o,live,expired,c){
  if(!o.returnShield)return false;const b=o.owner,t=a.tick;
  if(!b.alive){expired.add(o);return true;}
  if(t>=o.turnAt)o.returning=true;
  if(o.returning){let [nx,ny]=c.unit(b.x-o.x,b.y-o.y);if(o.domainReturnUntil>=t&&o.domainReturnAngle!=null){nx=Math.cos(o.domainReturnAngle);ny=Math.sin(o.domainReturnAngle);}o.vx=nx*(o.returnSpeed??330*(o.returnSpeedScale??1));o.vy=ny*(o.returnSpeed??330*(o.returnSpeedScale??1));if(sq(b.x-o.x,b.y-o.y)<(b.r+o.r+5)**2){expired.add(o);b.state.away=false;b.next=t+Math.ceil(70*(b.trait?.id==='quick_return'?b.trait.params.cooldown:1));c.emit(a,'skill','shield-return',b,null,b.x,b.y,{reflected:!!o.wallReflected,rootAttackId:o.rootAttackId??o.id});return true;}}
  let x=o.x+o.vx/60,y=o.y+o.vy/60;
  if(x<o.r||x>a.width-o.r){o.vx*=-1;o.returning=true;o.wallReflected=true;x=c.clamp(x,o.r,a.width-o.r);}
  if(y<o.r||y>a.height-o.r){o.vy*=-1;o.returning=true;o.wallReflected=true;y=c.clamp(y,o.r,a.height-o.r);}
  for(const p of live)if(p!==b&&!o.hit.has(p.id)&&c.swept(o.x,o.y,x,y,p,p.r+o.r)){o.hit.add(p.id);c.hit(a,b,p,'returnshield',o.power,o,{projectile:o,attackId:o.rootAttackId??o.id,push:55});}
  o.x=x;o.y=y;if(t>=o.expires){expired.add(o);b.state.away=false;b.next=t+60;}return true;
}
export function newLethal(a,b,c){if(b.classId!=='phoenix'||b.state.revived)return false;c.action(a,b,'reform');b.state.revived=true;b.hp=b.maxHp*.16;c.emit(a,'heal','phoenix',b,b,b.x,b.y,{healing:b.hp});c.spawn(a,b,'phoenixfire',{r:48,expires:a.tick+90},true);c.emit(a,'skill','reform',b,null,b.x,b.y,{remaining:0});return true;}
export function flushHealing(a,c){for(const h of a.healing??[])if(h.ball.hp>0)heal(a,h.ball,h.amount,c,h.kind,h.attackId);a.healing=[];}
export function newResource(a,b){const s=b.state;
  const resource=(name,value,max,ready=false)=>({name,value,max,ready});
  switch(b.classId){
    case 'mace':return resource('벽 강타',s.wallCharge??0,3,(s.wallCharge??0)>=3);
    case 'tide':return resource('방어 반격',b.charge,2,b.charge>=2);
    case 'trinity':return resource('검격',b.combo,3,b.combo===2);
    case 'beam':case 'bolt':case 'ninja':return resource('차지',b.charge,1,!!b.charge);
    case 'frost':return resource('냉기 파동',Math.max(0,Math.min(b.cl.cooldown,(b.cl.cooldown-(b.next-a.tick)))),b.cl.cooldown,b.next<=a.tick);
    case 'summoner':return resource('사역마',a.objects.filter(o=>o.owner===b&&o.kind==='familiar').length,b.trait?.id==='squad_focus'?b.trait.params.count:2,b.next<=a.tick);
    case 'star':return resource('흡수',b.charge,1,!!b.charge);
    case 'berserk':return resource('투지',Math.round(b.rage),100,b.rage>=30);
    case 'vampire':return resource('흡혈 여력',Math.max(0,Math.round(b.maxHp*VAMPIRE_MATCH_HEAL_CAP-(s.lifestealTotal??0))),Math.round(b.maxHp*VAMPIRE_MATCH_HEAL_CAP),false);
    case 'reactor':return resource((s.coolUntil??0)>a.tick?'냉각':'열',s.heat??0,3,(s.coolUntil??0)<=a.tick);
    case 'saw':return resource((s.overheatUntil??0)>a.tick?'톱 냉각':'접촉 열',s.heat??0,6,false);
    case 'captor':return resource('포획',s.held?.length??0,2,!!s.held?.length);
    case 'returner':return resource(s.away?'방패 비행':'방패 준비',s.away?0:1,1,!s.away);
    case 'rewind':return resource('되감기',s.used?0:1,1,!s.used);
    case 'phoenix':return resource('재형성',s.revived?0:1,1,!s.revived);
    case 'morph':return resource(['질주','사격','방어'][s.form??0],(s.form??0)+1,3,false);
    case 'cards':return resource('다음 '+['방어','탄환','구속'][((s.card??-1)+1)%3],((s.card??-1)+1)%3+1,3,false);
    case 'titan':return resource(s.large?'거인':'축소',s.large?2:1,2,false);
    case 'curse':case 'fracture':case 'combo':return resource('표식',s.marks??0,b.classId==='combo'?4:3,false);
    case 'greatsword':return resource('이동 축력',Math.min(70,Math.round(s.travel??0)),70,!!s.aiming);
    case 'thermal':case 'sniper':return resource('조준',s.aiming||s.sweeping?1:0,1,!!(s.aiming||s.sweeping));
    default:return null;
  }
}

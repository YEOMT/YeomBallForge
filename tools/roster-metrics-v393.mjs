// Extend the frozen v3.9.2 observer without replacing any production hook.
import {play as simulate,totals as common,addTo as combine} from './roster-metrics-v392.mjs';

const columns=`armorTicks armorStarts armorEnds armorExpired armorCutShort armorEventStarts armorEventEnds armorWithoutAction incomingHitCount armorDamage acceptedEnemyKick
 rejectedEnemyKick deniedControl motorHeadingDeltaByEnemy armorCollisions armorDual armorWalls
 armorImpulse armorEnergy armorMultiTick armorHitsOnBodies armorBodyDamage armoredGames
 deniedGrab deniedFlinch deniedRecoil deniedSlow deniedGravity deniedFreeze deniedSpace deniedOther
 armorImpulseTicks armorWallGames armorKillGames armorHitGames armorPathLength armorCornerTicks bodyContactHits multiHitTicks allContactDamage
 earlyKO koTicks preContactKO deaths abilityKills dotDamage burnDamage totalHeal
 ultimateHitCasts ultimateMiss ultimateDamage ultimateHitGames waits
 attempts pays impactDamage taichiStores taichiFull railSlides railLaunches railRams
 punchReady grabDenied brawlerFists brawlerLast`.split(/\s+/);
const peaks=['peakEnergy','peakMotorDelta','peakArmorTicks'];
const zero=Object.fromEntries([...columns,...peaks].map(k=>[k,0]));
export const totals=()=>Object.assign(common(),zero);
export function addTo(acc,s){
  combine(acc,s);
  for(const k of columns)acc[k]+=s[k];
  for(const k of peaks)acc[k]=Math.max(acc[k],s[k]);
}
const start=new Set(['brawler-start','punch-contact','taichi-release','rail-launch']);
const impact=new Set(['brawler-fist','punch-contact','taichi-counter','rail-ram']);
const assert=(v,label)=>{if(!v)throw Error(label);};

function observer(b,s){
  return {b,s,casts:0,hit:new Set(),roots:new Set(),hits:new Set(),windows:new Set(),slides:new Set(),publicWindow:null,
    closed:-1,active:null,lastIncoming:-1,multi:-1,lastHit:-1,repeat:-1,x:b.x,y:b.y};
}
function observeArmor(t,a,kind,d){
  const {s,b}=t;
  switch(kind){
    case 'start':
      assert(b.level>=19&&!t.active&&d.root&&!t.windows.has(d.root),'invalid/repeated armor');
      assert(d.fromTick===a.tick&&(d.untilTick==null||d.untilTick>d.fromTick),'invalid begin tick');
      t.active=d.root;
      t.windows.add(d.root);s.armorStarts++;break;
    case 'end':
      assert(t.active===d.root&&d.endTick===a.tick,'unpaired armor end');
      assert(d.untilTick==null||a.tick<=d.untilTick,'late expiry');
      t.active=null;s.armorEnds++;
      if(d.untilTick!=null&&a.tick===d.untilTick)s.armorExpired++;
      else if(d.untilTick!=null)s.armorCutShort++;
      // An interval that expires at the start of the tick is exclusive.
      // Closing early on impact or finishing the match counts that tick.
      if(d.untilTick==null||a.tick<d.untilTick)t.closed=a.tick;
      s.peakArmorTicks=Math.max(s.peakArmorTicks,a.tick-Math.max(1,d.fromTick)+(t.closed===a.tick?1:0));
      break;
    case 'incoming':
      if(t.lastIncoming===a.tick&&t.multi!==a.tick){s.armorMultiTick++;t.multi=a.tick;}
      t.lastIncoming=a.tick;s.incomingHitCount++;s.armorDamage+=d.damage;
      if(d.kind==='body'){s.armorHitsOnBodies++;s.armorBodyDamage+=d.damage;}
      break;
    case 'rejectedEnemyKick':s.rejectedEnemyKick++;break;
    case 'acceptedEnemyKick':s.acceptedEnemyKick++;break;
    case 'denied':
      s.deniedControl++;
      switch(d.kind){
        case 'flinch':s.deniedFlinch++;break;
        case 'recoil':s.deniedRecoil++;break;
        case 'grab':s.deniedGrab++;break;
        case 'active-slow':case 'slow':s.deniedSlow++;break;
        case 'gravity':case 'gravity-core':s.deniedGravity++;break;
        case 'active-control':
          if(b.heroControl?.family==='grab')s.deniedGrab++;
          else if(b.heroControl?.family==='time')s.deniedFreeze++;
          else s.deniedOther++;
          break;
        case 'freeze':case 'time':s.deniedFreeze++;break;
        case 'blue-fold':case 'space':case 'barrier':case 'teleport':s.deniedSpace++;break;
        default:s.deniedOther++;
      }
      break;
    case 'motorHeadingDeltaByEnemy':
      s.motorHeadingDeltaByEnemy+=d.delta;s.peakMotorDelta=Math.max(s.peakMotorDelta,d.delta);break;
    case 'wall':s.armorWalls++;break;
    case 'collision':
      assert(Number.isFinite(d.impulse+d.energy),'nonfinite collision');
      s.armorCollisions++;s.armorImpulse+=d.impulse;s.armorEnergy+=d.energy;
      s.armorImpulseTicks+=Number(d.impulse>0);s.armorDual+=Number(d.dual);s.peakEnergy=Math.max(s.peakEnergy,d.energy);break;
  }
}
function observeEvents(t,e){
  const {s}=t,{type,kind:k,tick,damage:d,rootAttackId:root}=e;
  if(type==='armor'){
    if(k==='armor-start'){
      assert(!t.publicWindow&&t.windows.has(root)&&e.fromTick===tick,'invalid public armor start');
      t.publicWindow=root;s.armorEventStarts++;
    }else if(k==='armor-end'){
      assert(t.publicWindow===root&&e.untilTick===tick,'invalid public armor end');
      t.publicWindow=null;s.armorEventEnds++;
    }
  }
  if(type==='signature'&&k==='transcend')t.casts++;
  if(type==='skill'){
    if(start.has(k)){
      assert(root&&!t.roots.has(root),'duplicate action origin');
      t.roots.add(root);s.attempts++;
    }
    if(k==='taichi-store'){s.taichiStores++;if(e.q===1)s.taichiFull++;}
    if(k==='punch-ready')s.punchReady++;
    if(k==='rail-slide'){s.railSlides++;t.slides.add(root);}
    if(k==='rail-launch')s.railLaunches++;
    if(k==='grab-cancel'&&e.cancelReason==='super-armor')s.grabDenied++;
  }
  if(type==='heal')s.totalHeal+=e.healing??e.healAmount??0;
  if(type==='ko'&&e.lethalKind&&e.lethalKind!=='body')s.abilityKills++;
  if(type!=='hit'||!(d>0))return;
  if(t.lastHit===tick&&t.repeat!==tick){s.multiHitTicks++;t.repeat=tick;}
  t.lastHit=tick;
  if(e.bodyContact){s.bodyContactHits++;s.allContactDamage+=d;}
  if(['poison','burn','residualheat'].includes(k))s.dotDamage+=d;
  if(e.burningMultiplier>1)s.burnDamage+=d;
  if(impact.has(k)){
    t.hits.add(root);s.impactDamage+=d;
    if(k==='rail-ram')s.railRams++;
    if(k==='brawler-fist'){s.brawlerFists++;if(e.final)s.brawlerLast++;}
  }
  if(e.abilityId?.includes(':20:')){
    // Each scheduled cast owns its six waves. Adapters can use different
    // IDs for the warning and launch, so count paid release intervals.
    if(t.casts)t.hit.add(t.casts);
    s.ultimateDamage+=d;
  }
}
export function play(a,stepArena,stats,timer,kinds,hash){
  const sides=a.balls.map((b,i)=>observer(b,stats[i]));
  a.traceArmor=(b,k,d)=>{
    if(hash)hash.update(JSON.stringify([a.tick,b.id,k,d]));
    observeArmor(sides[+b.id],a,k,d);
  };
  const pure=sides.find(t=>t.b.classId==='sig_pure_basic'&&t.b.level===19);
  for(const t of sides)if(t.b.armor)a.traceArmor(t.b,'start',t.b.armor);
  simulate(a,arena=>{
    stepArena(arena);
    for(const t of sides){
      const {b,s}=t;
      if(b.armor||t.closed===a.tick){
        s.armorTicks++;
        s.armorPathLength+=Math.hypot(b.x-t.x,b.y-t.y);
        const margin=b.r+2;
        if(Math.min(b.x,a.width-b.x)<=margin&&Math.min(b.y,a.height-b.y)<=margin)s.armorCornerTicks++;
        if(!b.alive)s.armorKillGames=1;
      }
      t.x=b.x;t.y=b.y;
    }
    if(a.tickEvents.length){
      if(hash)hash.update(JSON.stringify(a.tickEvents));
      for(const e of a.tickEvents)if(e.sourceId!=null)observeEvents(sides[+e.sourceId],e);
    }
  },stats,timer,kinds);
  if(hash)hash.update(JSON.stringify([a.tick,a.outcome,a.balls.map(b=>[b.hp,b.x,b.y])]));
  const ko=a.balls.some(b=>b.hp===0);
  if(pure)assert(pure.s.armorTicks===a.tick,'permanent armor gap');
  for(const {s,b,hit,roots,hits,casts,windows,slides,publicWindow} of sides){
    if(b.classId!=='sig_pure_basic'){
      assert(!publicWindow&&s.armorEventStarts===s.armorEventEnds&&s.armorStarts===s.armorEventStarts,
        'authority vs armor timeline');
      for(const id of windows)if(!roots.has(id)&&!slides.has(id))s.armorWithoutAction++;
    }
    assert(s.armorStarts===s.armorEnds&&!b.armor,'unclosed window');
    s.pays=hits.size;
    for(const id of hits)assert(roots.has(id),'damage without action root');
    s.ultimateHitCasts=hit.size;s.ultimateMiss=casts-hit.size;
    s.ultimateHitGames=Number(hit.size>0);
    s.waits=s.ultimateWarnings-casts;
    s.armoredGames=Number(s.armorStarts>0);s.armorWallGames=Number(s.armorWalls>0);
    s.armorHitGames=Number(s.incomingHitCount>0);
    s.deaths=Number(b.hp===0);s.koTicks=ko?a.tick:0;
    s.earlyKO=Number(ko&&a.tick<=60&&a.balls.some(o=>o.hp>0));
    s.preContactKO=Number(ko&&a.impact.last===0);
    assert(!s.acceptedEnemyKick&&s.motorHeadingDeltaByEnemy===0,'enemy motion accepted');
    assert(s.armorTicks<=a.tick&&s.armorTicks>=0,'invalid ticks');
    assert(Number.isFinite(s.totalHeal+s.armorDamage+s.armorEnergy),'invalid observer');
  }
}

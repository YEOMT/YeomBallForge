import {domainContains} from '../content/domain-geometry.js';
// Fixed geometry is captured from a real action, not from a later homing target.
// Families share intersection primitives; each profile selects its own causal
// points and grade transition. No new rolls, rewards, damage multiplier or life.
const line=(a,b,r)=>({x:a.x,y:a.y,x2:b.x,y2:b.y,r});
const direction=(p,angle,length)=>({x:p.x+Math.cos(angle)*length,y:p.y+Math.sin(angle)*length});
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
export function profileDomainSignal(a,b,e,c){
  const d=b.domainState;
  if(d.status!=='active')return;
  if(b.classId==='cards'&&e.type==='skill'&&e.kind==='card'&&e.acted)d.cardCycle=(d.cardCycle??0)+1;
  if(b.classId==='vampire'&&d.grade>=19){
    if(e.type==='heal'&&e.healing>0&&['lifesteal','domain-lifesteal'].includes(e.kind)&&(d.bloodWidthUses??0)<3&&!(a.tick<d.bloodWidthUntil)){d.bloodWidthReadyAt=a.tick+18;d.bloodWidthUntil=a.tick+180;c.emit(a,'domain-action',d.id,b,null,b.x,b.y,{domainId:d.id,action:'warning',shape:'ring',r:b.r+6,innerR:b.r,rootAttackId:e.rootAttackId,duration:18});}
    if(e.type==='hit'&&['body','ragebody'].includes(e.kind)&&e.damage>0&&!e.domainId&&d.bloodWidthReadyAt<=a.tick)d.bloodWidthUntil=0;
  }
}
export function profileDomainObject(a,o,c){
  const b=o.owner,d=b?.domainState;
  if(d?.status==='active'&&b.classId==='trickster'&&o.kind==='hero-anvil'&&!o.awakeningId){
    o.domainOriginal??={r:o.r,budgetIds:[...(o.budgetIds??[])],awakeningId:o.awakeningId};
    o.r=o.domainOriginal.r+4;
    if(!o.domainAnvilWarning){o.domainAnvilWarning=true;c.emit(a,'domain-action',d.id,b,null,o.x,o.y,{domainId:d.id,action:'warning',shape:'circle',r:o.r,rootAttackId:o.rootAttackId,duration:Math.max(1,o.readyAt-a.tick)});}
  }
  if(d?.status==='active'&&b.classId==='bubble_crafter'&&o.kind==='hero-bubble'&&!o.awakeningId&&!o.domainBubbleTurn){
    d.bubbleLanes=(d.bubbleLanes??0)+1;const turn=d.bubbleLanes%2?.24:-.24,speed=Math.hypot(o.vx,o.vy),theta=Math.atan2(o.vy,o.vx)+turn;
    o.vx=Math.cos(theta)*speed;o.vy=Math.sin(theta)*speed;o.domainBubbleTurn=true;
    c.emit(a,'domain-motion','bubble-block-lane',b,null,o.x,o.y,{domainId:d.id,objectId:o.id,rootAttackId:o.rootAttackId,angle:theta});
  }
  if(!d||d.grade<19||d.status!=='active'||o.domainStoredTurn||!['star','captor'].includes(b.classId)||!['starcounter','captured'].includes(o.kind)||!(o.reflected>0))return;
  // Only a real stored/returned projectile gets the fixed alternate lane.
  // The weak no-storage shot is unchanged; no extra object or extra root.
  d.storedReturns=(d.storedReturns??0)+1;const turn=d.storedReturns%2?.12:-.12,speed=Math.hypot(o.vx,o.vy),theta=Math.atan2(o.vy,o.vx)+turn;
  o.domainStoredTurn=true;o.vx=Math.cos(theta)*speed;o.vy=Math.sin(theta)*speed;
  c.emit(a,'domain-motion','stored-return-lane',b,null,o.x,o.y,{domainId:d.id,objectId:o.id,rootAttackId:o.rootAttackId,angle:theta});
}
export function profileDomainShape(a,b,e,shape){
  const d=b.domainState,id=b.classId,advanced=d.grade>=19&&(id!=='cards'||d.cardCycle>=3),point={x:e.x??b.x,y:e.y??b.y},previous=d.previousContact,enemy=a.index.get(e.targetId),angle=shape.angle;
  const owned=kind=>a.objects.filter(o=>o.owner===b&&o.kind===kind&&!o.cancelled&&(o.hp==null||o.hp>0)&&o.expires>a.tick);
  const copyLine=(from,to,r=shape.r)=>Object.assign(shape,{shape:'line',...line(from,to,r),innerR:0,lineR:r});
  const cross=(center,theta,length,r)=>{const p=direction(center,theta,length),q=direction(center,theta,-length);shape.segments??=[line({x:shape.x,y:shape.y},{x:shape.x2,y:shape.y2},shape.r)];shape.segments.push(line(p,q,r));shape.segments=shape.segments.slice(0,2);};
  switch(id){
    case 'crimson':{const start=d.travelHistory?.find(p=>a.tick-p.tick<=24)??{x:b.px,y:b.py};copyLine(start,point,6);if(advanced)cross(point,angle+Math.PI/2,19,4);break;}
    case 'ring':case 'trinity':case 'saw':{
      const center={x:b.x,y:b.y},orbit=b.cl.orbit??38,weaponAngle=e.weaponAngle??b.angle,first=direction(center,weaponAngle-.28,orbit),last=direction(center,weaponAngle+.28,orbit);copyLine(first,last,id==='saw'?5:6);
      if(advanced){const opposite=id==='trinity'?2*Math.PI/3:Math.PI;const end=direction(center,weaponAngle+opposite,orbit);shape.segments=[line(first,last,shape.r),line(last,end,shape.r*.75)];}break;
    }
    case 'tide':if(advanced){shape.r=13;shape.lineR=13;shape.x2=shape.x+Math.cos(angle)*90;shape.y2=shape.y+Math.sin(angle)*90;}break;
    case 'magnet':{const electrode={x:clamp(b.domainState.anchor.x+(d.actions%2?35:-35),a.inset+8,a.width-a.inset-8),y:b.domainState.anchor.y};copyLine(point,electrode,4);if(advanced&&previous)shape.segments=[line(point,electrode,4),line(electrode,previous,4)];break;}
    case 'thorn':{
      if(advanced&&enemy){const entry=[...enemy.dots.entries()].find(([,dot])=>dot.owner===b&&dot.kind==='poison'&&dot.stacks>=2);if(entry){copyLine(point,direction(point,Math.atan2(enemy.vy,enemy.vx),42),7);shape.consumedPoison=1;}}break;
    }
    case 'seed':case 'mycelium':{const nodes=owned(id==='seed'?'seed':'mycelium').sort((p,q)=>p.born-q.born);if(nodes.length>=2)copyLine(nodes[0],nodes[1],4);if(advanced&&nodes.length>=3)shape.segments=[line(nodes[0],nodes[1],4),line(nodes[1],nodes[2],4)];else if(advanced&&nodes.length===2){shape.r=6;shape.lineR=6;}break;}
    case 'hourglass':if(enemy){shape.x=enemy.x;shape.y=enemy.y;shape.r=25;if(advanced){shape.shape='sector';shape.angle=Math.atan2(enemy.y-point.y,enemy.x-point.x);shape.halfAngle=.7;shape.r=43;}}break;
    case 'frost':case 'fracture':copyLine(point,direction(point,angle,40),9);if(advanced)cross(point,angle+Math.PI/2,24,5);break;
    case 'portal':{
      const from={x:e.fromX,y:e.fromY},to={x:e.x,y:e.y};if(!Number.isFinite(from.x)||!Number.isFinite(from.y))break;
      const theta=Math.atan2(to.y-from.y,to.x-from.x),anchor=domainContains(a.domain,b,to)?to:from;
      const local=(center,length,r,axis)=>line(direction(center,axis,-length),direction(center,axis,length),r);
      Object.assign(shape,{shape:'line',x:anchor.x,y:anchor.y,segments:[local(from,18,5,theta+Math.PI/2),local(to,advanced?40:34,advanced?8:5,theta)]});break;
    }
    case 'idol':shape.x=b.x;shape.y=b.y;shape.r=58;shape.innerR=35;if(advanced&&b.beat===0){shape.r=72;shape.innerR=46;}break;
    case 'star':case 'captor':if(advanced)copyLine(point,direction(point,angle+(d.actions%2?-.22:.22),105),5);break;
    case 'berserk':if(advanced){shape.angle=angle+.3;shape.halfAngle=.4;}break;
    case 'rewind':{const history=b.state.history??[];const mark=history[0];if(mark){shape.x=mark.x;shape.y=mark.y;}if(advanced){shape.shape='ring';shape.innerR=18;shape.r=43;}break;}
    case 'mason':if(advanced){const returned=enemy?Math.atan2(enemy.y-point.y,enemy.x-point.x):angle;copyLine(point,direction(point,returned,70),5);shape.returnShot=true;}break;
    case 'morph':{
      const form=b.state.form;if(form===0)copyLine(point,direction(point,angle,advanced?70:50),5);else if(form===1){shape.shape='sector';shape.halfAngle=advanced?.85:.55;shape.r=48;}else{shape.shape='ring';shape.innerR=advanced?18:26;shape.r=38;shape.defensive=true;}break;
    }
    case 'phoenix':if(advanced&&previous){copyLine(previous,point,7);shape.segments=[line(previous,point,7),line(point,direction(point,angle+Math.PI/2,28),5)];}break;
    case 'thermal':if(advanced){copyLine(point,direction(point,angle,90),6);cross(point,angle+.28,34,4);}break;
    case 'curse':shape.shape='circle';shape.r=22;if(advanced){shape.shape='sector';shape.angle=enemy?Math.atan2(enemy.vy,enemy.vx):angle;shape.halfAngle=.5;shape.r=43;}break;
    case 'cards':{const card=b.state.card;shape.card=card;if(card===0){shape.shape='ring';shape.r=advanced?42:34;shape.innerR=22;shape.defensive=true;}else if(card===1)copyLine(point,direction(point,angle+(advanced?.18:0),72),6);else{shape.shape='circle';shape.r=advanced?28:23;shape.bind=true;}break;}
    case 'sniper':if(advanced){copyLine(point,direction(point,angle,170),3);}break;
    case 'trail':{const from=b.state.point??previous??{x:b.px,y:b.py};copyLine(from,point,4);if(advanced&&previous)shape.segments=[line(from,point,4),line(point,previous,4)];break;}
    case 'mimic':if(e.kind==='copy-cold'){shape.shape='ring';shape.r=advanced?42:34;shape.innerR=20;}else if(e.kind==='copy-cleave'){shape.shape='sector';shape.halfAngle=advanced?.8:.55;}else copyLine(point,direction(point,angle,advanced?92:70),5);break;
    case 'greatsword':if(advanced){shape.x=point.x;shape.y=point.y;shape.angle=angle+.35;shape.halfAngle=.36;shape.r=44;}break;
    case 'storm':if(advanced){const marks=owned('cloudmark');const last=marks.sort((p,q)=>q.expires-p.expires)[0];if(last){shape.x=last.x;shape.y=last.y;shape.r=35;}}break;
    case 'current':if(advanced){shape.shape='sector';shape.halfAngle=.45;shape.r=60;shape.angle=angle;}break;
    case 'decoy':{const decoy=owned('decoy')[0];if(decoy){copyLine(advanced?decoy:b,advanced&&enemy?enemy:decoy,5);shape.requiredObjectId=decoy.id;shape.returnShot=advanced;shape.defensive=!advanced;}}break;
    case 'vampire':shape.shape='circle';shape.r=advanced?28:21;shape.healMark=true;shape.earnedHeal=Math.min((e.damage??0)*.12,b.maxHp*.008);break;
    case 'combo':if(advanced){shape.shape='sector';shape.halfAngle=.3;shape.r=48;shape.pushDirection=angle+Math.PI/7;}break;
    case 'spark_alchemist':if(advanced){const powders=owned('hero-powder').filter(o=>o.ignited);const start=powders[0]??previous;if(start)copyLine(start,point,7);}break;
    case 'ember_pact':if(advanced){shape.shape='ring';shape.innerR=22;shape.r=46;}break;
    case 'tai_chi':if(advanced){shape.angle=b.hero.storedAim??angle;copyLine(point,direction(point,shape.angle,74),8);shape.pushDirection=shape.angle;}break;
    case 'bubble_crafter':if(advanced){shape.shape='sector';shape.r=47;shape.halfAngle=.7;shape.angle=angle+Math.PI;}break;
    case 'iceberg_sculptor':if(advanced){const ice=owned('hero-ice').find(p=>p.rootAttackId===e.rootAttackId);const theta=ice&&Math.hypot(ice.vx,ice.vy)>0?Math.atan2(ice.vy,ice.vx):angle;copyLine(point,direction(point,theta,64),10);}break;
    case 'magnet_lord':if(advanced){shape.polarity=d.actions%2?'attract':'repel';shape.angle=angle+(shape.polarity==='repel'?Math.PI:0);}break;
    case 'domino_builder':if(advanced){shape.segments=[line(point,direction(point,angle,42),6),line(direction(point,angle,42),direction(direction(point,angle,42),angle+Math.PI/2,28),6)];}break;
    case 'burrower':if(advanced&&Number.isFinite(b.hero.domainBurrowExitAim)){shape.shape='sector';shape.angle=b.hero.domainBurrowExitAim;shape.halfAngle=.65;shape.r=46;}break;
    case 'flash_draw':if(advanced&&d.kinetics?.flashCurrent)cross(point,angle+Math.PI/2,24,4);break;
    case 'duel_guard':if(advanced)copyLine(point,direction(point,angle+.2,68),4);break;
    case 'crescent_reaper':{const pullAngle=e.nx!=null?Math.atan2(e.ny,e.nx):angle;shape.angle=pullAngle+Math.PI;shape.pushDirection=pullAngle;if(advanced){copyLine(point,b,6);cross(b,pullAngle+Math.PI/2,18,4);}break;}
    case 'infinity_adept':if(advanced){copyLine(point,direction(point,angle,78),9);shape.pushDirection=angle;}break;
    case 'trickster':if(advanced)copyLine(previous??point,direction(point,angle+Math.PI/2,35),8);break;
    case 'thread_puppet':{const puppet=owned('hero-puppet')[0];if(puppet){shape.requiredObjectId=puppet.id;copyLine(b,puppet,4);if(advanced)cross(puppet,angle+Math.PI/2,24,5);}break;}
    case 'one_punch':if(advanced){shape.shape='sector';shape.r=75;shape.halfAngle=.26;shape.pushDirection=angle;}break;
    // Lv19 develops the next actual cue aim after a successful bank hit.
    // Its physical shot is handled in heroes.js, not a second arbitrary line.
    case 'cue_master':break;
    case 'wall_runner':if(advanced&&d.kinetics?.wallCurrent){const corner={x:point.x<a.width/2?a.inset+18:a.width-a.inset-18,y:point.y<a.height/2?a.inset+18:a.height-a.inset-18};shape.segments=[line({x:shape.x,y:shape.y},{x:shape.x2,y:shape.y2},shape.r),line(point,corner,4)];}break;
    case 'balloon_brawler':break; // Lv19 earns the next real inflation in domain-hero-kinetics.
  }
  d.previousContact=point;return shape;
}
export function profileDomainTick(a,b){
  const d=b.domainState;if(d.status!=='active')return;d.travelHistory??=[];d.travelHistory.push({tick:a.tick,x:b.x,y:b.y});if(d.travelHistory.length>30)d.travelHistory.shift();
}

export function profileDomainAccepted(a,b,e,shape){
  if(b.domainState.grade<19)return;
  const angle=shape.angle;
  const recoil={berserk:28,sniper:45,one_punch:40,balloon_brawler:30}[b.classId];
  if(recoil){b.kx-=Math.cos(angle)*recoil;b.ky-=Math.sin(angle)*recoil;}
  if(b.classId==='rewind'){b.kx=0;b.ky=0;}
  if(shape.consumedPoison){const target=a.index.get(e.targetId),entry=[...(target?.dots?.values()??[])].find(d=>d.owner===b&&d.kind==='poison'&&d.stacks>=2);if(entry)entry.stacks--;}
}

import {sanitizeTier} from './effect-tiers.js';
import {themeFor,numberFont,digits,addDamage,readoutTiming} from './clarity-themes.js';

// Presentation recipes consume authoritative event categories only. No combat RNG.
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// Attack ink follows the recorded attacker. Fragments at defeat use the
// defeated body instead. Generic contacts, reflected copies and fields do not
// borrow a special move's signature just because their colours happen to match.
const materials=new Map([
  ['crimson',    'blaze',       'ember',   '#a62518','#ff9f27','flame'],
  ['frost',      'icewave',     'ice',     '#135ba2','#72dafa','ice'],
  ['bolt',       'dash',        'bolt',    '#74530c','#ffd42a','electric'],
  ['mace',       'mace',        'copper',  '#353951','#f0903f','rubble'],
  ['seed',       'bloom',       'petal',   '#19683d','#ff628f','organic'],
  ['blade',      'crescent',    'moon',    '#443881','#b79bff','part'],
  ['portal',     'portalstrike','portal',  '#6f268d','#37daca','void'],
  ['summoner',   'shadow',      'wisp',    '#4d2777','#5ae1b5','echo'],
  ['crystal',    'shard',       'glass',   '#086076','#55deda','glass'],
  ['beam',       'beam',        'pulse',   '#0d749a','#ffd24d','glass'],
  ['cue_master', 'hero-cue',    'cue',     '#202f4b','#f2bb79','ricochet'],
  ['scrap_mech', 'scrap_mech',  'steel',   '#364862','#16ccea','part'],
  ['prism',      'prism',       'prism',   '#5346a1','#26d9da','glass'],
  ['gravity',    'collapse',    'orbit',   '#332562','#945adb','void'],
  ['gomu_pirate','stretch',     'rubber',  '#812e38','#ffcb87','rubber'],
  ['muhahan',    'repel',       'field',   '#2145a1','#6febff','refraction'],
  ['sig_brawler', 'brawler-fist','copper', '#912f1a','#ff9763','jab'],
  ['sig_taichi', 'taichi-counter','glass', '#173f68','#8de9ff','parry'],
  ['sig_rail', 'rail-ram','steel', '#173f4b','#63f9dc','skid'],
  ['sig_bomb', 'bomb-blast','ember', '#632e1c','#ffb151','blast'],
  ['sig_one_punch', 'punch-contact','copper', '#691e46','#ffdd72','haymaker'],
  ['sig_balloon', 'balloon-contact','rubber', '#632341','#ff9fd0','rubber'],
  ["sig_bomb_reborn","bomb311-blast","ember","#612934","#FF8148","blast"],
  ["sig_current","current311-out","glass","#104567","#35CDFF","beam"],
  ["sig_dice","dice311-flurry","copper","#642847","#FFCA79","ricochet"],
  ["sig_mason","mason311-impact","steel","#593521","#FFC970","rubble"],
  ["sig_pendulum","pendulum311-contact","steel","#573716","#FFE36E","swing"],
  ["sig_sporearmor","spore311-dot","leaf","#224631","#A5E872","organic"],
  ['sig_pure_basic','body','steel','#154379','#86D7FF','part'],
  ['sig_golden_spin','steelball-impact','steel','#594310','#F7D256','ricochet'],
  ['sig_vampire','fang-impact','copper','#541634','#FF6487','slash'],
  ['sig_warlord', 'grab-release','steel', '#461e54','#d7b5ff','swing'],
  ['hourglass',  'echo',        'sand',    '#036558','#ffbc34','time'],
].map(([id,kind,chip,ink,accent,cue])=>[id,Object.freeze({kind,chip,ink,accent,cue})]));
export const classMaterial=classId=>materials.get(classId);
export const FEEDBACK_LIMITS=Object.freeze({maxStopMs:90,stopPerSecondMs:120,normalEffects:96,lowEffects:24,sfxVoices:4,sfxNodes:8});
export function effectPriority(e){if(e.finishing)return 6;if(e.contact||e.secondary)return 5;return e.type==='ko'?6:['domain-start','domain-end','domain-partition','domain-finisher-warning','domain-finisher-resolve'].includes(e.type)?5:['awakening-start','awakening-path','domain-warning','domain-action','control-start','control-end','swap','hero-growth'].includes(e.type)||/(charge$|portal-warning)/.test(e.kind)?4:['hit','block','heal','part-hit','part-break'].includes(e.type)?(impactCategory(e)==='dot'?1:(e.damage>0&&e.damage/(e.initialMaxHp||300)>=.08?5:3)):e.type==='shot'||e.type==='wall'?0:2;}
function lowestEffect(effects){let lowest=0;for(let i=1;i<effects.length;i++)if(effectPriority(effects[i])<effectPriority(effects[lowest]))lowest=i;return lowest;}
export function trimEffects(effects,limit){while(effects.length>limit)effects.splice(lowestEffect(effects),1);}
export function retainEffect(effects,event,limit){trimEffects(effects,limit);if(effects.length>=limit){const lowest=lowestEffect(effects);if(effectPriority(effects[lowest])>effectPriority(event))return false;effects.splice(lowest,1);}effects.push(event);return true;}
export function impactCategory(e){
  if(e.kind==='pressure'||['poison','burn','spore311-dot'].includes(e.kind))return 'dot';
  if(e.type==='ko')return 'ko';
  if(e.kind==='wallslam')return 'wallslam';
  if(e.kind==='balloon-contact')return 'pop';
  if(['bomb-blast','bomb311-blast'].includes(e.kind))return 'blast';
  if(['punch-contact','grab-release','rail-ram'].includes(e.kind))return 'heavy';
  if(e.type==='block')return e.kind==='absorb'?'absorb':'guard';
  if(e.type==='wall')return 'bounce';
  if(e.type?.startsWith('domain-'))return 'awakening';
  if(e.type?.startsWith('awakening-'))return 'awakening';
  if(e.type?.startsWith('evo-'))return 'evolution';
  if(e.type==='hero-growth')return 'evolution';
  if(e.type==='part-break')return 'part';
  if(e.type==='control-start'||e.type==='control-end')return 'time';
  if(e.type==='swap')return 'space';
  if(e.impactKind==='dot')return 'dot';
  if(e.impactKind==='wall')return 'wallslam';
  if(e.impactKind==='cut')return 'slash';
  if(e.impactKind==='heavy')return 'heavy';
  if(/hero-(?:fist|sand-hand|anvil|domino|puppet-arm)|one_punch/.test(e.kind))return 'heavy';
  if(/hero-(?:tentacle|spit)|symbiote|gulper/.test(e.kind))return 'organic';
  if(/hero-(?:disc|metal|yoyo)|photon_disc|magnet_lord|volt_yoyo/.test(e.kind))return 'electric';
  if(/hero-(?:reaper|scrap-blade|drill|draw)|flash_draw|crescent_reaper/.test(e.kind))return 'slash';
  if(/hero-(?:bubble|spring)|balloon_brawler/.test(e.kind))return 'pop';
  if(/hero-(?:bomb|powder)|fuse_bomber|spark_alchemist/.test(e.kind))return 'blast';
  if(/hero-(?:needle|time-field)|chronarch/.test(e.kind))return 'time';
  if(/hero-(?:room|space)|room_surgeon|infinity_adept/.test(e.kind))return 'space';
  if(/mirror-return|memory-bolt/.test(e.kind))return 'summon';
  if(/mace|greatsword|combo-finish|stretch|titan/.test(e.kind))return 'heavy';
  if(/trinity|blade|crescent|ring|saw|thorn/.test(e.kind))return 'slash';
  if(/ice|frost|fracture/.test(e.kind))return 'ice';
  if(/arc|bolt|dash|lightning|sniper/.test(e.kind))return 'electric';
  if(/familiar|summon|decoy/.test(e.kind))return 'summon';
  if(/water|tide|surge|current/.test(e.kind))return 'water';
  if(/beam|thermal|cannon|reactor/.test(e.kind))return 'blast';
  if(/absorb|starcounter|captor|portal/.test(e.kind))return 'absorb';
  if(e.impactKind==='summon')return 'summon';
  return e.kind==='body'||e.impactKind==='body'?'body':'skill';
}
export function healthGeometry(x,width,blue,red,mirrored=false){const b=clamp(blue,0,1),r=clamp(Math.max(blue,red),0,1);return {blueX:mirrored?x+width-width*b:x,blueWidth:width*b,redX:mirrored?x+width-width*r:x,redWidth:width*r};}
const RECIPES={body:[12,.6,.08,.06,120],slash:[10,.7,.09,.07,120],heavy:[66,4.5,.27,.22,220],blast:[48,3.3,.23,.18,190],wallslam:[58,3.9,.28,.22,240],guard:[22,1.1,.04,.04,130],bounce:[0,0,.01,.01,80],ice:[0,0,.04,.03,160],electric:[28,1.5,.12,.09,130],water:[25,1.1,.1,.08,180],summon:[18,.5,.07,.05,160],absorb:[15,.4,.05,.05,180],skill:[30,1.6,.12,.09,160],ko:[80,5,.26,.2,240],awakening:[0,0,0,0,240],evolution:[0,0,0,0,180],dot:[0,0,0,0,100],organic:[14,.4,.09,.05,150],pop:[17,.5,.16,.12,150],time:[0,0,.02,.02,180],space:[12,.2,.05,.05,180],part:[0,0,.02,.02,160]};
// Revision 7 separates measured impulse from damage. A burn can finish the
// match, but even a large DoT tick cannot turn into an airborne heavy strike.
const skillCategory=Object.freeze({
  crimson:'blast',frost:'ice',bolt:'electric',mace:'heavy',seed:'organic',blade:'slash',
  portal:'space',summoner:'summon',crystal:'skill',beam:'blast',cue_master:'skill',
  scrap_mech:'heavy',prism:'skill',gravity:'space',hourglass:'time',gomu_pirate:'pop',muhahan:'space'
});
function impactFeedback(e,category,normalized,grade,impulse){
  const readable=e.abilityRevision>=8;
  const body=!!e.contact,paid=body?!!e.contact.paid:e.type==='hit'&&e.damage>0;
  const finishing=!!e.finishing||e.type==='ko';
  const wall=e.type==='wall'||category==='wallslam';
  const slam=category==='wallslam',dry=body&&!paid;
  const secondary=!!e.secondary||slam;
  if(e.kind!=='bomb-blast'&&skillCategory[e.sourceClassId]&&paid&&!body&&!wall&&category!=='dot'&&!e.reflected)
    category=skillCategory[e.sourceClassId];
  const light=e.kind==='brawler-fist'&&!e.final||category==='dot'||e.impulse<0||e.signal?.phase==='impact'&&!e.signal.weight&&!(e.accelerated&&impulse>=100);
  const direct=paid&&!wall&&!light&&impulse>=100;
  const hard=body&&!dry&&normalized>=.6;
  const normal=body&&!dry&&normalized>=.25;
  const emphasis=paid&&!body&&!wall&&!light&&impulse>0&&normalized>=.6;
  const guard=e.type==='block'&&(e.blocked>0||e.captured);
  const tier=sanitizeTier(e.presentationTier);
  const profile=classMaterial(e.kind==='bomb-blast'?'sig_bomb':e.sourceClassId);
  const skill=paid&&!wall&&category!=='dot'&&e.kind!=='body'&&e.kind!=='ragebody';
  const fracture=/fracture|shatter|ice-break/.test(e.kind);
  const material=skill&&(!e.reflected||e.sourceClassId==='crystal')&&
    (profile?.chip!=='ice'||fracture)?profile:null;
  const heavy=hard||direct||emphasis||finishing||slam;
  let stopMs=0,squash=0,priority=0,shake=0;
  if(wall){
    squash=secondary?.07+.04*normalized:.035*normalized;
    if(secondary){stopMs=12;priority=3.9;}
  }else if(direct||emphasis){
    stopMs=Math.round(40+15*normalized);squash=.12+.04*normalized;
    shake=2.8+normalized*1.4;priority=7+normalized;
  }else if(hard){
    stopMs=Math.round(35+15*(normalized-.6)/.4);squash=.1+.1*(normalized-.6);
    shake=1.6+normalized*2.4;priority=6+normalized;
  }else if(normal){
    stopMs=Math.round(12+6*(normalized-.25)/.35);squash=.05+.03*(normalized-.25)/.35;priority=2+normalized;
  }else if(body){
    stopMs=dry?0:3;squash=dry?.018:.03;priority=dry?0:1;
  }else if(paid&&!light){
    stopMs=e.impactStrength>=.25?12:5;squash=category==='slash'?.036:.045+.028*normalized;
    priority=1.5+normalized;
  }else if(guard)priority=1;
  if(finishing){
    stopMs=75;priority=10;shake=4.8;
    if(category!=='dot')squash=Math.min(.18,squash+.04);
  }
  if(readable){
    // Local deformation is visible for several display frames. Keep the
    // measured hit-stop/shake budgets and never promote a DoT into a strike.
    if(wall)squash=secondary?.10+.04*normalized:.045+.025*normalized;
    else if(direct||emphasis)squash=.16+.06*normalized;
    else if(hard)squash=.15+.07*normalized;
    else if(normal)squash=.085+.045*normalized;
    else if(body)squash=dry?.035:.055;
    else if(paid&&category!=='dot')squash=impulse<0?0:light?.035:.075+.035*normalized;
    if(finishing&&category!=='dot')squash=Math.min(.24,squash+.025);
  }
  return {category,grade,normalized,tier,material,heavy,stopMs,priority,shake,squash,
    direction:Math.atan2(e.ny??0,e.nx??1),stretch:squash*(readable?.76:.65),
    duration:readable?(heavy?210:wall?155:165):heavy?106:84,readable,
    weight:dry?.08:normalized,slowMs:finishing?90:heavy&&!wall?45:0,slowRate:finishing?.38:.64,
    measured:true,dry,light,fracture,finishing};
}
export function feedbackFor(e){
  const category=impactCategory(e),r=RECIPES[category]||RECIPES.skill;
  const impulse=typeof e.impulse==='number'?e.impulse:Math.hypot(e.impulse?.x||0,e.impulse?.y||0);
  const actual=Number(e.damage||e.blocked||0),grade=Number.isFinite(e.impactGrade)?clamp(e.impactGrade,0,3):clamp(Math.max(actual/25,impulse/170),.35,2);
  const ratio=actual/Math.max(1,e.initialMaxHp||300);
  const normalized=Number.isFinite(e.impactStrength)?clamp(e.impactStrength,0,1):clamp(impulse/320,0,1);
  if(e.abilityRevision>=7)return impactFeedback(e,category,normalized,grade,impulse);
  const damageEvent=e.type==='hit'&&e.damage>0;
  const contact=(damageEvent&&category!=='dot')||e.type==='block'&&(actual>0||e.captured);
  const decisive=e.type==='ko';
  // A sharp cut with little physical impulse reads as a short snap even
  // when the damage is high. Spend the longer hold on forceful contacts.
  const signature=damageEvent&&e.signal?.phase==='impact'?e.signal:null;
  const heavy=damageEvent&&category!=='dot'&&(e.abilityRevision>=5?
    (ratio>=.09||category==='wallslam'||normalized>=.6||confirmedCrit(e)):signature?
    signature.end||signature.first&&signature.style.level>=15&&(grade>=2||ratio>=.06):
    category==='wallslam'||grade>=2&&(normalized>=.5||category!=='slash'&&ratio>=.065));
  const scale=clamp(.65+grade*.16+normalized*.25,.7,1.25);
  const tier=sanitizeTier(e.presentationTier),accent=decisive||heavy?tier/4:0;
  const profile=classMaterial(e.kind==='bomb-blast'?'sig_bomb':e.sourceClassId);
  const material=damageEvent&&category!=='dot'&&profile&&(!e.reflected||profile.chip==='glass')&&
    (signature||profile.kind===e.kind||e.kind==='ice-fracture'&&profile.chip==='ice')?profile:null;
  const stopMs=e.abilityRevision>=5?
    decisive?80:heavy?Math.round(35+20*Math.max(normalized,Math.min(1,ratio*5))):contact?9:0:
    signature?
    signature.end?(signature.style.level===20?60:42):
    !signature.first?0:signature.style.level>=9?Math.round(25+normalized*10):10:
    decisive?86+accent*4:!contact?0:heavy?
    Math.min(50,25+normalized*11+Math.min(ratio*45,7)+accent*4+(category==='heavy'||category==='wallslam'?4:0)):
    Math.min(18,r[0]*scale);
  const direction=Math.atan2(e.ny??0,e.nx??1);
  return {
    category,grade,heavy,normalized,tier,material,stopMs,slowMs:decisive?130+15*accent:heavy?105+32*accent:0,
    slowRate:decisive?.38:.54-.10*accent,shake:decisive?6+1.2*accent:
      signature?signature.end?4.6:signature.first?1+normalized*1.6:0:contact?r[1]*scale*(1+.22*accent):0,
    squash:r[2]*scale*(1+.25*accent),stretch:r[3]*scale*(1+.28*accent),duration:r[4]+accent*35,
    weight:clamp(ratio*6+normalized*.45,0,1),direction,
    priority:decisive?10:e.abilityRevision>=5?(contact?(heavy?5:1)+grade+normalized:0):
      signature?.end?9:signature&&!signature.first ? .5 : contact?(heavy?5:1)+grade+normalized:0,
  };
}

const confirmedCrit=e=>e.critical===true&&typeof e.criticalReason==='string'&&!!e.criticalReason.trim();
// Screen-space labels use applied damage, never attack power or a cosmetic crit.
export function damageNumber(e,{width=960,initialMaxHp=300,abilityRevision=0}={}){
  const healing=e.type==='heal',part=e.type==='part-hit',blocked=e.type==='block';
  const amount=Math.max(0,Number(healing?e.healing:blocked?e.blocked:e.damage)||0);
  if(!blocked&&amount<=0)return null;
  const ratio=amount/Math.max(1,e.initialMaxHp||initialMaxHp),dot=impactCategory(e)==='dot';
  const critical=e.critical===true&&typeof e.criticalReason==='string'&&e.criticalReason.length>0;
  const tier=sanitizeTier(e.presentationTier);
  if(abilityRevision>=5){
    if(!(healing||part||blocked||e.type==='hit')||!amount||!Number.isFinite(amount))return null;
    const text=digits(amount,abilityRevision);
    if(!text)return null;
    const support=healing||blocked||part,crit=!support&&confirmedCrit(e);
    const base=dot||support||ratio<.015?0:ratio<.04?1:ratio<.09?2:ratio<.16?3:4;
    const grade=e.finishing&&!support?4:Math.min(4,base+Number(crit));
    const theme=themeFor(e.sourceClassId);
    const size=(width<540?[13,17,23,31,40]:[17,23,32,44,56])[grade];
    return {text:(healing?'+':blocked||abilityRevision>=7?'':'−')+text,amount,ratio,grade,theme,
      icon:part?'gear':blocked?'shield':crit?'star':'',critical:crit,tier,dot,support,large:grade>=2,size,
      color:healing?'#5cffa9':blocked||part?'#81e9ff':theme.color};
  }
  if(abilityRevision>=4){
    if(!['hit','heal','block','part-hit'].includes(e.type)||!Number.isFinite(amount))return null;
    const support=healing||blocked||part;
    const grade=dot||support||ratio<.015?0:ratio<.04?1:ratio<.09?2:ratio<.16?3:4;
    const size=support?20:[17,24,34,49,65][grade];
    const scale=width<=390 ? .76 : width<540 ? .86 : 1;
    // Server hit values have one decimal place. Never promote e.g. 4.6 to 5.
    const digits=String(Number(amount.toFixed(amount<.1?2:1)));
    const crit=!support&&!dot&&critical;
    const prefix=healing?'+':blocked?e.kind==='absorb'?'흡수 ':e.kind==='evade'?'회피 ':e.captured?'포획 ':'방어 ':
      part?'부품 −':crit?'치명 −':'−';
    return {text:amount?prefix+digits:prefix.trimEnd(),amount,ratio,grade,
      critical:crit,tier,dot,support,large:grade>=2,size:Math.round(size*scale),
      color:healing?'#5cffa9':blocked||part?'#81e9ff':dot?'#d1dbea':['#f1f5ff','#fff5d5','#ffce61','#ff9145','#ff6053'][grade]};
  }
  const large=!dot&&!healing&&!blocked&&(critical||ratio>=.08);
  const size=(blocked||healing?18:dot?15:critical||ratio>=.12?40:ratio>=.08?33:ratio>=.03?23:19)+(large?tier:0);
  const number=amount>=1?String(Math.round(amount)):String(Number(amount.toFixed(amount<.1?2:1)));
  const text=healing?'+'+number:blocked?e.kind==='absorb'?'흡수':e.kind==='evade'?'회피':'방어 '+number:(part?'부품 −':'−')+number;
  return {text,amount,ratio,critical,tier,size:Math.min(size,width<540?32:44),large,
    color:healing?'#287d4a':blocked||part?'#0369a1':dot?'#64748b':ratio>=.08?'#a61920':'#8c2923'};
}

// Only weak repeated damage shares a label. Original events remain untouched;
// large attacks and different kinds/targets keep their own root and timing.
export function damageGroups(events,{abilityRevision=0,groups=new Map()}={}){
  if(abilityRevision>=5){
    const changed=new Set();
    for(const e of events){
      if(!['hit','part-hit'].includes(e.type)||!Number.isFinite(e.damage)||e.damage<=0)continue;
      const key=JSON.stringify([e.matchId,e.sourceId,e.targetId,e.type,e.skillKey??e.abilityId??e.kind,
        e.rootAttackId??e.attackId??e.objectId??e.seq,!!e.reflected,confirmedCrit(e),!!e.finishing,impactCategory(e)==='dot',abilityRevision>=7&&impactCategory(e)==='wallslam']);
      const old=groups.get(key);
      if(old&&e.tick>=old.tick&&e.tick-old.tick<=readoutTiming.burstMaxTickDelta){
        old.damage=addDamage(old.damage,e.damage);old.lastTick=e.tick;
        old.eventIds.push(e.eventId??e.seq);changed.add(old);
      }else{
        const group={...e,eventIds:[e.eventId??e.seq],lastTick:e.tick};
        groups.set(key,group);changed.add(group);
      }
    }
    return [...changed];
  }
  const result=[];
  for(const event of events){
    if(!['hit','part-hit','heal','block'].includes(event.type))continue;
    const weak=event.type==='hit'&&event.damage>0&&impactCategory(event)==='dot';
    const key=weak?`${event.targetId}/${event.kind}`:null;
    const old=key&&groups.get(key);
    if(old&&event.tick-old.tick<=9){old.damage+=event.damage;old.at=Math.max(old.at,event.at);old.eventIds.push(event.eventId||event.seq);continue;}
    const group={...event,eventIds:[event.eventId||event.seq]};result.push(group);if(key)groups.set(key,group);
  }
  return result;
}

// Screen-space placement prevents adjacent applied values reading as one number.
// The event ledger stays intact even when a crowded frame cannot fit a label.
export function placeDamageLabel({x,y,width,height,bounds},placed){
  if(!Number.isFinite(x+y+width+height)||width>bounds.right-bounds.left||height>bounds.bottom-bounds.top)return null;
  const offsets=[[0,0],[0,-height-5],[0,height+5],[-width-8,0],[width+8,0],[0,-2*(height+5)],[0,2*(height+5)],[-width-8,-height-5],[width+8,-height-5]];
  for(const [dx,dy] of offsets){
    const px=clamp(x+dx,bounds.left+width/2,bounds.right-width/2),py=clamp(y+dy,bounds.top+height,bounds.bottom);
    const box={x:px,y:py,width,height,left:px-width/2,right:px+width/2,top:py-height,bottom:py};
    if(placed.every(p=>box.right+4<=p.left||box.left-4>=p.right||box.bottom+4<=p.top||box.top-4>=p.bottom)){placed.push(box);return box;}
  }
  return null;
}

// Dark inks remain legible over white. Accent colors are for decoration only.
const paint={
  fire:['#b53216','#fb782b'],water:['#08528b','#2eabd5'],
  lightning:['#865200','#f4ae16'],earth:['#903817','#dc8042'],
  nature:['#00604f','#23b487'],slash:['#44428d','#9e85fe'],
  space:['#69298e','#be79ed'],summon:['#962474','#e978af'],
  crystal:['#065968','#31bdca'],energy:['#995008','#ffa02a'],bounce:['#982453','#ff76aa'],
  neutral:['#8c2923','#dc6268']
};
const concept={
  crimson:'fire',ring:'fire',tide:'water',frost:'water',bolt:'lightning',magnet:'lightning',
  mace:'earth',seed:'nature',thorn:'nature',blade:'slash',trinity:'slash',crystal:'crystal',
  summoner:'summon',portal:'space',gravity:'space',hourglass:'space',prism:'crystal',
  beam:'energy',ninja:'slash',idol:'summon',star:'space',saw:'slash',
  chain:'earth',berserk:'fire',one_punch:'earth',cue_master:'energy',
  wall_runner:'lightning',balloon_brawler:'bounce',elastic:'bounce'
};
export function damageStyle(event,source={}){
  const theme=concept[source.classId]||(
    source.path==='blade'?'slash':source.path==='space'?'space':source.path==='summon'?'summon':
    Object.hasOwn(paint,source.element)?source.element:
    Object.hasOwn(paint,event.element)?event.element:'neutral');
  const [color,accent]=paint[theme]||paint.neutral;
  return {theme,color,accent};
}

export function damageLettering(label,source,event,u,reduced){
  if(label.theme){
    const {face,id}=label.theme;
    const rise=reduced?0:1-(1-u)**2,pulse=reduced?0:Math.max(0,1-u*5);
    const dx=face==='rush'?8*rise:id==='gravity'?5*Math.sin(rise*Math.PI):0;
    const dy=reduced?0:-rise*(id==='crimson'?28:face==='heavy'?12:18);
    const pop=1+(.055+.028*label.grade)*pulse*pulse;
    return {color:label.color,accent:label.theme.outline,dx,dy,pop,font:size=>numberFont(face,size)};
  }
  const simple=event.type!=='hit'||impactCategory(event)==='dot';
  const {theme,color}=simple?{theme:'neutral',color:label.color}:damageStyle(event,source);
  const slant=theme==='lightning'||theme==='slash'||theme==='fire';
  const font=theme==='earth'||theme==='crystal'?'"Arial Black", "Segoe UI"':
    theme==='nature'||theme==='summon'?'"Trebuchet MS", "Segoe UI"':'"Segoe UI"';
  const rise=reduced?0:1-(1-u)**2;
  const pulse=reduced?0:Math.sin(Math.PI*clamp(5*u,0,1));
  let dx=0,dy=-rise*(label.large?38:25);
  switch(theme){
    case 'earth':dy+=8*pulse-4*rise;break;
    case 'water':dy*=smoothRise(u,.13);break;
    case 'slash':dx=16*rise;break;
    case 'lightning':dx=8*pulse;dy-=5*pulse;break;
    case 'fire':dy-=15*rise;break;
    case 'nature':dx=-6*pulse;dy-=6*rise;break;
    case 'summon':dy+=5*pulse;break;
    case 'bounce':dy-=12*Math.abs(Math.sin(2*Math.PI*rise))*(1-rise);break;
    case 'energy':dy-=9*pulse;break;
    case 'space':dx=7*Math.sin(TAU*rise);break;
    case 'crystal':dy-=4*pulse;break;
  }
  if(label.grade!=null){
    const recoil=label.large&&!reduced?Math.sin(30*u)*Math.max(0,1-5*u)*label.grade*1.65:0;
    const pop=reduced?1:1+[0,.065,.115,.155,.22][label.grade]*Math.max(0,1-u*5)**2;
    return {color:label.color,accent:damageStyle(event,source).accent,pop,
      dx:reduced?0:dx+recoil,dy:reduced?0:label.dot?-rise*14:dy};
  }
  return {color:theme==='neutral'?label.color:color,dx,dy,
    font:size=>(slant?'italic ':'')+'900 '+size+'px '+font+', "Malgun Gothic", sans-serif'};
}
const TAU=Math.PI*2;
const smoothRise=(u,wait)=>clamp((u-wait)*4,0,1);

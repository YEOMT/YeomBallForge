import {impactCategory,effectPriority,FEEDBACK_LIMITS} from './combat-feedback.js';
import {sanitizeTier} from './effect-tiers.js';
import {signatureSound} from './signature-feedback.js';
let context,compressor;
const owners=new Map(),nodes=new Set(),voices=new Set();
let peakNodes=0,peakVoices=0,played=0,dropped=0;
const defaults={sound:false,music:false,haptics:false,volume:.6,sfxVolume:.7,musicVolume:.2};
// Two different layers per material: low/body envelope plus contact/air/noise.
// Values are original synthesis recipes, not sampled commercial audio.
export const SOUND_RECIPES=Object.freeze({
  // All v3.1 envelopes use the same compressor and voice/node budget.
  volley:[[247,48,.112,'triangle',.067],[1400,180,.047,'noise',.034]],
  stadium:[[140,614,.36,'noise',.028],[1250,415,.074,'triangle',.038],[390,632,.31,'sine',.028]],
  ignition:[[445,1750,.134,'noise',.028],[250,490,.175,'sine',.029]],
  sear:[[167,40,.18,'sine',.085],[375,125,.107,'triangle',.036]],
  vertex1:[[390,392,.085,'sine',.042]],vertex2:[[493,494,.085,'sine',.042]],
  vertex3:[[587,590,.085,'sine',.042]],vertex4:[[783,784,.173,'sine',.05]],
  whirl:[[1390,114,.21,'triangle',.035],[570,143,.19,'noise',.032]],
  toll:[[147,146,.34,'sine',.068],[402,392,.187,'triangle',.023]],
  reels:[[280,750,.31,'noise',.012],[180,580,.28,'triangle',.015]],
  brake1:[[580,439,.05,'triangle',.04]],brake2:[[685,524,.05,'triangle',.04]],brake3:[[774,659,.07,'triangle',.04]],
  triple:[[523,783,.146,'sine',.046],[748,1046,.18,'triangle',.029]],
  fever:[[657,659,.29,'sine',.044],[784,787,.24,'triangle',.039],[1046,1050,.32,'sine',.041]],
  tumble:[[1200,450,.148,'noise',.019],[876,625,.063,'triangle',.022]],
  settle:[[230,89,.088,'triangle',.061],[670,265,.046,'noise',.028]],
  armor:[[1560,1100,.057,'sine',.021],[2520,1850,.031,'triangle',.011]],
  jab:[[250,78,.047,'triangle',.032],[1150,580,.026,'noise',.012]],
  haymaker:[[126,24,.22,'sine',.112],[1480,183,.095,'noise',.039]],
  skid:[[1060,255,.13,'noise',.022],[430,730,.094,'triangle',.015]],
  'rail-tension':[[420,980,.119,'triangle',.019]],
  'rail-spring':[[1580,1075,.164,'sine',.041],[192,65,.079,'triangle',.048]],
  swing:[[460,125,.11,'noise',.028],[195,47,.145,'sine',.069]],
  windup:[[171,634,.34,'sine',.025],[392,784,.26,'triangle',.017]],
  release:[[384,140,.13,'triangle',.038],[670,1960,.10,'noise',.017]],
  link:[[352,528,.085,'sine',.019]],
  blossom:[[349,698,.145,'triangle',.043],[1070,1875,.15,'sine',.024,.53]],
  parry:[[1850,830,.16,'sine',.032],[490,1460,.075,'triangle',.023]],
  relock:[[960,375,.06,'noise',.032],[162,287,.105,'triangle',.04]],
  coda:[[118,27,.29,'sine',.1],[2080,140,.16,'noise',.048]],
  crack:[[350,92,.17,'triangle',.037],[2350,620,.19,'noise',.024]],
  stretch:[[95,278,.064,'triangle',.038],[182,51,.118,'sine',.046]],
  refraction:[[411,206,.151,'sine',.024],[822,520,.10,'triangle',.011]],
  rubble:[[164,44,.24,'sine',.072],[800,170,.25,'noise',.048,.62]],
  'victory-low':[[392,392,.32,'triangle',.048],[784,784,.22,'sine',.012]],
  'victory-mid':[[493.88,493.88,.34,'triangle',.045],[987.76,987.76,.26,'sine',.011]],
  'victory-high':[[587.33,587.33,.57,'sine',.051],[784,784,.64,'sine',.037]],
  body:[[175,55,.07,'sine',.065],[470,180,.025,'triangle',.012]],
  slash:[[1450,370,.055,'triangle',.034],[3100,900,.035,'noise',.013]],
  bank:[[1580,620,.039,'triangle',.074],[690,350,.078,'sine',.039]],
  golden:[[523,784,.12,'sine',.045],[1046,1568,.18,'triangle',.022]],
  reverseClock:[[165,650,.15,'triangle',.029],[1700,630,.09,'noise',.009]],
  heavy:[[105,27,.25,'sine',.108],[760,145,.085,'triangle',.047]],
  blast:[[135,42,.20,'sawtooth',.045],[1350,240,.12,'noise',.022]],
  wallslam:[[92,25,.26,'sine',.105],[520,95,.16,'noise',.039]],
  bounce:[[740,462,.045,'sine',.023]],
  rebound:[[83,28,.105,'sine',.085],[365,141,.042,'triangle',.028]],
  glance:[[410,165,.032,'triangle',.012]],
  guard:[[890,560,.13,'triangle',.047],[1700,1100,.06,'sine',.018]],
  ice:[[2000,2700,.07,'sine',.025],[4100,1700,.08,'noise',.014]],
  electric:[[920,2450,.05,'square',.017],[1850,470,.075,'sine',.029]],
  water:[[300,82,.17,'sine',.06],[630,270,.09,'triangle',.018]],
  summon:[[280,560,.18,'sine',.036],[700,1400,.10,'triangle',.018]],
  'summon-shot':[[720,350,.08,'triangle',.021],[1600,860,.05,'sine',.011]],
  'summon-hit':[[250,100,.10,'triangle',.035],[550,220,.06,'sine',.016]],
  flight:[[880,320,.05,'triangle',.016]],
  glass:[[2650,1740,.16,'sine',.024],[3900,2280,.11,'triangle',.012]],
  organic:[[195,72,.12,'triangle',.032],[510,260,.09,'noise',.012]],
  void:[[82,35,.25,'sine',.050],[330,115,.18,'sine',.021]],
  rubber:[[115,310,.10,'sine',.052],[360,120,.12,'triangle',.023]],
  flame:[[120,65,.16,'triangle',.037],[1750,360,.14,'noise',.018]],
  echo:[[610,440,.22,'sine',.023],[920,660,.28,'sine',.013]],
  mark:[[540,230,.12,'triangle',.030],[790,340,.17,'sine',.013]],
  sonic:[[523,523,.18,'sine',.028],[784,784,.13,'sine',.016]],
  absorb:[[740,170,.17,'sine',.046],[1300,390,.11,'triangle',.016]],
  skill:[[340,120,.10,'triangle',.039],[870,460,.045,'sine',.017]],
  charge:[[180,480,.20,'sine',.022]],
  pop:[[490,130,.065,'sine',.042],[1750,830,.035,'triangle',.011]],
  time:[[1120,1115,.035,'sine',.016],[310,180,.16,'triangle',.014]],
  space:[[150,85,.15,'sine',.032],[920,1420,.08,'sine',.015]],
  part:[[680,190,.10,'noise',.018],[1800,720,.06,'triangle',.014]],
  return:[[310,550,.065,'sine',.014]],
  evolution:[[440,660,.20,'sine',.025],[660,880,.15,'triangle',.013]],
  awakening:[[220,440,.28,'triangle',.034],[880,1320,.24,'sine',.026]],
  domain:[[110,220,.30,'sine',.043],[660,990,.24,'triangle',.018]],
  'domain-end':[[440,220,.19,'sine',.020],[660,330,.15,'triangle',.012]],
  ko:[[180,35,.34,'triangle',.07],[610,90,.18,'sine',.038]],
  burning:[[136,272,.22,'triangle',.034],[408,612,.19,'sine',.021]],
  finisher:[[152,42,.26,'triangle',.076],[790,210,.17,'noise',.027]],
  'beam-charge':[[170,710,.21,'sine',.033],[470,1540,.18,'triangle',.011]],
  'beam-fire':[[810,360,.11,'sine',.030],[1670,750,.11,'sawtooth',.014]],
  beam:[[1440,170,.16,'sawtooth',.031],[740,110,.12,'sine',.039]],
  ricochet:[[880,610,.095,'triangle',.034],[1920,1180,.075,'sine',.020]],
  'wave-shot':[[170,360,.09,'sine',.038],[740,290,.12,'noise',.020]],
  'prism-shot':[[920,1470,.10,'sine',.027],[1460,2330,.13,'triangle',.016]],
  'missile-launch':[[115,260,.12,'triangle',.033],[880,1780,.10,'noise',.018]],
  teleport:[[340,1060,.07,'sine',.029],[1140,225,.15,'sine',.025]],
  'bubble-finish':[[132,48,.23,'sine',.076],[780,1980,.075,'triangle',.023]],
  'pact-finish':[[178,46,.24,'triangle',.064],[430,1550,.21,'noise',.038]],
  'puppet-finish':[[1420,260,.12,'triangle',.036],[420,180,.16,'sine',.041]],
});
const hidden=()=>typeof document!=='undefined'&&document.hidden;
function currentOwner(){return [...owners.keys()].at(-1);}
export function unlockAudio(){try{const Constructor=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Constructor)return;if(!context){context=new Constructor();compressor=context.createDynamicsCompressor();compressor.threshold.value=-12;compressor.knee.value=12;compressor.ratio.value=8;compressor.attack.value=.003;compressor.release.value=.12;compressor.connect(context.destination);}context.resume().catch(()=>{});}catch{}}
export function audioOptions(owner,options){
  if(!owners.has(owner)){
    for(const previous of owners.keys())silenceAudio(previous);
  }
  const state=owners.get(owner)||{
    options:{...defaults}, roots:new Map(), intervals:new Map(),
    hapticRoots:new Set(), lastHaptic:-Infinity, pulseUntil:0,
  };
  Object.assign(state.options,options);
  owners.set(owner,state);
  if(state.options.haptics!==true||state.options.reduced)stopVibration(state);
  for(const node of [...nodes]){
    if(node.owner===owner&&!(node.music?state.options.music:state.options.sound))node.stop();
  }
}
export function silenceAudio(owner){
  const state=owners.get(owner);
  if(state){
    stopVibration(state);
    state.hapticRoots.clear();
    state.lastHaptic=-Infinity;
    state.roots.clear();
    state.intervals.clear();
  }
  for(const node of [...nodes])if(node.owner===owner)node.stop();
  for(const voice of [...voices])if(voice.owner===owner)voices.delete(voice);
}
export function releaseAudio(owner){silenceAudio(owner);owners.delete(owner);}
export function audioDiagnostics(){return {owners:owners.size,nodes:nodes.size,graphNodes:[...nodes].reduce((sum,n)=>sum+n.graphNodes,compressor?1:0)+[...voices].filter(v=>v.panNode).length,sfxNodes:[...nodes].filter(n=>!n.music).length,voices:voices.size,peakNodes,peakVoices,played,dropped,limits:{sfxNodes:8,voices:4,musicNodes:2}};}
let noiseBuffer;
function noise(){if(noiseBuffer)return noiseBuffer;noiseBuffer=context.createBuffer(1,Math.ceil(context.sampleRate*.4),context.sampleRate);const values=noiseBuffer.getChannelData(0);let seed=1013904223;for(let i=0;i<values.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;values[i]=seed/0xffffffff*2-1;}return noiseBuffer;}
function synth(owner,tone,gainScale,variation=1,music=false,onDone=()=>{},destination=compressor){
  const [freq,end,duration,type,gain,accent]=tone,now=context.currentTime,env=context.createGain();let source,filter;
  if(type==='noise'){source=context.createBufferSource();source.buffer=noise();filter=context.createBiquadFilter();filter.type='bandpass';filter.frequency.setValueAtTime(freq,now);filter.frequency.exponentialRampToValueAtTime(Math.max(30,end),now+duration);filter.Q.value=.9;source.connect(filter).connect(env);}else{source=context.createOscillator();source.type=type;source.frequency.setValueAtTime(freq*variation,now);source.frequency.exponentialRampToValueAtTime(Math.max(20,end*variation),now+duration);source.connect(env);}
  const peak=clamp(gain*gainScale,.0001,.12);
  env.gain.setValueAtTime(.0001,now);
  env.gain.linearRampToValueAtTime(peak,now+.004);
  if(accent){
    // Articulate a second tick on the same resonant source instead of allocating
    // more voices. It never exceeds the initial attack's peak.
    env.gain.exponentialRampToValueAtTime(Math.max(.0001,peak*.13),now+duration*.29);
    env.gain.linearRampToValueAtTime(Math.max(.0001,peak*accent),now+duration*.44);
  }
  env.gain.exponentialRampToValueAtTime(.0001,now+duration);env.connect(destination);
  let ended=false;const node={owner,music,graphNodes:filter?3:2,stop(){if(ended)return;try{source.stop();}catch{}cleanup();}};
  function cleanup(){if(ended)return;ended=true;source.disconnect();filter?.disconnect();env.disconnect();nodes.delete(node);onDone();}
  source.onended=cleanup;nodes.add(node);peakNodes=Math.max(peakNodes,nodes.size);source.start(now);source.stop(now+duration+.012);return node;
}
const shots={
  wave:'wave-shot', prism:'prism-shot', shard:'prism-shot', missile:'missile-launch',
  'hero-disc':'ricochet', returnshield:'ricochet', 'hero-spark':'electric',
  'hero-needle':'time','hero-spit':'organic',
};
const finishers={'bubble-pop':'bubble-finish','pact-release':'pact-finish','puppet-cross':'puppet-finish'};
export function soundCategory(e){
  if(e.joined)return;
  if(e.type==='armor')return e.abilityRevision>=12&&e.kind==='armor-start'?'armor':undefined;
  // Notes position parts. Only a paid contact earns the corresponding thump.
  if(e.type==='skill'&&e.sourceClassId?.startsWith('sig_')){
    if(e.sourceClassId==='sig_golden_spin'){
      if(e.kind==='spin-charge')return 'charge';
      if(e.kind==='steelball-release')return 'flight';
      if(e.kind==='steelball-wall')return 'rebound';
    }
    if(e.sourceClassId==='sig_vampire'&&e.kind==='fang-warning')return 'windup';
    if(e.kind==='grab-start')return 'relock';
    if(e.kind==='rail-slide')return 'skid';
    if(e.abilityRevision>=13&&e.kind==='rail-warning')return 'rail-tension';
    if(e.abilityRevision>=13&&e.kind==='rail-launch')return 'rail-spring';
    if(e.kind==='taichi-store')return 'guard';
    if(e.kind==='bomb-retake')return 'ricochet';
    if(e.kind==='punch-ready')return 'charge';
    return;
  }
  if(e.contact){
    if(!e.contact.paid||e.contact.strength<.25)return 'glance';
    if(e.kind==='punch-contact')return 'haymaker';
    if(e.kind==='balloon-contact')return 'rubber';
    if(e.kind==='dash')return 'electric';
    if(e.kind==='blaze')return 'flame';
    return e.feedback?.heavy||e.contact.strength>=.6?'heavy':'body';
  }
  if(e.type==='wall'&&e.secondary)return 'rebound';
  if(e.type==='domain-finisher-resolve')return finishers[e.kind]||'finisher';
  if(e.type==='block')return impactCategory(e);
  if(e.type==='return-complete')return 'return';
  if(e.type==='part-break')return 'part';
  if(e.type==='control-start'||e.type==='control-end')return 'time';
  if(e.type==='swap')return 'space';
  if(e.kind==='beamcharge')return 'beam-charge';
  if(e.type==='charge'||/charge$/.test(e.kind))return 'charge';
  if(e.type==='shot')return e.summon?'summon-shot':(shots[e.kind]||'flight');
  const base=impactCategory(e);
  if(base==='dot'||e.type==='ko'||e.type==='wall')return base;
  if(e.type==='hit'){
    if(e.kind==='hero-cue')return 'ricochet';
    if(e.kind==='scrap_mech')return 'part';
    if(e.kind==='echo'&&e.sourceClassId==='hourglass')return 'time';
  }
  if(e.type==='hit'&&(e.kind==='familiar'||e.reasonTags?.includes('summon')))return 'summon-hit';
  if(e.kind==='beam')return e.type==='skill'?'beam-fire':'beam';
  if(e.kind==='portal'||e.kind==='portalstrike'||e.kind==='portal-warning')return 'teleport';
  if(e.kind==='hero-disc'||e.kind==='returnshield')return 'ricochet';
  if(e.kind==='hero-fist'||e.kind==='one_punch')return 'heavy';
  if(/shard|prism|cardshot/.test(e.kind))return 'glass';
  if(/bloom|web-cross|seed/.test(e.kind))return 'organic';
  if(/collapse|gravity/.test(e.kind))return 'void';
  if(/punch|stretch/.test(e.kind))return 'rubber';
  if(/blaze|phoenixfire|reform|ember_pact/.test(e.kind))return 'flame';
  if(/echo|rewind/.test(e.kind))return 'echo';
  if(/curse/.test(e.kind))return 'mark';
  if(/sonic|^beat$/.test(e.kind))return 'sonic';
  return base;
}
const audibleEvents=new Set(['armor','contact','signature-cue','signature-warning','signature','finish-cue','hit','block','wall','ko','skill','shot','charge','evo-activate','awakening-start','domain-start','domain-end','domain-cancel','hero-growth','part-hit','part-break','control-start','control-end','swap','return-complete','burning-start','domain-finisher-warning','domain-finisher-resolve']);
const importantMaterials=new Set(['heavy','wallslam','domain','awakening','burning']);
const quietIntervals={jab:30,slash:40,bounce:155,flight:125,'summon-shot':115,charge:100,link:160,blossom:90,windup:160,release:110};
const cueOverride={'signature-warning':'charge',signature:'finisher','burning-start':'burning','domain-start':'domain','domain-end':'domain-end','domain-cancel':'domain-end','domain-finisher-warning':'charge'};
const clamp=(v,low,high)=>Math.min(high,Math.max(low,v));

const lowBodyMaterials=new Set(['body','heavy','wallslam','blast','ko','void','flame','finisher','pact-finish','bubble-finish']);
const brightMaterials=new Set(['beam','beam-fire','beam-charge','electric','ice','glass','prism-shot','ricochet','time','teleport','sonic','puppet-finish']);
const articulatedMaterials=new Set(['electric','time','ricochet','prism-shot','glass','puppet-finish']);
export function shapeSoundLayer(event,material,index){
  const tone=SOUND_RECIPES[material][index];
  const tier=sanitizeTier(event.presentationTier);
  if(!tier||event.type==='wall')return tone;
  const [start,end,duration,type,gain]=tone;
  const body=index===0;
  // An identical hit retains its material. Weight increases in the low register,
  // while ringing/glassy layers open into a higher interval at each milestone.
  let pitch=1+tier*(body?-.025:.045);
  if(body&&lowBodyMaterials.has(material))pitch=1-tier*.06;
  if(!body&&brightMaterials.has(material))pitch=[1,1.12,1.25,1.40,1.50][tier];
  const tail=Math.min(.36,duration*(1+tier*(body ? .034 : .065)));
  const accent=!body&&tier>=2&&articulatedMaterials.has(material) ? .35+tier*.065 : 0;
  return [start*pitch,end*pitch,tail,type,gain*(1+tier*(body ? .021 : .033)),accent];
}

export function contactWeight(e){
  if(e.contact)return e.contact.paid?clamp(e.contact.strength,0,1):0;
  if(e.type!=='hit'&&e.type!=='part-hit')return 0;
  if(!(e.damage>0)||impactCategory(e)==='dot')return 0;
  if(Number.isFinite(e.impactStrength))return clamp(e.impactStrength,0,1);
  const impulse=Number.isFinite(e.impulse)?e.impulse:Math.hypot(e.impulse?.x||0,e.impulse?.y||0);
  return clamp(Math.max(e.damage/(e.initialMaxHp||300)*5,impulse/320),0,1);
}

// Reels and rectangle points have state but do not all emit skill events.
// Cross each published boundary once. Never queue old cues when seeking.
export function winCues317(next,from,tick,previous){
  const cues=[];
  if(next.done||tick-from>12||from==null)return cues;
  for(const b of next.balls){
    if(!b.alive)continue;
    const cue=(kind,at)=>{
      if(!(at>from&&at<=tick))return;
      cues.push({type:'skill',kind,tick:at,x:b.x,matchId:next.id,sourceId:b.id,
        abilityRevision:next.abilityRevision,eventId:b.id+'-'+at+'-'+kind});
    };
    if(b.classId==='sig_slot'&&b.four?.start){
      const at=b.four.start;
      cue('reels',at);cue('brake1',at+33);cue('brake2',at+54);cue('brake3',at+84);
    }else if(b.signature?.phi&&next.tick===tick){
      const count=b.signature.phi.points.length;
      const last=previous?.balls.find(p=>p.id===b.id)?.signature?.phi;
      if(count&&count!==last?.points.length)cue('vertex'+count,tick);
    }
  }
  return cues;
}
const special={
  'iai-warning':'windup','iai-mark':'parry','iai-dodge':'flight',
  'siege-deploy':'relock','siege-shell':'volley','siege-launch':'blast','siege-recover':'settle',
  'angler-cast':'flight','angler-pull':'whirl','bido-launch':'flight','bido-warning':'rail-tension',
  'judge-trial':'toll','judge-objection':'crack','judge-evidence':'mark',
  'golden-shot':'volley','golden-goal':'stadium','pantry-complete':'ignition','pantry-smash':'sear',
  'dice311-roll':'tumble','dice311-release':'settle','pendulum-smash':'toll'
};
export function sound317(e){
  if(!(e.abilityRevision>=24))return;
  if(e.type==='hit'&&e.damage>0&&!e.finishing){
    if(e.kind==='baseball-homer')return 'stadium';
    if(e.kind==='baseball-hit')return 'volley';
    if(e.kind==='baseball-wall')return 'wallslam';
    if(e.kind==='daesong-heavy')return 'haymaker';
    if(e.kind==='daesong-jab')return 'jab';
  }
  if(e.type!=='skill')return;
  if(e.kind==='slot-paid')return e.grade==='jackpot'?'fever':e.grade==='triple'?'triple':null;
  if(e.kind==='phi-impact')return e.first?'whirl':null;
  if(/^(reels|brake[123]|vertex[1234])$/.test(e.kind))return e.kind;
  return special[e.kind];
}
export function playCombatSound(e,owner=currentOwner(),arenaWidth){
  const state=owners.get(owner),p=state?.options;
  if(owner!==currentOwner()||!p?.sound||!(p.volume*p.sfxVolume>0)||hidden()||context?.state!=='running'||e.kind==='pressure'||(!audibleEvents.has(e.type)&&!(e.type==='heal'&&e.signal)))return;
  if((e.type==='hit'||e.type==='part-hit')&&!(e.damage>0))return;
  if(e.joined)return;
  let material=e.signal?signatureSound(e):e.type==='finish-cue'?e.kind:cueOverride[e.type]||soundCategory(e);
  if(e.abilityRevision>=7){
    if(e.type==='hit'&&e.kind==='wallslam')material='wallslam';
    else if(e.finishing)material='ko';
    else if(e.type==='hit'&&e.kind==='brawler-fist')material=e.final?'heavy':'jab';
    else if(e.type==='hit'&&e.feedback?.light){
      if(e.abilityRevision<8||material==='dot'||e.impulse<0)return;
      material='glance';
    }
    else if(e.type==='hit'&&e.sourceClassId==='frost')material=e.feedback?.fracture?'ice':'glance';
    else if(e.type==='hit'&&e.sourceClassId==='blade')material='slash';
    else if(e.type==='hit'&&e.sourceClassId==='bolt')material='electric';
    else if(e.type==='hit'&&e.sourceClassId==='mace'&&e.feedback?.heavy)material='heavy';
  }
  if(e.abilityRevision>=19){
    if(e.kind==='hero-cue'&&e.type==='hit'&&e.cushions>=3)material='bank';
    if(e.kind==='phi-complete'||e.kind==='double-six')material='golden';
    if(e.kind==='time-rewind')material='reverseClock';
    if(e.kind==='punch-contact'&&e.contact||e.kind==='grab-release'&&e.type==='hit')material='heavy';
  }
  const accent=sound317(e);
  if(accent===null)return;
  if(accent)material=accent;
  const recipe=SOUND_RECIPES[material];if(!recipe||material==='dot')return;
  const now=performance.now(),key=`${e.matchId||''}/${material==='jab'?e.seq:e.rootAttackId||e.eventId||e.seq}/${material}`;
  // A real follow-up wall gets one independent high-priority voice. It must
  // survive both the 155 ms ordinary-bounce gate and the camera's 115 ms gate.
  const interval=e.finishing||e.contact?.paid||e.type==='armor'?0:e.type==='shot'?(quietIntervals[material]||110):(quietIntervals[material]||65);
  if(state.roots.has(key)||now-(state.intervals.get(material)??-Infinity)<interval)return;
  const priority=e.finishing?8:accent==='stadium'?7:accent==='fever'?6:accent?5:e.secondary||material==='wallslam'?7:e.type==='finish-cue'?6:e.signal?.end?5:Math.max(effectPriority(e),importantMaterials.has(material)||e.type==='domain-finisher-resolve'?5:0);
  while(voices.size>=FEEDBACK_LIMITS.sfxVoices||[...nodes].filter(n=>!n.music).length+recipe.length>FEEDBACK_LIMITS.sfxNodes){
    const victim=[...voices].filter(v=>v.priority<priority).sort((a,b)=>a.priority-b.priority)[0];
    if(!victim){dropped++;return;}for(const node of victim.nodes)node.stop();voices.delete(victim);
  }
  state.roots.set(key,now);if(state.roots.size>256)state.roots.delete(state.roots.keys().next().value);state.intervals.set(material,now);
  const weight=contactWeight(e),heavy=material==='heavy'||material==='wallslam'||material==='blast';
  const variation=(1+((e.seq||0)%5-2)*.011)*(heavy?1-.16*weight:e.type==='wall'&&e.sourceClassId==='cue_master'?1.25:1);
  const strength=material==='bounce'?.03+.97*(e.impactStrength??.5):
    (e.type==='hit'||e.contact?.paid) ? .72+.45*weight : 1;
  const gain=clamp(p.volume,0,1)*clamp(p.sfxVolume,0,1)*strength;
  let panNode=null;
  if(arenaWidth>0&&Number.isFinite(e.x)&&context.createStereoPanner){
    panNode=context.createStereoPanner();
    panNode.pan.value=clamp((2*e.x/arenaWidth-1)*.56,-.56,.56);
    panNode.connect(compressor);
  }
  const voice={owner,priority,nodes:[],panNode};
  let remaining=recipe.length;
  voices.add(voice);peakVoices=Math.max(peakVoices,voices.size);played++;
  const completed=()=>{if(--remaining===0){panNode?.disconnect();voices.delete(voice);}};
  for(let i=0;i<recipe.length;i++){
    const layer=shapeSoundLayer(e,material,i);
    voice.nodes.push(synth(owner,layer,gain,variation,false,completed,panNode||compressor));
  }
}

// Vibration is a separate opt-in and works when sound is muted. It follows the
// one foreground arena, with no pulses for attrition, decorative FX, or misses.
export function hapticPattern(event){
  const tier=sanitizeTier(event.presentationTier);
  if(event.joined)return null;
  if(event.type==='ko'||event.finishing)return [27+tier,26-tier*2,40+tier];
  if(event.contact){
    if(!event.contact.paid||event.contact.strength<.25)return null;
    return [Math.round(8+event.contact.strength*22)];
  }
  if(event.type==='block'&&event.blocked>0)return [11];
  if(event.type!=='hit'||!(event.damage>0)||impactCategory(event)==='dot')return null;
  const weight=contactWeight(event),material=soundCategory(event);
  if(material==='wallslam')return [16+tier,20,Math.round(15+17*weight+tier)];
  if(material==='heavy')return [Math.min(44,Math.round(17+27*weight+tier))];
  if(weight>=.25&&['electric','beam','ricochet'].includes(material))return [8+tier,11,Math.round(7+13*weight)];
  if(weight>=.25&&material==='slash')return [Math.round(9+13*weight+tier)];
  if(weight>=.66)return [Math.round(17+27*weight)];
  return weight>=.25?[Math.round(7+9*weight)]:null;
}
function stopVibration(state){
  if(state.pulseUntil>performance.now()){
    try{globalThis.navigator?.vibrate?.(0);}catch{}
  }
  state.pulseUntil=0;
}
export function playCombatHaptics(event,owner=currentOwner()){
  const state=owners.get(owner),nav=globalThis.navigator;
  if(!state||owner!==currentOwner()||state.options.haptics!==true||state.options.reduced||hidden()||
    typeof nav?.vibrate!=='function'||nav.userActivation?.hasBeenActive!==true)return false;
  if(typeof document!=='undefined'&&typeof document.hasFocus==='function'&&!document.hasFocus())return false;
  if(event.affected&&!event.affected.includes(state.options.playerId))return false;
  const pattern=hapticPattern(event);
  if(!pattern)return false;
  const key=[event.matchId||'',event.type,event.rootAttackId??event.eventId??event.seq,event.targetId??''].join('/');
  const now=performance.now();
  if(state.hapticRoots.has(key)||now-state.lastHaptic<(event.type==='ko'||event.finishing?120:220))return false;
  try{if(!nav.vibrate(pattern))return false;}catch{return false;}
  state.hapticRoots.add(key);
  if(state.hapticRoots.size>128)state.hapticRoots.delete(state.hapticRoots.values().next().value);
  state.lastHaptic=now;
  state.pulseUntil=now+pattern.reduce((sum,ms)=>sum+ms,0);
  return true;
}

import {impactCategory,effectPriority,FEEDBACK_LIMITS} from './combat-feedback.js';
let context,compressor,musicTimer,musicNotes=0;
const owners=new Map(),nodes=new Set(),voices=new Set();
let peakNodes=0,peakVoices=0,played=0,dropped=0;
const defaults={sound:false,music:false,haptics:false,volume:.6,sfxVolume:.7,musicVolume:.2};
// Two different layers per material: low/body envelope plus contact/air/noise.
// Values are original synthesis recipes, not sampled commercial audio.
export const SOUND_RECIPES=Object.freeze({
  body:[[175,55,.07,'sine',.065],[470,180,.025,'triangle',.012]],
  slash:[[1450,370,.055,'triangle',.034],[3100,900,.035,'noise',.013]],
  heavy:[[105,27,.25,'sine',.108],[760,145,.085,'triangle',.047]],
  blast:[[135,42,.20,'sawtooth',.045],[1350,240,.12,'noise',.022]],
  wallslam:[[92,25,.26,'sine',.105],[520,95,.16,'noise',.039]],
  bounce:[[140,65,.045,'sine',.026]],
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
  if([...owners.values()].some(s=>s.options.music))musicTimer??=setInterval(musicStep,550);
  else{clearInterval(musicTimer);musicTimer=null;}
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
export function releaseAudio(owner){silenceAudio(owner);owners.delete(owner);if(!owners.size){clearInterval(musicTimer);musicTimer=null;}}
export function audioDiagnostics(){return {owners:owners.size,nodes:nodes.size,graphNodes:[...nodes].reduce((sum,n)=>sum+n.graphNodes,compressor?1:0)+[...voices].filter(v=>v.panNode).length,sfxNodes:[...nodes].filter(n=>!n.music).length,voices:voices.size,peakNodes,peakVoices,played,dropped,limits:{sfxNodes:8,voices:4,musicNodes:2}};}
let noiseBuffer;
function noise(){if(noiseBuffer)return noiseBuffer;noiseBuffer=context.createBuffer(1,Math.ceil(context.sampleRate*.4),context.sampleRate);const values=noiseBuffer.getChannelData(0);let seed=1013904223;for(let i=0;i<values.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;values[i]=seed/0xffffffff*2-1;}return noiseBuffer;}
function synth(owner,tone,gainScale,variation=1,music=false,onDone=()=>{},destination=compressor){
  const [freq,end,duration,type,gain]=tone,now=context.currentTime,env=context.createGain();let source,filter;
  if(type==='noise'){source=context.createBufferSource();source.buffer=noise();filter=context.createBiquadFilter();filter.type='bandpass';filter.frequency.setValueAtTime(freq,now);filter.frequency.exponentialRampToValueAtTime(Math.max(30,end),now+duration);filter.Q.value=.9;source.connect(filter).connect(env);}else{source=context.createOscillator();source.type=type;source.frequency.setValueAtTime(freq*variation,now);source.frequency.exponentialRampToValueAtTime(Math.max(20,end*variation),now+duration);source.connect(env);}
  const peak=Math.min(.12,gain*gainScale);env.gain.setValueAtTime(.0001,now);env.gain.linearRampToValueAtTime(Math.max(.0001,peak),now+.004);env.gain.exponentialRampToValueAtTime(.0001,now+duration);env.connect(destination);
  let ended=false;const node={owner,music,graphNodes:filter?3:2,stop(){if(ended)return;try{source.stop();}catch{}cleanup();}};
  function cleanup(){if(ended)return;ended=true;source.disconnect();filter?.disconnect();env.disconnect();nodes.delete(node);onDone();}
  source.onended=cleanup;nodes.add(node);peakNodes=Math.max(peakNodes,nodes.size);source.start(now);source.stop(now+duration+.012);return node;
}
function musicStep(){const owner=currentOwner(),s=owners.get(owner);if(!s?.options.music||hidden()||context?.state!=='running'||[...nodes].filter(n=>n.music).length>=2)return;const p=s.options,note=[130.81,164.81,196,164.81,146.83,174.61,220,174.61][musicNotes++%8];synth(owner,[note,note,.9,'sine',.035],p.volume*p.musicVolume,1,true);}
export function soundCategory(e){if(e.type==='charge'||/charge$/.test(e.kind))return 'charge';if(e.type==='return-complete')return 'return';if(e.type==='part-break')return 'part';if(e.type==='control-start'||e.type==='control-end')return 'time';if(e.type==='swap')return 'space';if(e.kind==='hero-fist'||e.kind==='one_punch')return 'heavy';if(e.type==='shot')return e.summon?'summon-shot':'flight';if(e.type==='hit'&&(e.kind==='familiar'||e.reasonTags?.includes('summon')))return 'summon-hit';if(impactCategory(e)==='dot')return 'dot';if(/shard|prism|cardshot/.test(e.kind))return 'glass';if(/bloom|web-cross|seed/.test(e.kind))return 'organic';if(/collapse|gravity/.test(e.kind))return 'void';if(/punch|stretch/.test(e.kind))return 'rubber';if(/blaze|phoenixfire|reform|ember_pact/.test(e.kind))return 'flame';if(/echo|rewind/.test(e.kind))return 'echo';if(/curse/.test(e.kind))return 'mark';if(/sonic|^beat$/.test(e.kind))return 'sonic';return impactCategory(e);}
const audibleEvents=new Set(['hit','block','wall','ko','skill','shot','charge','evo-activate','awakening-start','domain-start','domain-end','domain-cancel','hero-growth','part-hit','part-break','control-start','control-end','swap','return-complete','burning-start','domain-finisher-warning','domain-finisher-resolve']);
const importantMaterials=new Set(['heavy','wallslam','domain','finisher','awakening','burning']);
const quietIntervals={slash:40,bounce:155,flight:125,'summon-shot':115,charge:100};
const cueOverride={'burning-start':'burning','domain-start':'domain','domain-end':'domain-end','domain-cancel':'domain-end','domain-finisher-warning':'charge','domain-finisher-resolve':'finisher'};
const clamp=(v,low,high)=>Math.min(high,Math.max(low,v));

export function contactWeight(e){
  if(e.type!=='hit'&&e.type!=='part-hit')return 0;
  if(!(e.damage>0)||impactCategory(e)==='dot')return 0;
  if(Number.isFinite(e.impactStrength))return clamp(e.impactStrength,0,1);
  const impulse=Number.isFinite(e.impulse)?e.impulse:Math.hypot(e.impulse?.x||0,e.impulse?.y||0);
  return clamp(Math.max(e.damage/(e.initialMaxHp||300)*5,impulse/320),0,1);
}

export function playCombatSound(e,owner=currentOwner(),arenaWidth){
  const state=owners.get(owner),p=state?.options;
  if(owner!==currentOwner()||!p?.sound||!(p.volume*p.sfxVolume>0)||hidden()||context?.state!=='running'||e.kind==='pressure'||!audibleEvents.has(e.type))return;
  if((e.type==='hit'||e.type==='part-hit')&&!(e.damage>0))return;
  const material=cueOverride[e.type]||soundCategory(e),recipe=SOUND_RECIPES[material];if(!recipe||material==='dot')return;
  const now=performance.now(),key=`${e.matchId||''}/${e.rootAttackId||e.eventId||e.seq}/${material}`;
  if(state.roots.has(key)||now-(state.intervals.get(material)??-Infinity)<(quietIntervals[material]||65))return;
  const priority=Math.max(effectPriority(e),importantMaterials.has(material)?5:0);
  while(voices.size>=FEEDBACK_LIMITS.sfxVoices||[...nodes].filter(n=>!n.music).length+recipe.length>FEEDBACK_LIMITS.sfxNodes){
    const victim=[...voices].filter(v=>v.priority<priority).sort((a,b)=>a.priority-b.priority)[0];
    if(!victim){dropped++;return;}for(const node of victim.nodes)node.stop();voices.delete(victim);
  }
  state.roots.set(key,now);if(state.roots.size>256)state.roots.delete(state.roots.keys().next().value);state.intervals.set(material,now);
  const weight=contactWeight(e),heavy=material==='heavy'||material==='wallslam'||material==='blast';
  const variation=(1+((e.seq||0)%5-2)*.011)*(heavy?1-.16*weight:1);
  const strength=e.type==='hit'?.72+.45*weight:1;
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
  for(const layer of recipe)voice.nodes.push(synth(owner,layer,gain,variation,false,completed,panNode||compressor));
}

// Vibration is a separate opt-in and works when sound is muted. It follows the
// one foreground arena, with no pulses for attrition, decorative FX, or misses.
export function hapticPattern(event){
  if(event.type==='ko')return [27,26,40];
  if(event.type==='block'&&event.blocked>0)return [11];
  if(event.type!=='hit'||!(event.damage>0)||impactCategory(event)==='dot')return null;
  const weight=contactWeight(event),material=soundCategory(event);
  if(material==='wallslam')return [16,20,Math.round(15+17*weight)];
  if(material==='heavy'||weight>=.66)return [Math.round(17+27*weight)];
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
  const pattern=hapticPattern(event);
  if(!pattern)return false;
  const key=[event.matchId||'',event.type,event.rootAttackId??event.eventId??event.seq,event.targetId??''].join('/');
  const now=performance.now();
  if(state.hapticRoots.has(key)||now-state.lastHaptic<(event.type==='ko'?120:220))return false;
  try{if(!nav.vibrate(pattern))return false;}catch{return false;}
  state.hapticRoots.add(key);
  if(state.hapticRoots.size>128)state.hapticRoots.delete(state.hapticRoots.values().next().value);
  state.lastHaptic=now;
  state.pulseUntil=now+pattern.reduce((sum,ms)=>sum+ms,0);
  return true;
}

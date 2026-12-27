import {createHash} from 'node:crypto';
import {ensure} from '../../packages/protocol/index.js';
import {validateReplayRecord,REPLAY_FRAME_ENCODING} from '../../packages/replay/frame-codec.js';
import {unpackFrame,packFrame} from './replay-record.js';
import {createObserver,orderMoments} from './moment-rules324.js';

export const MAX_CLIP=512*1024,MAX_TOTAL=16*1024*1024;
export const showSettings=Object.freeze({showreel:'best1',showScope:'finals'});
export function checkShow(settings) {
  ensure(['off','best1','top3'].includes(settings.showreel)&&['finals','allOfficial'].includes(settings.showScope),'명장면 설정을 확인하세요.');
}
const games=new WeakMap();
const rows=new Set();
let bytes=0;
export function usage(room){
  const list=room?.reel?.cards??[];
  return {total:bytes,room:list.reduce((n,c)=>n+(c.buffer?.length??0),0),videos:rows.size};
}
function release(c){
  if(!rows.delete(c))return;
  bytes-=c.buffer.length;c.buffer=null;
}
function keep(card,buffer){
  if(buffer.length>MAX_CLIP)return;
  // Prefer retaining active classes. Set order breaks equal scores by age.
  while(bytes+buffer.length>MAX_TOTAL){
    let victim;
    for(const c of rows)if(!victim||c.finished&&!victim.finished||
      c.finished===victim.finished&&c.score<victim.score)victim=c;
    release(victim);
  }
  card.buffer=buffer;bytes+=buffer.length;rows.add(card);
}
export function clearReel(room){
  if(room.reel)for(const c of room.reel.cards)release(c);
  room.reel=null;
}
export function beginReel(room){
  clearReel(room);
  const {showreel,showScope}=room.settings;
  if(!showreel||showreel==='off')return;
  room.reel={run:room.runId,scope:showScope,limit:showreel==='top3'?3:1,cards:[],serial:0};
}
export function finishReel(room){
  if(room.reel){
    room.reel.closed=true;
    for(const c of room.reel.cards)c.finished=true;
  }
}
export function markGame(room,a,where='league'){
  const r=room.reel;
  if(!r||r.closed||r.run!==room.runId||where==='league'&&r.scope!=='allOfficial'||games.has(a))return;
  const team=where==='team'?room.teamFinal:null;
  const cup=where==='cup'?room.competition:null;
  const mode=team?(team.tournament?'duoCup':'blackWhite'):cup?'cup':a.duo?'duo':'league';
  const m=team?.current??cup?.bracket.find(x=>x.id===a.id);
  if(m?.bye)return;
  const meta={key:[r.run,mode,a.id,m?.attempts??1].join('/'),mode,finals:!!m,
    final:!!m&&(mode==='blackWhite'?m.kind==='captain':m.roundSize===2),
    order:m?.order??(cup?cup.bracket.indexOf(m):++r.serial)};
  games.set(a,{observer:createObserver(meta),run:r.run});
}
export function trackMoment(room,a,where){
  if(!room.reel||room.reel.closed)return;
  try{
    if(!games.has(a))markGame(room,a,where);
    games.get(a)?.observer?.step(a);
  }catch{games.set(a,{failed:true});}
}

export function windowTicks(tick,end){
  const fromTick=Math.max(0,Math.min(tick-270,end-360));
  return {fromTick,toTick:Math.min(end,fromTick+360),focusTick:tick};
}
const project=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
const frameFields='id mode width height inset tick domain limitTicks combatVersion burningStartTick burning burningMultiplier contacts rulesetId buildVersion contentVersion economyVersion abilityRevision done reason'.split(' ');
const ballFields='id name classId level prestige finalBulkPick tier element ballId path ballName portraitKey glyph traitId teamId slot elimination elimTick cycleGoals totalGoals goalEliminations targetId signature riskDamage four six phiSpin link317 superArmor resource hero tacticResource evolution awakeningState renderMode awakening x y vx vy kx ky r hp maxHp alive angle charge lastHit flinchUntil rank kills killedById killedByName cause teleportedAt aim rage status dash'.split(' ');
const eventFields='seq eventId tick type kind sourceId targetId source target x y nx ny x2 y2 damage blocked impulse element reasonTags procDepth attackId rootAttackId abilityId phase strike decisive impactKind impactGrade reflected contactEpisodeId cause killedById lethalKind lethalAttackId ownerId teamId bodyContact grade prize count goals totalGoals holderId bombId result b s o swingId struck angle duration until stage power direction comboIndex wallContact'.split(' ');
// Nested rendering primitives come exclusively from the public arena projection.
// Fail closed on unrelated fields, including nested extensions of older snapshots.
function scrub(k,v){return /password|token|session|bank|question|answer|receipt|command|inputLog|frozenBuild/i.test(k)?undefined:v;}
function extract(card,record){
  const {fromTick,toTick,clipId}=card;
  const frames=[],events=[],ids=new Set();
  const source=record.frames;
  const start=source.findLastIndex(f=>f.tick<=fromTick);
  if(start<0||source.at(-1).tick<toTick)throw Error('missing replay boundary');
  function collect(e){
    if(e.tick<fromTick||e.tick>toTick||!e.eventId||ids.has(e.eventId))return;
    ids.add(e.eventId);events.push(project(e,eventFields));
  }
  // Cup recordings have an overlapping cue window for playback only. It is
  // never used for selection, which is driven by the authoritative tickEvents.
  for(const sample of source.slice(start)){
    if(sample.tick>toTick)break;
    const raw=unpackFrame(sample);
    if(!record.events)raw.cueWindow?.forEach(collect);
    const clean={...project(raw,frameFields),balls:raw.balls.map(b=>project(b,ballFields)),objects:raw.objects,events:[]};
    if(raw.outcome)clean.outcome=project(raw.outcome,['winnerId','winnerTeamId','reason','draw']);
    frames.push(packFrame(JSON.parse(JSON.stringify(clean,scrub))));
  }
  if(record.events)record.events.forEach(collect);
  else if(frames.at(-1)?.tick<toTick){
    const next=source.find(f=>f.tick>toTick);
    if(next)unpackFrame(next).cueWindow?.forEach(collect);
  }
  events.sort((a,b)=>a.tick-b.tick||a.seq-b.seq);
  const clip={matchId:clipId,frameEncoding:REPLAY_FRAME_ENCODING,frames,events,fromTick,toTick};
  const info=validateReplayRecord(clip);
  if(info.bytes>MAX_CLIP)throw Error('clip too large');
  return Buffer.from(JSON.stringify(clip,scrub));
}
export function saveMoment(room,a,record){
  const state=games.get(a);
  if(!state?.observer)return;
  games.delete(a);
  const r=room.reel;
  if(!r||r.run!==state.run||r.closed||!a.done||!(a.duo?a.outcome?.winnerTeamId:a.outcome?.winnerId)||a.outcome.draw||
     a.eventOverflow||record?.recordLimited||!record?.frames?.length)return;
  try{
    const pick=state.observer.best();
    if(!pick||r.cards.some(c=>c.key===pick.key))return;
    const card={...pick,...windowTicks(pick.tick,a.tick),finished:false,
      clipId:createHash('sha256').update(JSON.stringify([pick.key,pick.eventId,pick.ruleId])).digest('hex').slice(0,24),
      publicActors:a.balls.filter(b=>b.id===pick.actor||b.id===pick.target)
        .sort((b,c)=>Number(c.id===pick.actor)-Number(b.id===pick.actor))
        .map(({name,classId,level,prestige})=>({name,classId,level,prestige}))};
    r.cards.push(card);r.cards.sort(orderMoments);
    if(r.cards.length>r.limit)release(r.cards.pop());
    if(r.cards.includes(card))keep(card,extract(card,record));
  }catch{ /* The score is already final. A codec failure leaves a public card only. */ }
}
export function reelSummary(room){
  const r=room.reel;
  return r?.closed&&r.run===room.runId&&r.cards.length?{moments:r.cards.map((c,i)=>({
    ...project(c,['clipId','ruleId','title','mode','final','publicActors','fromTick','toTick','focusTick']),
    rank:i+1,available:!!c.buffer
  }))}:{};
}
export function readMoment(room,p,msg){
  const r=room.reel;
  ensure(room.phase==='RESULTS'&&!room.closed&&r?.closed&&msg.runId===room.runId&&r.run===room.runId&&
    msg.phaseRevision===room.phaseRevision&&msg.connectionEpoch===p.epoch&&room.members().includes(p)&&
    !['matchId','fromTick','toTick','code','range','startTick','endTick'].some(k=>k in msg),'지금은 볼 수 없습니다.');
  const c=r.cards.find(x=>x.clipId===msg.clipId);
  ensure(c?.buffer,'명장면 카드로 확인하세요.');
  return JSON.parse(c.buffer.toString('utf8'));
}

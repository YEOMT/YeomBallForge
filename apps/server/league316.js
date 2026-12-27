import {rememberLeagueBalls} from './championship.js';
import {markGame,saveMoment} from './showreel324.js';
import {recordBattle} from './battle-awards.js';
import {randomUUID,randomInt,createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {createArena} from '../../packages/sim/index.js';
import {ensure} from '../../packages/protocol/index.js';
import {validateReplayRecord,REPLAY_FRAME_ENCODING} from '../../packages/replay/frame-codec.js';
import {recordedFrames} from './replay-record.js';
export const DUO_LIMIT=4;
export const DUO_FRAME_INTERVAL=12;
export function startDuoMatch(r,inv){
  if(r.active.size>=DUO_LIMIT||!r.makeRoomForMatch())return false;
  const {room}=r;
  ensure(room.duo.enabled&&room.phase==='ACTIVE'&&!room.paused&&r.clockMs<r.endAt&&
    room.duo.invites.ready.has(inv)&&inv.accepted.size===4&&!room.duo.invites.invalid(inv),'대결이 변경됐어요.');
  const id=randomUUID(),seed=randomInt(0x100000000);
  const builds=structuredClone(inv.builds);
  const arena=createArena(builds,{id,seed,mode:'duo',duoParty:true,outcomePolicy:'ranking',limitTicks:2400});
  const match={id,seed,arena,builds,ratings:inv.ratings,duoIds:inv.duoIds,startedAt:r.clockMs,
    playAt:r.clockMs+3000,kind:'duo',frames:[],events:[],lastSeq:0,status:'playing',
    summary:null,rawBytes:8192,storageBytes:8192,maxDecodedFrameBytes:0,recordLimited:false};
  markGame(room,arena);
  r.recordFrame(match);
  ensure(!match.recordLimited,'전투 기록을 준비하지 못했어요.');
  const entries=inv.seats.map((p,i)=>p.ai?null:p.inventory.slots[builds[i].slotId]);
  ensure(entries.every((b,i)=>inv.seats[i].ai||(b&&!b.locked)),'출전 공이 변경됐어요.');
  for(const [i,p] of inv.seats.entries())if(!p.ai){
    const b=entries[i];
    b.locked=true;b.revision++;
    p.currentMatch=id;r.pendingEndings.delete(p.id);
  }
  r.active.set(id,match);
  r.version++;
  r.metrics.maxActive=Math.max(r.metrics.maxActive,r.active.size);
  if(!room.teacher.focus)room.teacher.focus=id;
  return true;
}

// No reader may infer a team from the representative winner's ID. Both
// advancing the cup and settling the league consume this same outcome.
export function sealDuo(r,m,extra={}){
  const {arena:a,builds,frames,events}=m;
  const outcome=a.outcome;
  ensure(a.done&&['A','B'].includes(outcome?.winnerTeamId)&&!a.eventOverflow&&!m.recordLimited,'유효한 듀오 판정이 없습니다.');
  let frame;
  for(const sample of recordedFrames(frames)){
    ensure(sample.tick===(frame?Math.min(frame.tick+DUO_FRAME_INTERVAL,a.tick):0)&&sample.mode==='duo'&&
      sample.balls.length===4&&sample.balls.every((b,i)=>b.id===builds[i].id),'듀오 프레임 누락');
    frame=sample;
  }
  ensure(frame?.done&&frame.tick===a.tick&&JSON.stringify(frame.outcome)===JSON.stringify(outcome),'듀오 종료 판정 불일치');
  const finalHash=createHash('sha256').update(JSON.stringify({frame,events,outcome})).digest('hex');
  const participants=builds.map(({id,name,ai},i)=>({id,name,ai:Boolean(ai),teamId:i<2?'A':'B',slot:['A1','A2','B1','B2'][i]}));
  const players=builds.map((b,i)=>({...b,...participants[i],...outcome.players?.find(p=>p.id===b.id),
    hp:Math.max(0,a.balls[i].hp),maxHp:a.balls[i].maxHp,
    ...(m.deltas?{delta:m.deltas[i>>1],ratingBefore:m.ratings[i>>1],ratingAfter:m.ratings[i>>1]+m.deltas[i>>1]}:{})}));
  const summary={matchId:a.id,mode:'duo',status:'complete',durationTicks:a.tick,reasonCode:outcome.reason,
    ...outcome,outcome,participants,players,finalHash,...extra};
  const replay={matchId:a.id,frameEncoding:REPLAY_FRAME_ENCODING,frames,events,finalHash,summary,
    ...(extra.team?{team:extra.team}:{}),snapshot:{...r.versions,mode:'duo',duoParty:a.duoParty,duoVersion:1,frameInterval:DUO_FRAME_INTERVAL,
      packId:r.room.settings.packId,matchId:a.id,participants:builds.map(p=>p.id),frozenBuilds:builds,
      seed:m.seed,status:'complete',startTick:0,outcomePolicy:'ranking'}};
  const metrics=validateReplayRecord(replay);
  const bytes=deflateSync(JSON.stringify(replay),{level:1});
  ensure(bytes.length<=metrics.bytes,'원본 기록 저장 한도 초과');
  return {bytes,summary,frame,metrics};
}

export function commitDuo(r,m,voided,reason){
  const {room}=r;
  const players=m.builds.map(b=>room.students.get(b.id)).filter(Boolean);
  const winner=m.duoIds[m.arena.outcome?.winnerTeamId==='A'?0:1];
  let frame,bytes=Buffer.alloc(0),summary;
  if(!voided){
    r.recordFrame(m);
    const projected=room.duo.project(m.duoIds,winner);
    m.deltas=m.duoIds.map((id,i)=>projected.find(d=>d.id===id).rating-m.ratings[i]);
    const sealed=sealDuo(r,m,{duoIds:m.duoIds,winnerDuoId:winner});
    ({frame,bytes,summary}=sealed);
    m.recordMetrics=sealed.metrics;
    ensure(room.duo.settle(m.id,m.duoIds,winner),'이미 정산한 듀오 경기입니다.');
    r.lastWinAt=r.clockMs;
    r.broadcastHistory=[...r.broadcastHistory,m.id].slice(-12);
  }else{
    const participants=m.builds.map(({id,name})=>({id,name}));
    summary={matchId:m.id,mode:'duo',participants,players:participants,status:'void',reason,durationTicks:m.arena.tick};
  }
  r.completed.add(m.id);r.version++;
  if(summary.status==='complete'){
    rememberLeagueBalls(r,m.builds);
    summary.damageChart=recordBattle(room,m.arena);
  if(summary.status==='complete')saveMoment(room,m.arena,m);
  }
  m.summary=summary;m.status=summary.status;
  r.records.set(m.id,{bytes,summary,endedAt:r.clockMs});r.recordBytes+=bytes.length;
  for(const p of players){
    const b=m.builds.find(b=>b.id===p.id),slot=p.inventory.slots[b.slotId];
    if(slot?.instanceId===b.instanceId){slot.locked=false;slot.revision++;}
    p.currentMatch=null;p.matchReadyAt=r.clockMs+(voided?0:4500);
    p.recentMatches=[m.id,...p.recentMatches].slice(0,3);
    if(!voided){
      p.achievements.matches++;
      p.achievements.profiles=[...new Set([...p.achievements.profiles,b.classId])];
      const d=room.duo.forPlayer(p.id);
      p.ratingDelta=m.deltas[m.duoIds.indexOf(d.id)];
      p.bestRating=Math.max(p.bestRating,d.rating);
    }
  }
  r.active.delete(m.id);r.pruneRecords();
  if(room.teacher.focus===m.id){
    room.teacher.watchHoldUntil=r.clockMs+(voided?0:4500);players.push(room.teacher);
  }
  if(frame)frame={...frame,events:m.events.filter(e=>e.tick>=frame.tick-12).slice(-96)};
  for(const p of players)r.pendingEndings.set(p.id,{id:m.id,epoch:p.epoch,frame});
}

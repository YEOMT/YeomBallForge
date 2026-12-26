import {createHash} from 'node:crypto';
import {effectiveDisplayLevel, tierOf} from '../../packages/content/economy.js';
import {SIGNATURE_CLASSES, signatureName} from '../../packages/content/signature-v3.js';
import {signaturePreset, combatElement,signatureCombatFields, signatureReady} from '../../packages/content/signature-build.js';
import {LEAGUE_RULES, placementRating} from '../../packages/content/league.js';
import {ensure} from '../../packages/protocol/index.js';

const normal = Object.values(SIGNATURE_CLASSES).filter(c=>!c.hidden);
export const online = p=>Boolean(p?.ai || p?.socket?.readyState===1);
export const currentBall = p=>p.tournamentSelection || !p.inventory ? p.build : p.inventory.slots[p.inventory.battleSlotId];

// Independent streams. A shuffle, roster edit or rematch cannot advance combat or forge RNG.
export function drawStream(seed) {
  let sequence=0;
  return n=>{
    const bound=Math.floor(0x100000000/n)*n;
    let draw;
    do { draw=createHash('sha256').update(seed+'\0'+sequence++).digest().readUInt32LE(0); }
    while(draw>=bound);
    return draw%n;
  };
}
export function aiPolicy(seed) {
  const pick=drawStream('duo-ai:'+seed);
  const delta=[-1,0,0,1][pick(4)];
  const classId=normal[pick(normal.length)].id;
  const pattern=Array.from({length:7},()=>'abc'[pick(3)]).join('');
  return {delta,classId,pattern,awakening:'ab'[pick(2)],bulk:'abc'[pick(3)]};
}

export function aiBuild(policy,humanLevel) {
  const level=humanLevel===1?1:Math.max(1,Math.min(23,humanLevel+policy.delta));
  const build=signaturePreset(policy.classId,Math.min(level-1,19),policy.pattern,policy.awakening,
    Math.max(0,level-20),level===23?policy.bulk:null);
  ensure(signatureReady(build)&&!build.hidden,'AI 파트너의 출전 공을 확인하세요.');
  return build;
}

export function occupants(room,d) {
  const human=d.ids.map(id=>room.students.get(id)).find(Boolean);
  return d.ids.map(id=>{
    if(id!==d.botId)return room.students.get(id);
    const level=effectiveDisplayLevel(currentBall(human));
    const build=aiBuild(d.aiPolicy,level);
    return {id,name:'AI 파트너',ai:true,build,delta:effectiveDisplayLevel(build)-level};
  });
}

export function displayName(room,p) {
  if(p.ai)return p.name;
  let n=0,duplicate=false,number=0;
  for(const other of room.students.values()){
    n++;
    if(other.id===p.id)number=n;
    else if(other.name===p.name)duplicate=true;
  }
  return duplicate?p.name+' ('+number+')':p.name;
}

// Only the combat view travels. Do not include private receipts, candidates, slot history or quiz information.
export function combatant(room,p,ball=currentBall(p)) {
  const ai=Boolean(p.ai);
  return {...signatureCombatFields(ball),id:p.id,name:displayName(room,p),ai,
    slotId:ball.slotId??0,instanceId:ball.instanceId??p.id,generation:ball.generation??0,buildRevision:ball.revision??0,
    classId:ball.classId,profileId:ball.classId,level:ball.level,tier:tierOf(ball.level),ballId:ball.ballId,
    path:ball.path??null,element:combatElement(ball),traitId:ball.traitId??null};
}

export function seatView(room,p,b=currentBall(p)) {
  const ready=signatureReady(b),visible=ready?b:null;
  return {id:p.id,name:displayName(room,p),ai:Boolean(p.ai),online:online(p),waiting:!!p.waiting,absent:!!p.waiting,
    classId:visible?.classId??null,ballName:visible?signatureName(b.classId,b.level):'선택 중',
    ready,level:b?.level??0,prestige:b?.prestige??0,displayLevel:effectiveDisplayLevel(b),
    currentMatch:p.currentMatch??null,...(p.ai?{delta:p.delta}:{})};
}

// Projection is deliberately separate from commit. A corrupt/oversize recording cannot grant points.
export function initialRating(room,d) {
  const humans=d.ids.map(id=>room.students.get(id)).filter(Boolean);
  return Math.round(humans.reduce((sum,p)=>sum+placementRating(effectiveDisplayLevel(currentBall(p))),0)/humans.length);
}

export function scoreChanges(room,duos,ids,winner) {
  ensure(Array.isArray(ids)&&ids.length===2&&ids.every(id=>duos.has(id))&&ids[0]!==ids[1]&&ids.includes(winner),
    '두 듀오의 승패 기록을 확인하세요.');
  const sides=ids.map(id=>duos.get(id));
  const ratings=sides.map(d=>d.rating??initialRating(room,d));
  const winA=winner===ids[0];
  const delta=Math.round(LEAGUE_RULES.k*(Number(winA)-1/(1+10**((ratings[1]-ratings[0])/400))));
  const step=winA?Math.max(1,delta):Math.min(-1,delta);
  return new Map(sides.map((d,i)=>{
    const won=d.id===winner;
    const prior=d.opponents.get(ids[1-i])??0;
    const credit=prior<LEAGUE_RULES.perOpponent&&d.activityPoints<LEAGUE_RULES.maxCredits*LEAGUE_RULES.perMatch;
    return [d.id,{rating:ratings[i]+(i?-step:step),activityPoints:d.activityPoints+(credit?LEAGUE_RULES.perMatch:0),
      wins:d.wins+Number(won),losses:d.losses+Number(!won),officialMatches:d.officialMatches+1}];
  }));
}

export function standings(room,duos,changes=new Map()) {
  const rows=[...duos.values()].map(d=>{
    const stats=changes.get(d.id)??d;
    const rating=stats.rating??initialRating(room,d);
    const seats=occupants(room,d).map(p=>seatView(room,p));
    return {id:d.id,duoId:d.id,name:seats.map(s=>s.name).join(' × '),seats,rating,
      activityPoints:stats.activityPoints,leagueScore:rating+stats.activityPoints,wins:stats.wins,losses:stats.losses,
      officialLeagueMatches:stats.officialMatches,forfeit:!!d.forfeit,
      eligible:!d.forfeit&&seats.every(s=>!s.waiting),level:Math.max(...seats.map(s=>s.level))};
  });
  rows.sort((a,b)=>b.leagueScore-a.leagueScore||b.rating-a.rating||b.wins-a.wins||
    duos.get(a.id).tie-duos.get(b.id).tie||a.id.localeCompare(b.id));
  rows.forEach((r,i)=>r.rank=i+1);
  return rows;
}

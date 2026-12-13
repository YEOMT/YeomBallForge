import {attackName} from './attack-names.js';
export {attackName};

const rounded=v=>Math.round(v*10)/10;
const sum=(events,key)=>rounded(events.reduce((total,e)=>total+(Number(e[key])||0),0));
const idOf=e=>e.eventId??e.seq;
function identity(e,builds){
  return {sourceId:e.sourceId,targetId:e.targetId,kind:e.kind,name:attackName(e,builds),
    ...(e.abilityId?{abilityId:e.abilityId}:{}),...(e.domainId?{domainId:e.domainId}:{}),
    ...(e.reflected?{reflected:true,creatorId:e.creatorId}:{})};
}
const one=(e,builds)=>e?{...identity(e,builds),eventId:idOf(e),tick:e.tick,damage:rounded(e.damage)}:null;

export function summarizeEvents(events,playerId,builds=[]) {
  const seen=new Set(),own=[],incoming=[],hits=[],blocks=[],groups=new Map();
  let largest=null,lastHit=null;
  for(const e of events){
    const id=idOf(e);
    if(id!=null&&seen.has(id))continue;
    if(id!=null)seen.add(id);
    if(e.sourceId===playerId){
      own.push(e);
      if(e.type==='block'&&e.blocked>0)blocks.push(e);
    }
    if(e.type!=='hit'||!(e.damage>0))continue;
    if(e.targetId===playerId){
      incoming.push(e);
      if(!largest||e.damage>largest.damage)largest=e;
    }
    if(e.sourceId!==playerId)continue;
    hits.push(e);
    if(!lastHit||e.tick>=lastHit.tick)lastHit=e;
    const key=JSON.stringify([e.targetId,e.abilityId,e.domainId,e.kind,!!e.reflected,e.creatorId]);
    let row=groups.get(key);
    if(!row){row={...identity(e,builds),count:0,damage:0,eventIds:[]};groups.set(key,row);}
    row.count++;row.damage+=e.damage;row.eventIds.push(id);
  }
  const details=[...groups.values()].sort((a,b)=>b.damage-a.damage);
  for(const row of details)row.damage=rounded(row.damage);
  const highlights=details.slice(0,2);
  if(blocks.length)highlights.push({kind:'block',count:blocks.length,blocked:sum(blocks,'blocked'),eventIds:blocks.map(idOf)});
  else if(largest)highlights.push({kind:'largest-hit',damage:rounded(largest.damage),sourceId:largest.sourceId,eventIds:[idOf(largest)]});
  return {damage:sum(hits,'damage'),received:sum(incoming,'damage'),blocked:sum(blocks,'blocked'),
    directHits:hits.filter(e=>e.reasonTags?.includes('direct')).length,wallDamage:sum(hits.filter(e=>e.kind==='wallslam'),'damage'),
    skills:own.filter(e=>e.type==='skill').length,traits:own.filter(e=>e.type==='trait').length,healed:sum(own.filter(e=>e.type==='heal'),'healing'),
    highlights,details,largestIncoming:one(largest,builds),lastHit:one(lastHit,builds)};
}

export function eventSummary(x){
  return (x.name||attackName(x))+(x.count!=null?' '+x.count+'회':'')+
    (x.damage!=null?' · 피해 '+x.damage:'')+(x.blocked!=null?' · 방어량 '+x.blocked:'');
}

const tieRules={hp_ratio:'잔여 체력 비율',effective_damage:'유효 피해 비율',pre_lethal_hp:'치명타 직전 체력',
  max_root_damage:'최대 단일 공격',effective_roots:'유효 타격 수',first_hit_tick:'첫 유효 타격',seeded_order:'경기 전 시드 순서'};
export function matchMoment(match,playerId){
  if(match?.status==='void'||match?.result==='void')return {method:'무효',scene:'무효 경기 · 점수 변동 없음',attack:''};
  const players=match?.players??[],winner=players.find(p=>p.id===match.winnerId);
  const name=match?.participants?.find(p=>p.id===match.winnerId)?.name||winner?.name||'승자';
  const me=players.find(p=>p.id===playerId)??match?.summary;
  const move=(me?.highlights??[]).find(x=>x.damage>0&&x.kind!=='largest-hit'&&(!x.sourceId||x.sourceId===playerId));
  const attack=move?eventSummary(move):'';
  const rule=tieRules[match?.tieRule];
  const method=match?.reasonCode==='ko'?'KO':match?.reasonCode==='decision_time'?'시간 판정':
    match?.reasonCode==='decision_double_ko'?'동시 타격 판정':'경기 종료';
  let scene=match?.reason||'';
  if(winner&&method==='KO'){
    if(Number.isFinite(winner.hp))scene=name+' 승리 · 남은 HP '+rounded(winner.hp);
    else if(Number.isFinite(winner.damage))scene=name+' 승리 · 유효 피해 '+winner.damage;
  }else if(winner&&rule)scene=name+' · '+rule+' 우위';
  return {method,scene,attack};
}

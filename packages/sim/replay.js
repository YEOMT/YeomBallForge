import {attackName,attackKey,castIdentity,resolveCast} from './attack-names.js';
export {attackName};

// Track executed roots separately from hit events. Tournament duels have no
// stored replays, so retain totals and only the last four seconds of entries.
export function resultLedger(builds){
  const moves=new Map(),recent=[],seen=new Set(),casts=new Set();
  const trim=tick=>{while(recent.length&&recent[0].tick<tick-240)recent.shift();};
  function consume(events){
    for(const e of events){
      const id=idOf(e);
      if(id!=null&&seen.has(id))continue;
      if(id!=null)seen.add(id);
      const hit=e.type==='hit'&&e.damage>0,block=e.type==='block'&&e.blocked>0;
      const cast=resolveCast(e,builds);
      if(cast||hit){
        const key=JSON.stringify([e.sourceId,attackKey(e,builds)]);
        let move=moves.get(key);
        if(!move){
          move={sourceId:e.sourceId,name:attackName(e,builds),hits:0,casts:0,damage:0};
          moves.set(key,move);
        }
        if(cast){
          const root=castIdentity(e,builds);
          if(!casts.has(root)){casts.add(root);move.casts++;}
        }
        if(hit){move.hits++;move.damage+=e.damage;}
      }
      if(!hit&&!block)continue;
      // A block is emitted by the defender, in the opposite direction to a hit.
      recent.push({tick:e.tick,sourceId:block?e.targetId:e.sourceId,targetId:block?e.sourceId:e.targetId,
        name:block?({absorb:'흡수',evade:'회피'}[e.kind]||'방어'):attackName(e,builds),
        ...(block?{blocked:rounded(e.blocked)}:{damage:rounded(e.damage)})});
      trim(e.tick);
    }
  }
  function finish(tick){
    trim(tick);
    const top=builds.flatMap(({id})=>[...moves.values()].filter(m=>m.sourceId===id&&m.hits)
      .sort((a,b)=>b.damage-a.damage).slice(0,3).map(m=>({...m,damage:rounded(m.damage)})));
    return {top,recent:recent.slice()};
  }
  return {consume,finish};
}

export function claritySummary(events,builds,tick){
  const ledger=resultLedger(builds);
  ledger.consume(events);
  return ledger.finish(tick);
}
const amount=(label,value,format)=>{const n=format(value);return n?' · '+label+' '+n:'';};
export const moveText=(m,format=String)=>m.name+' · '+(m.casts?'시전 '+m.casts+'회 · ':'')+m.hits+'타'+amount('피해',m.damage,format);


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

export function eventSummary(x,format=String){
  return (x.name||attackName(x))+(x.count!=null?' '+x.count+'회':'')+
    (x.damage!=null?amount('피해',x.damage,format):'')+(x.blocked!=null?amount('방어량',x.blocked,format):'');
}

const tieRules={hp_ratio:'잔여 체력 비율',effective_damage:'유효 피해 비율',pre_lethal_hp:'치명타 직전 체력',
  max_root_damage:'최대 단일 공격',effective_roots:'유효 타격 수',first_hit_tick:'첫 유효 타격',seeded_order:'경기 전 시드 순서'};
export function matchMoment(match,playerId,format=String){
  if(match?.status==='void'||match?.result==='void')return {method:'무효',scene:'무효 경기 · 점수 변동 없음',attack:''};
  const players=match?.players??[],winner=players.find(p=>p.id===match.winnerId);
  const name=match?.participants?.find(p=>p.id===match.winnerId)?.name||winner?.name||'승자';
  const me=players.find(p=>p.id===playerId)??match?.summary;
  const move=(me?.highlights??[]).find(x=>x.damage>0&&x.kind!=='largest-hit'&&(!x.sourceId||x.sourceId===playerId));
  const best=match?.clarity?.top.find(m=>m.sourceId===playerId);
  const attack=best?moveText(best,format):move?eventSummary(move,format):'';
  const rule=tieRules[match?.tieRule];
  const method=match?.reasonCode==='golden_goal'?'3골':match?.reasonCode==='ko'?'KO':match?.reasonCode==='decision_time'?'시간 판정':
    match?.reasonCode==='decision_double_ko'?'동시 타격 판정':'경기 종료';
  let scene=match?.reason||'';
  if(method==='3골')scene=name+' 3골 승리';
  else if(winner&&method==='KO'){
    if(Number.isFinite(winner.hp))scene=name+' 승리 · 남은 HP '+rounded(winner.hp);
    else if(Number.isFinite(winner.damage))scene=name+' 승리'+amount('유효 피해',winner.damage,format);
  }else if(winner&&rule)scene=name+' · '+rule+' 우위';
  return {method,scene,attack};
}

import {battleMoments} from '../../packages/sim/moments324.js';
// Keep only the current lesson's per-student totals. Replays expire independently.
const timeMin=(old,t)=>old==null?t:Math.min(old,t);
export function recordBattle(room,a){
  if(!a?.done||!a.outcome?.winnerId||a.outcome.draw)return;
  const book=room.battleBook??={seen:new WeakMap(),totals:new Map()};
  if(book.seen.has(a))return book.seen.get(a);
  const chart=a.balls.map(b=>({id:b.id,name:b.name,damage:Math.round(b.damage||0),
    ...(a.sig?{moments:battleMoments(a,b)}:{}),
    ...(b.riskDamage?{riskDamage:Math.round(b.riskDamage)}:{}),
    ...(['three-outs','self-bomb','ally-bomb'].includes(b.cause)?{ruleLoss:b.cause}:{}),
    ...(a.sig?{element:b.element}:{}),...(a.duo?{team:b.teamId,
      teamDamage:a.outcome.teams?.[b.teamId]?.effectiveDamage}:{})}));
  book.seen.set(a,chart);
  for(const b of a.balls){
    const player=room.students.get(b.id);
    if(!player||player.ai)continue;
    const r=book.totals.get(b.id)??{id:b.id,name:b.name,dealt:0,taken:0,hit:0};
    book.totals.set(b.id,r);
    r.dealt+=b.damage||0;
    r.taken+=b.receivedDamage||0;
    r.hit=Math.max(r.hit,b.largestHit||0);
    const won=a.duo?b.teamId===a.outcome.winnerTeamId:b.id===a.outcome.winnerId;
    if(!won&&b.elimTick!=null)r.loss=timeMin(r.loss,b.elimTick);
    for(const enemy of a.balls){
      if(enemy===b||a.duo&&enemy.teamId===b.teamId)continue;
      if(enemy.killedById===b.id&&enemy.elimTick!=null)r.ko=timeMin(r.ko,enemy.elimTick);
    }
    if(!a.duo&&a.outcome.reason==='golden_goal'){
      if(won)r.ko=timeMin(r.ko,a.tick);
      else r.loss=timeMin(r.loss,a.tick);
    }
  }
  return chart;
}

export function battleAwards(room){
  const rows=Array.from(room.battleBook?.totals.values()??[]);
  const awards=[];
  for(const key of ['dealt','taken','hit','ko','loss','peace']){
    const low=['ko','loss','peace'].includes(key);
    const field=key==='peace'?'dealt':key;
    const candidates=rows.filter(r=>r[field]!=null&&(low||r[field]>0));
    if(!candidates.length)continue;
    const value=(low?Math.min:Math.max)(...candidates.map(r=>r[field]));
    const winners=candidates.filter(r=>r[field]===value).map(r=>r.id);
    awards.push({key,winners,value});
  }
  return awards;
}

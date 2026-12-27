// References into an existing authoritative archive; no duplicate simulation.
export function buildHighlights(matchId,frames,events,health=frames){
  const final=frames.at(-1),last=final?.tick??0,rows=[];
  const add=(kind,label,e,extra={})=>{if(!e||!Number.isFinite(e.tick))return;const toTick=Math.min(last,Math.max(240,e.tick+60));rows.push({id:`${matchId}:${kind}:${e.seq}`,matchId,kind,label,fromTick:Math.max(0,toTick-240),toTick,eventIds:[e.eventId??`${matchId}:${e.seq}`],rootAttackIds:[e.rootAttackId].filter(Boolean),...extra});};
  const hits=events.filter(e=>e.type==='hit'&&e.damage>0);
  const clash=events.find(e=>e.type==='domain-partition'&&e.owners?.length>=2);
  if(clash)add('domain-clash','두 영역의 격돌',clash);
  const strongest=[...hits].filter(e=>e.sourceId&&e.sourceId!==e.targetId&&e.kind!=='pressure').sort((a,b)=>b.damage-a.damage)[0];
  if(strongest)add('impact','가장 큰 실제 타격',strongest,{damage:strongest.damage});
  const wall=hits.filter(e=>e.kind==='wallslam').sort((a,b)=>b.damage-a.damage)[0];
  if(wall)add('wallslam','강타 → 벽 충돌',wall,{damage:wall.damage});
  const reflection=hits.filter(e=>e.reflected&&e.creatorId&&e.creatorId!==e.sourceId&&e.sourceId!==e.targetId).sort((a,b)=>b.damage-a.damage)[0];
  if(reflection)add('reflection','되돌린 공격의 실제 적중',reflection,{damage:reflection.damage});
  const awakened=hits.find(e=>e.awakeningId||e.reasonTags?.includes('awakening'))??events.find(e=>e.type==='awakening-hit'&&e.damage>0);
  if(awakened)add('awakening','영역 각성 적중',awakened,{damage:awakened.damage});
  const started=events.find(e=>e.type==='domain-start')??events.find(e=>e.type==='awakening-start');
  if(started&&!awakened)add('awakening-start','영역 각성 발동',started);
  const block=events.find(e=>e.type==='block'&&e.blocked>0&&hits.some(h=>h.sourceId===e.sourceId&&h.tick>e.tick&&h.tick-e.tick<=120));
  if(block){const counter=hits.find(h=>h.sourceId===block.sourceId&&h.tick>block.tick&&h.tick-block.tick<=120);add('counter','유효 방어 뒤 실제 타격',counter,{eventIds:[block.eventId,counter.eventId],rootAttackIds:[block.rootAttackId,counter.rootAttackId].filter(Boolean),blocked:block.blocked,damage:counter.damage});}
  let previous=null;
  for(const f of health){if(f.balls.length!==2)continue;const [a,b]=f.balls,diff=a.hp/a.maxHp-b.hp/b.maxHp;
    if(previous&&Math.abs(diff)>.08&&Math.sign(diff)!==Math.sign(previous.diff)&&f.tick-previous.tick<=300){const cause=[...hits].reverse().find(e=>e.tick<=f.tick&&e.tick>=previous.tick);if(cause){const ended=events.find(e=>e.type==='domain-end'&&e.tick<=cause.tick&&cause.tick-e.tick<=180);add('comeback',ended?'영역 종료 뒤 실제 역전':'실제 HP 우세 역전',cause);break;}}
    if(Math.abs(diff)>.08)previous={diff,tick:f.tick};
  }
  const survivors=final?.balls.filter(b=>b.alive&&b.hp>0)??[];
  if(final?.balls.length===2&&survivors.length===1){const winner=survivors[0],loser=final.balls.find(b=>b.id!==winner.id),cause=[...events].reverse().find(e=>e.type==='ko'&&e.sourceId===winner.id&&e.targetId===loser.id&&e.cause!=='pressure');if(winner.level<loser.level&&cause)add('lower-level-win','낮은 레벨의 결정적 승리',cause,{winnerLevel:winner.level+1,opponentLevel:loser.level+1});}
  const ko=[...events].reverse().find(e=>e.type==='ko');if(ko)add('ko',ko.cause==='pressure'?'전장 압박으로 경기 종료':'마지막 KO 장면',ko);
  const priority={'lower-level-win':10,comeback:9,reflection:8,'domain-clash':7,wallslam:6,impact:5,ko:4,awakening:3,counter:2,'awakening-start':1};
  return rows.filter(x=>x.toTick>x.fromTick).sort((a,b)=>(priority[b.kind]??0)-(priority[a.kind]??0)).slice(0,6);
}

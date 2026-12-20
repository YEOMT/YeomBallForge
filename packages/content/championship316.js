import {ensure} from '../protocol/index.js';
import {teamPlan} from './team-finals.js';

// Units are either permanent two-person teams or individual players. Only
// individual regulars may be paired here. Their officer selection is final.
export function championshipPlan(rows, paired=false) {
  const {teams}=teamPlan(rows,{paired});
  function line(team){
    const units=team.members.filter(x=>!x.reserve);
    const regulars=units.filter(x=>x.role==='regular');
    const games=[];
    if(paired) {
      for(const unit of regulars.reverse())games.push([unit]);
    } else {
      const single=regulars.length%2 ? regulars.shift() : null;
      while(regulars.length)games.push([regulars.shift(),regulars.pop()]);
      if(single)games.push([single]);
    }
    for(const kind of ['vice2','vice1','captain']){
      const officer=units.find(x=>x.role===kind);
      if(officer)games.push([officer]);
    }
    return games;
  }
  const black=line(teams[0]),white=line(teams[1]);
  const matches=black.map((units,i)=>{
    const kind=units[0].role;
    const ids=list=>list.flatMap(x=>paired?x.seats.map(s=>s.id):[x.id]);
    const blackIds=ids(units),whiteIds=ids(white[i]);
    ensure(white[i][0].role===kind&&blackIds.length===whiteIds.length,'양 팀 직책이 일치하지 않습니다.');
    return {order:i+1,kind,blackId:units[0].id,whiteId:white[i][0].id,blackIds,whiteIds,
      defaultPoints:kind==='regular'?units.length:kind==='captain'?3:2};
  });
  return {teams,matches};
}

// Top seeds occupy different halves, then quarters. A bye is a visible
// bracket cell, never a match, a student, or a free rating credit.
export function duoBracket(rows){
  ensure(rows.length>=2&&rows.length<=16&&new Set(rows.map(x=>x.id)).size===rows.length,'결선에 두 듀오 이상 필요합니다.');
  let seeds=[1,2];
  while(seeds.length<rows.length)seeds=seeds.flatMap(n=>[n,seeds.length*2+1-n]);
  const matches=[];
  let sources=seeds.map(n=>({id:rows[n-1]?.id??null}));
  while(sources.length>=2){
    const next=[];
    for(let i=0;i<sources.length;i+=2){
      const [a,b]=sources.slice(i,i+2);
      const bye=!a.from&&!b.from&&(!a.id||!b.id);
      const m={order:matches.length+1,roundSize:sources.length,kind:'cup',defaultPoints:0,
        blackId:a.id,whiteId:b.id,from:[a.from,b.from],bye};
      if(bye)m.winnerId=a.id||b.id;
      matches.push(m);
      next.push({id:m.winnerId??null,from:m.order});
    }
    sources=next;
  }
  return matches;
}

export function advanceBracket(matches,match){
  for(const m of matches)for(const [index,from] of m.from.entries()){
    if(from===match.order)m[index===0?'blackId':'whiteId']=match.winnerId;
  }
}
export function cupPodium(rows,matches){
  return rows.map(p=>{
    const lost=matches.find(m=>[m.blackId,m.whiteId].includes(p.id)&&m.winnerId!==p.id);
    const wins=matches.filter(m=>m.winnerId===p.id&&!m.bye&&!m.forfeit).length;
    return {...p,leagueRank:p.rank,rank:lost?lost.roundSize/2+1:1,wins};
  }).sort((a,b)=>a.rank-b.rank||a.leagueRank-b.leagueRank);
}

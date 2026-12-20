import {ensure,MAX_STUDENTS} from '../protocol/index.js';

function roster(id,rows,count){
  const starters=rows.slice(0,count);
  const captain=starters.slice().sort((a,b)=>b.displayLevel-a.displayLevel||
    a.leagueRank-b.leagueRank||(a.id<b.id?-1:a.id>b.id?1:0))[0];
  const vice=starters.filter(p=>p!==captain).slice(0,Math.min(2,Math.floor((count-1)/2)));
  const members=rows.map((p,i)=>{
    const reserve=i>=count;
    const role=reserve?'reserve':p===captain?'captain':vice.includes(p)?'vice'+(vice.indexOf(p)+1):'regular';
    return Object.freeze({...p,role,reserve});
  });
  return Object.freeze({id,members:Object.freeze(members)});
}

function order(team){
  // Each list is in league order. Reverse regulars and vice captains independently.
  const byRole=role=>team.members.filter(p=>p.role===role);
  return [...byRole('regular').reverse(),...byRole('vice2'),...byRole('vice1'),...byRole('captain')];
}

export function teamPlan(rows,{paired=false}={}){
  ensure(rows.length>=2&&rows.length<=MAX_STUDENTS&&new Set(rows.map(p=>p.id)).size===rows.length&&
    rows.every((p,i)=>p.id&&p.leagueRank===i+1&&Number.isInteger(p.displayLevel*(paired?2:1))&&p.displayLevel>=1&&p.displayLevel<=23),
    '팀전 구성 불가 · 참가자와 리그 순위를 확인하세요.');
  const black=[],white=[],count=Math.floor(rows.length/2);
  for(const row of rows)(row.leagueRank%4<=1?black:white).push(row);
  const teams=[roster('black',black,count),roster('white',white,count)];
  const visitors=order(teams[1]);
  const matches=order(teams[0]).map(({id,role},index)=>{
    ensure(visitors[index].role===role,'팀전 직책을 확인하세요.');
    return Object.freeze({order:index+1,kind:role,blackId:id,whiteId:visitors[index].id,
      defaultPoints:role==='regular'?1:role==='captain'?3:2});
  });
  return Object.freeze({teams:Object.freeze(teams),matches:Object.freeze(matches)});
}

export function validatePoints(kind,points){
  const low=kind==='captain'?2:1;
  ensure(['captain','vice1','vice2'].includes(kind)&&Number.isInteger(points)&&points>=low&&points<=low+3,
    '부대장전 1~4점, 대장전 2~5점으로 설정하세요.');
}

// Calculate first, publish only after the original replay is safely recorded.
export function scoreResult(score,match,winnerId){
  ensure(!match.resultCommitted&&match.lockedPoints!=null,'이미 정산했거나 시작하지 않은 경기입니다.');
  const winnerTeam=winnerId===match.blackId?'black':winnerId===match.whiteId?'white':null;
  ensure(winnerTeam,'팀전 승자 판정을 확인하세요.');
  return {winnerTeam,score:{...score,[winnerTeam]:score[winnerTeam]+match.lockedPoints}};
}

export function winnerForScore(score,captainWinner){
  ensure(['black','white'].includes(captainWinner),'대장전을 먼저 마치세요.');
  const tie=score.black===score.white;
  return {winnerTeam:tie?captainWinner:score.black>score.white?'black':'white',tieBreak:tie?'captain':'score',captainWinner};
}

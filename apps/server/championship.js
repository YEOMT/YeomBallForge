// Snapshot once, after draining and the final winner hold. No inventory,
// socket, presentation clock or re-simulation can change these medals.
import {finalist} from './cup-presentation.js';

export function rememberLeagueBalls(ranking,builds){
  const last=ranking.lastLeagueBalls??=new Map();
  for(const b of builds)last.set(b.id,finalist(b));
}

export function awardEntrants(room){
  const entries={};
  for(const [kind,rows] of Object.entries(room.awards)){
    const winner=rows[0];
    if(!winner)continue;
    const players=winner.seats??[winner];
    const cast=players.map(p=>{
      if(kind==='league')return room.ranking.lastLeagueBalls?.get(p.id);
      const b=room.competition?.byId.get(p.id)??room.teamFinal?.builds.get(p.id);
      return b&&finalist(b);
    });
    if(cast.every(Boolean))entries[kind]=cast;
  }
  return entries;
}
const freeze=rows=>Object.freeze(rows.map(row=>Object.freeze(row)));
export function championship(league,cup){
  const awards={};
  const eligible=league?.filter(p=>p.officialLeagueMatches>0);
  if(eligible)awards.league=freeze(eligible.slice(0,3).map(({id,name,rank,leagueScore,rating,activityPoints,seats},i)=>
    ({id,name,...(seats?{seats}:{}),rank:i+1,leagueRank:rank,leagueScore,rating,activityPoints})));
  if(cup)awards.tournament=freeze(cup.filter(p=>p.rank<=3).map(({id,name,rank,wins,seats})=>({id,name,rank,wins,...(seats?{seats}:{})})));
  if(eligible&&cup){
    const ranks=new Map(cup.map(p=>[p.id,p.rank]));
    const ordered=eligible.filter(p=>ranks.has(p.id)).map(p=>({
      id:p.id,name:p.name,...(p.seats?{seats:p.seats}:{}),leagueRank:p.rank,tournamentRank:ranks.get(p.id),sum:p.rank+ranks.get(p.id)
    })).sort((a,b)=>a.sum-b.sum||a.leagueRank-b.leagueRank||a.tournamentRank-b.tournamentRank||
      (a.id<b.id?-1:a.id>b.id?1:0));
    awards.combined=freeze(ordered.slice(0,3).map((row,i)=>({...row,rank:i+1})));
  }
  return Object.freeze(awards);
}

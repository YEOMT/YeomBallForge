export function combatTarget(b,players,locked){
  if(!b.teamId)return players.find(p=>p.id!==b.id);
  const target=locked??b.targetId;
  return players.find(p=>p.id===target&&p.alive&&p.teamId!==b.teamId);
}

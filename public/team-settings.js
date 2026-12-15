// Resolve older lobby snapshots without changing the server's mode or defaults.
export const finalLabels=Object.freeze({
  individual_tournament:'개인 토너먼트',
  black_white:'흑백 팀 결정전',
  league_only:'리그 순위로 종료'
});
export function finalModeFor(settings){
  if(Object.hasOwn(finalLabels,settings.finalMode))return settings.finalMode;
  return settings.finalTournament?'individual_tournament':'league_only';
}
export const isTeamRoom=room=>room?.settings?.mode==='ranking'&&room.settings.finalMode==='black_white';

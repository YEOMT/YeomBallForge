// Render server values only. Older replay records carry pure rating alone.
const number=n=>Number(n).toLocaleString('ko-KR');
const change=n=>(n>0?'+':'')+number(n);
export const leagueTotal=p=>number(p.leagueScore??p.rating??1000);
export const scoreParts=p=>p?.leagueScore==null?'':`<small class="league-parts">실력 ${number(p.rating)} + 참가 ${number(p.activityPoints)}</small>`;
export const scoreChange=p=>p?.leagueAfter==null?'':`<div class="league-change">
  <strong>리그점수 ${number(p.leagueAfter)} (${change(p.leagueDelta)})</strong>
  <small>실력 ${change(p.delta)} · 참가 ${change(p.activityDelta)}</small></div>`;

// Paid levels affect placement only. Never feed participation into Elo.
export const LEAGUE_RULES=Object.freeze({k:40,perLevel:5,perMatch:3,perOpponent:5,maxCredits:30});
export const placementRating=(level,signature=true)=>1000+(signature?LEAGUE_RULES.perLevel:8)*(level-1);

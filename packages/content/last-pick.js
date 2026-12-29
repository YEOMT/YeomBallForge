// The final roster carries only an ID. Live combat state belongs to each
// arena, never to the student's forge slot or the tournament's frozen copy.
export const LAST_PICKS=Object.freeze([
  {id:'last-stand',name:'최후의 저항',category:'방어',desc:'HP 20% 이하에서 슈퍼아머 2초 · 경기당 1회'},
  {id:'glass',name:'유리 대포',category:'공격',desc:'데미지 +25% · 최대 HP -15%'},
  {id:'giant',name:'거인의 심장',category:'방어',desc:'최대 HP +12% · 이동속도 -12%'},
  {id:'berserk',name:'광전사',category:'공격',desc:'잃은 HP에 따라 데미지 최대 +30%'},
  {id:'opener',name:'선제공격',category:'공격',desc:'첫 4초 데미지 +30%'},
  {id:'late',name:'후반의 지배자',category:'공격',desc:'15초 후 데미지 +20%'},
  {id:'fortress',name:'철벽',category:'방어',desc:'받는 공격 넉백 -40%'},
  {id:'accelerate',name:'가속 본능',category:'기동',desc:'벽에 튕길 때마다 이동속도 +3% · 최대 +24%'},
  {id:'execute',name:'결정타',category:'공격',desc:'HP 20% 이하인 적에게 데미지 +25%'},
  {id:'survive',name:'생존 본능',category:'방어',desc:'치명적인 적 공격을 HP 1로 버티기 · 경기당 1회'}
].map(Object.freeze));
export const LAST_PICK_IDS=Object.freeze(LAST_PICKS.map(p=>p.id));
const lookup=new Map(LAST_PICKS.map(p=>[p.id,p]));
export const lastPickById=id=>lookup.get(id)??null;

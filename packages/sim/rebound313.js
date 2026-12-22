import {bodyBudget} from './geometry313.js';

export const heatCap=c=>c.p(20)==='a'?6:5;
export function reboundPower(c){
  const {s,p}=c,h=s.state.heat;
  const extra=.03*((p(3)==='b')+(p(15)==='b'))+(h>=3&&p(9)==='b'?.05:0)+h*(c.b?.level===19&&h===heatCap(c)?1.10:1)*(
    .06+.006*((p(6)==='b')+(p(12)==='b'))+(s.public.awakeningPick==='b'?.01:0)+
    (p(18)==='b'?.0075:0)+(p(20)==='b'?.02:0));
  return 1+(h===heatCap(c)&&c.s.focus==='b'?.08:0)+extra*(h!==heatCap(c)?1:c.b.level<15?1.10:c.b.level<19?1.04:1.18);
}
export function consumeHeat(c){
  const st=c.s.state;
  if(st.heat)c.note('heat-release',{count:st.heat});
  st.heat=0;st.firstWall=c.p(20)==='c';st.spent=c.tick;
}
export function rebound(c,phase,e){
  const {s,p,b,tick}=c,st=s.state;
  const fast=s.public.awakeningPick==='a';
  if(phase==='init')Object.assign(st,{heat:0,firstWall:false,wall:-100});
  if(phase==='before'){
    const h=st.heat;
    st.drive=1+.03*((p(3)==='a')+(p(15)==='a'))+(h>=3&&p(9)==='a'?.03:0)+
      h*(.04+(p(6)==='a'?.01:0)+(fast?.01:0)+(p(18)==='a'?.005:0));
    st.recovery=1+(c.s.focus==='a'&&tick-st.wall<=30?.12:0)+(fast?.1:0)+(p(12)==='a'&&tick-st.wall<=30?.1:0);
  }
  if(phase==='wall'&&st.wall!==tick&&e.speed>0){
    st.wall=tick;
    st.heat=Math.min(heatCap(c),st.heat+(st.firstWall?2:1));
    st.firstWall=false;
    c.note('heat-bounce',{count:st.heat,x:e.x,y:e.y});
  }
  if(phase==='contact'){
    bodyBudget(c,e,c.D*(b.contactScale??1)*reboundPower(c));
    if(e.body&&st.heat===heatCap(c))e.body.reward317='heat';
    if(s.public.awakeningPick==='b'&&st.heat)c.kick(c.t,e.nx,e.ny,.08*e.J_actual);
    consumeHeat(c);
  }
}

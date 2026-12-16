import {shadow,shadowView} from './shadow313.js';
import {pantry,pantryView} from './pantry313.js';
import {scope,scopeView} from './scope313.js';
import {rebound,heatCap} from './rebound313.js';

export const fourAdapters=Object.freeze({sig_twin_shadow:shadow,sig_daldong:pantry,sig_shooter:scope,sig_rebound:rebound});
export function fourView(b){
  const c=b.sig.adapter,state=b.sig.state;
  if(state.shadow)return {shadow:shadowView(b,state.shadow)};
  if(state.pantry)return {pantry:pantryView(state.pantry)};
  if(state.scope)return {scope:scopeView(state.scope,c.tick)};
  return {heat:state.heat,max:heatCap(c),spent:state.spent,wall:state.wall};
}
export function defendFour(b,h,value){
  const c=b.sig.adapter,d=b.sig.state.pantry;
  if(d){
    if(c.zone()&&c.p(18)==='c')value*=.95;
    if(d.shield>0){
      const used=Math.min(value,d.shield);
      value-=used;d.shield-=used;
    }
  }
  if(b.classId==='sig_rebound'&&c.p(12)==='c'&&!['burn','poison','residualheat','spore311-dot'].includes(h.kind))value*=.97;
  return value;
}

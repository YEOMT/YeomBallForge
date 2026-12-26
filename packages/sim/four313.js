import {adapters323,view323,guard323} from './four323.js';
import {adapters321,view321,guard321} from './five321.js';
import {adapters315,view315,guard315} from './five315.js';
import {adapters314,view314,guard314} from './four314.js';
import {shadow,shadowView} from './shadow313.js';
import {pantry,pantryView} from './pantry313.js';
import {scope,scopeView} from './scope313.js';
import {rebound,heatCap} from './rebound313.js';

export const fourAdapters=Object.freeze({sig_twin_shadow:shadow,sig_daldong:pantry,sig_shooter:scope,sig_rebound:rebound,...adapters314,...adapters315,...adapters321,...adapters323});
export function fourView(b){
  const c=b.sig.adapter,state=b.sig.state;
  if(state.v323)return view323(c);
  if(state.v321)return view321(c);
  if(state.v315)return view315(c);
  if(state.v314)return view314(c);
  if(state.shadow)return {shadow:shadowView(b,state.shadow)};
  if(state.pantry)return {pantry:pantryView(state.pantry)};
  if(state.scope)return {scope:scopeView(state.scope,c.tick)};
  return {heat:state.heat,max:heatCap(c),spent:state.spent,wall:state.wall};
}
export function defendFour(b,h,value){
  const c=b.sig.adapter,d=b.sig.state.pantry;
  if(b.sig.state.v323)return guard323(c,value);
  if(b.sig.state.v321)return guard321(c,value);
  if(b.sig.state.v315)return guard315(c,h,value);
  if(b.sig.state.v314)return guard314(c,h,value);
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

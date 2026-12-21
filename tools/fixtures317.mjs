import {shuffled,randomStream} from '../packages/sim/random.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';

export const ids=Object.keys(SIGNATURE_CLASSES);
export const lanes=['aaaaaaa','bbbbbbb','ccccccc','abcabca','cbabacb','bcaabcc'];
export const core=['sig_pure_basic','sig_daldong','sig_golden','sig_eclosion','sig_golden_spin','sig_slot','sig_dice','sig_shooter','sig_pendulum'];

export function* fixtures(group,holdout=false,check=false){
  const add=holdout?100000000:check?50000000:0;
  for(const L of [10,16,20,23]){
    if(group==='duel'){
      for(let x=0;x<45;x++)for(let y=x+1;y<45;y++)for(let k=0;k<6;k++){
        const seed=31700000+100000*L+2000*x+10*y+k+add;
        yield {L,seed,k,p:[[x,(y+k)%6],[y,(x+5*k+1)%6]]};
      }
    }else if(group==='lanes'){
      if(L!==23)continue;
      for(const [i,id] of core.entries())for(let k=0;k<6;k++)for(let j=0;j<8;j++){
        const x=ids.indexOf(id);
        const y=(x+1+j*5)%45;
        yield {L,seed:7800000+i*1000+k*100+j+add,k,p:[[x,k],[y,(k+j)%6]]};
      }
    }else{
      const b=group==='B';
      for(let k=0;k<18;k++){
        const order=shuffled(ids.map((_,i)=>i),randomStream((b?29071343:9400013)+101*L+k+add));
        for(let n=0;n<45;n++)yield {L,seed:(b?29071000:9401000)+5000*L+100*k+n+add,k,n,
          p:(b?[0,5,14,30]:[0,1,3,7]).map((v,j)=>[order[(n+v)%45],(b?n+v+2*j+5*k:j+k)%6])};
      }
    }
  }
}

export function builds({p,L},preset=signaturePreset){
  return p.map(([x,i],j)=>({...preset(ids[x],Math.min(19,L-1),lanes[i],'ab'[i%2],Math.max(0,L-20),
    L===23?'abc'[i%3]:null),id:'p'+j,name:'p'+j}));
}
export function swap(list){const n=list.length/2;return [...list.slice(n),...list.slice(0,n)];}

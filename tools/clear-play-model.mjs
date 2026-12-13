// Independent package model updated only for the final Lv.17–20 policy, with explicit Lv.17 column.
// Node >= 22.12. No network, no game imports. Percentages refer to DISPLAY levels.
// node qa/economy-model.mjs > data/economy.csv
import assert from 'node:assert/strict';
const policies = [
  ['3.3.0',24,18,3,5],
  ['candidate_A',25,19,3.5,4],
  ['3.3.1',20,10,4,4],
  ['candidate_C',27,21,5,4]
];
// Each state carries both all paths (p) and paths with no offer so far (q).
// Re-entering a level is a new paid trial. Remaining tickets strictly decrease.
function solve([policy,x,y,z,h],start,N,protectAt) {
  const chance=[0,0,90,87,84,81,78,75,72,69,66,63,60,56,50,44,38,policy==='3.3.1'?25:30,x,y,z];
  const states=Array.from({length:N+1},()=>new Map());
  const end=new Float64Array(21), peak=new Float64Array(21);
  let seen=0;
  const add=(budget,l,m,used,p,q)=>{
    const key=(l*21+m)*2+Number(used);
    let s=states[budget].get(key);
    if (!s) {s={l,m,used,p:0,q:0};states[budget].set(key,s);}
    s.p+=p; s.q+=q;
  };
  add(N,start,start,false,1,1);
  for(let n=N;n>=0;n--) {
    for(const {l,m,used,p,q} of states[n].values()) {
      const prot=l>=protectAt;
      const cost=(l<=5?1:l===19?3:2)*(prot?2:1);
      if(l===20||cost>n){end[l]+=p;peak[m]+=p;seen+=p-q;continue;}
      const rate=chance[l+1]/100;
      const f=prot||l<=2?l:l<=8?l-1:l<=10?l-2:2;
      const floor=!used&&l>=9&&f<9;
      add(n-cost,l+1,Math.max(l+1,m),used,p*rate,q*rate*(l+1>=5?1-h/100:1));
      add(n-cost,floor?9:f,m,used||floor,p*(1-rate),q*(1-rate));
    }
    states[n].clear();
  }
  const sum=(arr,i)=>arr.slice(i).reduce((sum,v)=>sum+v,0);
  assert(Math.abs(sum(end,0)-1)<1e-9&&Math.abs(sum(peak,0)-1)<1e-9);
  assert(seen>=-1e-12&&seen<=1+1e-12);
  if(protectAt===9)assert(Math.abs(sum(peak,12)-sum(end,12))<1e-9);
  const median=end.findIndex((_,i)=>sum(end,i+1)<=0.5);
  return [policy,chance[17],x,y,z,h,start,N,start===1?(N-10)/2:'',protectAt>20?'normal_only':'protect_from_'+protectAt,median,
    ...[sum(end,12),sum(peak,16),sum(peak,18),sum(peak,19),peak[20],seen].map(v=>(v*100).toFixed(6))].join(',');
}
console.log('scenario,p17_pct,p18_pct,p19_pct,p20_pct,hidden_pct,start_lv,tickets,correct,policy,end_median_lv,end_ge12_pct,reach16_pct,reach18_pct,reach19_pct,reach20_pct,any_offer_pct');
for(const policy of policies){
  for(const correct of [0,5,10,15,20,25,30,40,50,60,75,100,125,150]){
    for(const protectAt of [9,11,21])console.log(solve(policy,1,10+2*correct,protectAt));
  }
  for(const n of [14,30,50,90,110,150,200,250])console.log(solve(policy,17,n,9));
}

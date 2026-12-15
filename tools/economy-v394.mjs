// Goal-first economics, one originally funded ball. Import the actual quotes,
// including the finite safeguard state. No client command or room is sent.
import {strict as assert} from 'node:assert';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {BASE_TICKETS,TICKETS_PER_CORRECT} from '../packages/content/economy.js';
import * as current from '../packages/content/signature-economy.js';

const goals=[10,15,18,20];
const fmt=x=>Number(x.toPrecision(10));

export function award(answerLog,milestones=[]){
  let streak=0,earned=0;
  const claimed=new Set();
  for(const correct of answerLog){
    streak=correct?streak+1:0;
    earned+=correct?TICKETS_PER_CORRECT:0;
    if(milestones.includes(streak)&&!claimed.has(streak)){
      earned++;
      claimed.add(streak);
    }
  }
  return earned;
}

// For a fixed payment policy, A = I - Q over transient states. Each
// completion reward is the total received before first passage to the goal.
function solve(states,rhs,skip=()=>false){
  const n=states.length;
  const a=states.map((edges,i)=>{
    const row=new Float64Array(n+1);
    row[i]=1;
    for(const edge of edges){
      if(edge.next!==null&&!skip(edge))row[edge.next]-=edge.prob;
      row[n]+=edge.prob*rhs(edge);
    }
    return row;
  });
  for(let k=0;k<n;k++){
    let pivot=k;
    for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[pivot][k]))pivot=i;
    [a[pivot],a[k]]=[a[k],a[pivot]];
    const w=a[k][k];
    assert.ok(Math.abs(w)>1e-14,'unreachable goal');
    for(let j=k;j<=n;j++)a[k][j]/=w;
    for(let i=0;i<n;i++)if(i!==k&&a[i][k]){
      const v=a[i][k];
      for(let j=k;j<=n;j++)a[i][j]-=v*a[k][j];
    }
  }
  return a.map(r=>r[n]);
}

function transitions(api,goal,protectFrom){
  const states=[],index=(lv,used,odd)=>4*(lv-1)+2*Number(used)+odd;
  for(let lv=1;lv<goal;lv++)for(const used of [false,true])for(const odd of [0,1]){
    // Repeating an even ledger offset does not change odds or failure level.
    const quote=amount=>api.signatureQuote({level:lv-1,prestige:0,safeguardUsed:used,investedTickets:amount},lv>=protectFrom);
    const q=quote(odd),q2=quote(odd+2);
    assert.ok(q.available&&q.chance>0&&q.totalCost>0);
    const clears=q2.failureRefundTickets>q.failureRefundTickets;
    if(clears){
      assert.equal(q2.failureRefundTickets-q.failureRefundTickets,1);
      assert.equal(q.failureRefundTickets,Math.floor((odd+q.totalCost)/2));
    }
    states.push([true,false].map(success=>{
      const to=success?lv+1:q.failureDisplayLevel,reset=!success&&clears;
      assert.ok(to>=1&&to<=goal);
      const after=(odd+q.totalCost)%2;
      return {
        next:to===goal?null:index(to,used||!success&&q.safeguard,reset?0:after),
        prob:success?q.chance/100:1-q.chance/100,success,reset,
        cost:q.totalCost,after,drop:Math.max(0,lv-to),safe:!success&&q.safeguard
      };
    }));
  }
  return states;
}

// A wallet with no refunds needs a whole number of answers. Once the last
// milestone has been paid the remaining bill is linear except for odd parity.
// Track short paths exactly up to that point to avoid pre-crediting a streak.
function quizCount(states,gross,claims){
  const total=BASE_TICKETS+claims.length;
  const end=total+TICKETS_PER_CORRECT*Math.max(0,...claims);
  const odd=solve(states,e=>e.next===null?e.after:0)[0];
  let mean=(gross-total+odd)/2;
  const dp=Array.from({length:end},()=>new Float64Array(states.length));
  dp[0][0]=1;
  for(let paid=0;paid<end;paid++)for(const [i,mass] of dp[paid].entries())if(mass){
    for(const e of states[i]){
      const bill=paid+e.cost;
      if(bill>=end)continue;
      if(e.next!==null)dp[bill][e.next]+=mass*e.prob;
      else{
        let n=0;
        while(BASE_TICKETS+award(Array(n).fill(true),claims)<bill)n++;
        mean+=(n-Math.ceil((bill-total)/2))*mass*e.prob;
      }
    }
  }
  return mean;
}

export function expected(api,goal,protectFrom){
  const states=transitions(api,goal,protectFrom);
  const total=fn=>solve(states,fn)[0];
  const first=fn=>solve(states,e=>+fn(e),fn);
  const refundChance=first(e=>e.reset);
  // Each paid ticket is worth 1/2 if the next destructive failure happens
  // before the goal. An odd terminal ledger loses the remaining half.
  const refunds=total(e=>e.reset?(e.cost-e.after)/2:e.next===null?0:e.cost*refundChance[e.next]/2);
  const gross=total(e=>e.cost),net=gross-refunds,attempts=total(()=>1);
  const atLeast10=first(e=>e.drop>=10)[0],over10=first(e=>e.drop>10)[0];
  assert.ok(refunds>=0&&refunds<=gross/2&&Number.isFinite(net));
  const claims=api.STREAK_MILESTONES??[];
  const marks=claims.length;
  const noRefundQuestions=quizCount(states,gross,claims);
  const minQuestions=refunds?Math.max(0,(net-BASE_TICKETS-marks)/TICKETS_PER_CORRECT):noRefundQuestions;
  return {
    version:api.SIGNATURE_ECONOMY.version,policy:protectFrom===9?'protect-9':'normal',goal,
    attempts:fmt(attempts),gross:fmt(gross),failureRefund:fmt(refunds),net:fmt(net),
    loss10PlusPct:fmt(100*atLeast10),lossOver10Pct:fmt(100*over10),
    expectedMinutesMin:fmt((minQuestions*5+attempts)/60),
    expectedMinutesMax:fmt((noRefundQuestions*5+attempts)/60),
    safeguards:fmt(total(e=>Number(e.safe)))
  };
}

const generator=seed=>()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
export function session(api,protectFrom,questions,count=20000){
  const results=goals.map(goal=>({goal,hits:0,time:0,refund:0,losses:0}));
  const order=Array(questions).fill(true);
  const earns=order.map((_,i)=>award(order.slice(0,i+1),api.STREAK_MILESTONES)-award(order.slice(0,i),api.STREAK_MILESTONES));
  const sample=transitions(api,20,protectFrom);
  for(let run=0;run<count;run++){
    const random=generator(394001+7919*run);
    let state=0,wallet=BASE_TICKETS,cursor=0,spent=0,time=0,refund=0,loss=false,goalIndex=0;
    while(state!==null){
      const [success,failure]=sample[state];
      while(wallet<success.cost&&cursor<questions){wallet+=earns[cursor++];time+=5;}
      if(wallet<success.cost)break;
      time+=1;
      const e=random()<success.prob?success:failure;
      wallet-=e.cost;
      spent+=e.cost;
      if(e.reset){
        const amount=Math.floor(spent/2);
        refund+=amount;wallet+=amount;spent=0;
      }
      if(e.drop>=10)loss=true;
      const target=results[goalIndex];
      if(e.success&&(state>>2)+2===target.goal){
        target.hits++;target.time+=time;target.refund+=refund;target.losses+=Number(loss);goalIndex++;
      }
      state=e.next;
    }
  }
  return results.map(r=>({
    version:api.SIGNATURE_ECONOMY.version,policy:protectFrom===9?'protect-9':'normal',questions,
    startingPlusEarned:BASE_TICKETS+award(order,api.STREAK_MILESTONES),count,goal:r.goal,hits:r.hits,
    reachPct:fmt(100*r.hits/count),successSeconds:r.hits?fmt(r.time/r.hits):null,
    successRefund:r.hits?fmt(r.refund/r.hits):null,
    successLoss10PlusPct:r.hits?fmt(100*r.losses/r.hits):null
  }));
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const root=process.argv[2]??'artifacts/v394/base';
  const old=await import(pathToFileURL(resolve(root,'packages/content/signature-economy.js')));
  assert.equal(old.SIGNATURE_ECONOMY.version,'signature-economy-v3.9.2');
  assert.equal(current.SIGNATURE_ECONOMY.version,'signature-economy-v3.9.4');
  assert.deepEqual(old.SIGNATURE_LEVELS,current.SIGNATURE_LEVELS);
  assert.deepEqual(current.STREAK_MILESTONES,[3,5,7,10]);
  assert.equal(old.SIGNATURE_ECONOMY.hiddenChance,current.SIGNATURE_ECONOMY.hiddenChance);
  const expectation=[],sessions=[];
  for(const policy of [99,9])for(const api of [old,current]){
    for(const goal of goals)expectation.push(expected(api,goal,policy));
    for(const count of [10,40,150])sessions.push(...session(api,policy,count));
  }
  const dir='docs/evidence-v3.9.4/';
  mkdirSync(dir,{recursive:true});
  for(const [name,rows] of Object.entries({expectation,sessions})){
    writeFileSync(dir+'economy-'+name+'.csv',[Object.keys(rows[0]).join(','),
      ...rows.map(r=>Object.values(r).join(','))].join('\n')+'\n');
  }
  console.table(expectation);
}

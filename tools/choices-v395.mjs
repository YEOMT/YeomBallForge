// One row per observed side. Never override fight events, coordinates, loadouts or RNG.
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {writeFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const ref=kind=>JSON.parse(readFileSync('docs/evidence-v3.9.4/balance/'+kind+'/matrix.json'));
const {roster}=ref('final'),mixed=ref('holdout').patterns;
const combos=['aa','ab','ac','ba','bb','bc'],uniform=['aaaaaaa','cccccca','bbbbbbb','aaaaaab','ccccccc','bbbbbbc'];
const at=(list,i)=>list[i%list.length];
const test=['prism','crystal','sig_balloon','sig_warlord','sig_one_punch','beam','blade','bolt','frost','portal','sig_vampire','sig_pure_basic'];
const sides=['a','b'];
function* tasks(mode,targets,levels){
  let pair=0;
  for(const [i,x] of roster.entries())for(const [j,y] of roster.entries()){
    if(j<i)continue;
    ++pair;
    if(x===y)continue;
    for(const level of levels){
      if(mode==='paired'){
        for(const hero of [x,y]){
          if(!targets.includes(hero))continue;
          // Both seats face the same opposing profile. Only the hero's final picks change.
          for(let group=0;group<2;group++){
            const key=pair*13+group*631;
            const prefix=at(mixed,key+group).slice(0,6);
            const opponent=at(combos,key+2*group);
            const other=[hero===x?y:x,at(mixed,key+3).slice(0,6)+opponent[1],opponent[0]];
            for(const choice of level===16?sides:combos)
              yield [level,group,3950001+key, [hero,prefix+(choice[1]??'a'),choice[0]],other,1];
          }
        }
      }else{
        for(let k=0;k<(level===16?2:6);k++){
          const player=offset=>{
            const p=k+pair+3*offset,h=mode==='holdout';
            // Permute opponents by pair. Each side covers all six choices
            // (both domains at 16) without locking both players to one ult.
            const q=offset?5*k+pair*3+Math.floor(pair/5):k+pair;
            const c=at(combos,q);
            return [offset?y:x,h?at(mixed,p+2*pair+offset).slice(0,6)+c[1]:at(uniform,p),h?(level===16?at(sides,q):c[0]):p%2?'a':'b'];
          };
          yield [level,mode,(mode==='holdout'?951301:793301)+k,player(0),player(1),2];
        }
      }
    }
  }
}
function empty(){
  return {games:0,wins:0,ko:0,noContact:0,gap8:0,soloKO1:0,secs:0,gap:0,contacts:0,hp:0,enemyHp:0,warns:0,
    diedPending:0,releases:0,used:0,paidCasts:0,paidGames:0,hits:0,damage:0,wall:0,heal:0,
    slides:0,cancels:0,launches:0,rams:0,grabs:0,throws:0,armorStart:0,armorEnd:0,burn:0};
}
const num=n=>+n.toFixed(4);
function csv(data,file){
  const keys=Object.keys(data[0]);
  writeFileSync(file,[keys.join(','),...data.map(row=>keys.map(k=>row[k]).join(','))].join('\n')+'\n');
}
function summarize(rows,out){
  const sets=new Map(),pairs=new Map();
  function merge(m,key,r){
    if(!m.has(key))m.set(key,empty());
    const total=m.get(key);for(const k in total)total[k]+=r[k];
  }
  for(const [group,hero,level,pick,opp,r] of rows){
    merge(sets,[group,hero,level,pick].join(','),r);
    merge(pairs,[hero,level,pick,opp].join(','),r);
  }
  const roll=map=>[...map.keys()].sort().map(key=>{
    const v=map.get(key),g=v.games,p=v.wins/g,k=1.96,t=k*k/g,mid=p+t/2,w=k*Math.sqrt(p*(1-p)/g+t/(4*g));
    const [group,id,level,choice]=key.split(',');
    const fields=map===sets?{group,id,level,choice}:{id:group,level:id,choice:level,opponent:choice};
    return {...fields,...Object.fromEntries(Object.entries(v).map(([k,n])=>[k,num(n)])),
      pct:num(100*p),lo:num(100*(mid-w)/(1+t)),hi:num(100*(mid+w)/(1+t)),
      usePct:num(v.used*100/g),castHitPct:v.releases?num(v.paidCasts*100/v.releases):'',
      ultPerGame:num(v.damage/g),avgSec:num(v.secs/g),meanMaxGap:num(v.gap/g)};
  });
  csv(roll(sets),out+'.csv');csv(roll(pairs),out+'-pairs.csv');
}
if(isMainThread){
  const [mode,out,root='.',selection='risk',levels='20',threads='10']=process.argv.slice(2);
  assert.ok(['main','holdout','paired'].includes(mode)&&out);
  const targets=selection==='risk'?test:selection==='all'?roster:selection.split(',');
  const work=[...tasks(mode,targets,levels.split(',').map(Number))],n=+threads;
  console.log(mode,work.length*2,'duels',n,'workers');
  const shards=Array.from({length:n},()=>[]);
  work.forEach((r,i)=>shards[i%n].push(r));
  const rows=await Promise.all(shards.map(tasks=>new Promise((ok,fail)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{tasks,root:pathToFileURL(resolve(root)).href}});
    worker.once('message',ok).once('error',fail);
  })));
  summarize(rows.flat(),out);
  console.log(out,'complete',Math.round(process.uptime())+'s');
}else{
  const {root,tasks}=workerData;
  const {createArena,stepArena}=await import(root+'/packages/sim/arena.js');
  const {signaturePreset}=await import(root+'/packages/content/signature-build.js');
  const rows=[];
  for(const [lv,group,seed,left,right,count] of tasks)for(const seat of [0,1]){
    const inputs=(seat?[right,left]:[left,right]).map(([k,path,z],i)=>({
      ...signaturePreset(k,Math.min(19,lv-1),path,z,Math.max(0,lv-20)),id:String(i),name:k
    }));
    const a=createArena(inputs,{seed}),stats=[empty(),empty()],last=[0,0];
    let previous=0,gap=0,contacts=0;
    while(!a.done){
      stepArena(a);
      if(a.impact?.contacts.at(-1)?.tick===a.tick){
        contacts++;gap=Math.max(gap,a.tick-previous);previous=a.tick;
      }
      for(const e of a.tickEvents){
        const i=+e.sourceId,r=stats[i];if(!r)continue;
        const k=e.kind;
        if(k==='transcend'){
          if(e.type==='signature-warning')r.warns++;
          if(e.type==='signature')r.releases++;
        }
        if(e.type==='skill'){
          if(k==='rail-slide')r.slides++;
          if(k==='rail-cancel')r.cancels++;
          if(k==='rail-launch')r.launches++;
          if(k==='grab-start')r.grabs++;
          if(k==='grab-release')r.throws++;
        }
        if(k==='armor-start')r.armorStart++;
        if(k==='armor-end')r.armorEnd++;
        if(e.type==='heal')r.heal+=e.healing??e.healAmount??0;
        if(e.type!=='hit'||!(e.damage>0))continue;
        if(e.burningMultiplier>1)r.burn+=e.damage;
        if(k==='rail-ram')r.rams++;
        if(k?.includes('wall'))r.wall+=e.damage;
        if(e.abilityId?.includes(':20:')){
          if(r.releases>last[i]){r.paidCasts++;last[i]=r.releases;}
          r.damage+=e.damage;r.hits++;
        }
      }
    }
    for(let index=0;index<count;index++){
      const i=index^seat,b=a.balls[i],enemy=a.balls[1-i],r=stats[i],p=inputs[i];
      Object.assign(r,{games:1,wins:+(b.id===a.outcome.winnerId),ko:+(!b.hp||!enemy.hp),
        soloKO1:+(a.tick<=60&&!!b.hp!==!!enemy.hp),secs:a.tick/60,gap:Math.max(gap,a.tick-previous)/60,
        noContact:+!contacts,gap8:+(Math.max(gap,a.tick-previous)>=480),contacts,hp:b.hp/b.maxHp,enemyHp:enemy.hp/enemy.maxHp,used:+!!r.releases,paidGames:+!!r.hits,
        diedPending:+(!b.hp&&r.warns>r.releases)});
      assert.ok(Number.isFinite(r.hp+r.enemyHp)&&!b.armor&&r.armorStart===r.armorEnd);
      rows.push([group,b.classId,lv,p.awakeningPick+(p.augmentPicks[20]??''),enemy.classId,r]);
    }
  }
  parentPort.postMessage(rows);
}

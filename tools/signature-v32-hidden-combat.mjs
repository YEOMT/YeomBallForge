import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {LIMITS} from '../packages/sim/signature-primitives.js';

// Natural, equal-level duels. No fixture contacts, bonus HP or forced hits.
// Opponent patterns are offset by roster position. With one seed per row
// these are diagnostic samples, not estimates of a player's win probability.
const patterns=['a','b','c','abc','bca','cab'];
const build=(id,c,lv,p,z)=>({...signaturePreset(c,lv-1,p,z),id,name:id});
const ids=['gomu_pirate','muhahan'];
const stats={};
const firstHits={};
for(const cl of ids){
  const groups=stats[cl]={};
  for(const lv of [5,9,15,16,18,20]){
    const group=groups[lv]={wins:0,n:0,avgTime:0,ko:0,byPattern:{},maxEvents:0,maxObjects:0,capacityMiss:0};
    for(const [j,other] of Object.keys(SIGNATURE_CLASSES).entries()){
      if(cl===other)continue;
      for(const [k,p] of patterns.entries()){
        const reverse=(j+k)%2,seed=320000+lv*1000+j*10+k;
        const b=build('p',cl,lv,p,reverse?'a':'b');
        const e=build('q',other,lv,patterns[(j+k)%6],reverse?'b':'a');
        const a=createArena(reverse?[e,b]:[b,e],{id:'b',seed,outcomePolicy:'ranking'});
        a.sig.monitor=(owner,id,key)=>{if(owner==='p'&&key==='capacityMiss')group.capacityMiss++;};
        while(!a.done){
          stepArena(a);
          group.maxEvents=Math.max(group.maxEvents,a.tickEvents.length);
          group.maxObjects=Math.max(group.maxObjects,a.sig.objects.length+a.objects.length);
          assert.ok(!a.eventOverflow&&a.tick<=2400&&group.maxObjects<=2*LIMITS.maxActiveObjectsPerOwner);
          for(const evt of a.tickEvents){
            if(evt.sourceId!=='p'||evt.type!=='hit'||!evt.abilityId||evt.damage<=0)continue;
            firstHits[evt.abilityId]??={lv,other,p,seed,tick:a.tick,damage:evt.damage};
          }
        }
        const win=Number(a.outcome.winnerId==='p');
        group.wins+=win;group.n++;group.avgTime+=a.tick/60;group.ko+=Number(a.outcome.reason==='ko');
        group.byPattern[p]=(group.byPattern[p]??0)+win;
      }
    }
    group.avgTime=+(group.avgTime/group.n).toFixed(2);
    console.log(cl,lv,group.wins,'/',group.n,'time',group.avgTime,'ko',group.ko,'capacityMiss',group.capacityMiss,group.byPattern);
  }
}
const missing=[...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS]
  .filter(p=>ids.includes(p.classId)&&!firstHits[p.id]).map(p=>p.id);
const out='docs/evidence-v3.2';
await mkdir(out,{recursive:true});
await writeFile(out+'/hidden-combat.json',JSON.stringify({stats,firstHits,missing},null,2)+'\n');
console.log('Observed damage sources including base abilities',Object.keys(firstHits).length,'missing',missing);

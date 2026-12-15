// Live simulation traces, no forced contact or grant. Run at the S3 commit.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {signaturePreset} from '../packages/content/signature-build.js';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const jobs=['sig_brawler','sig_one_punch','sig_taichi','sig_rail'];
const opponents=['mace','crystal','sig_pure_basic','frost','sig_warlord','hourglass','gravity','muhahan'];
const save=(name,rows)=>writeFileSync('docs/evidence-v3.9.3/S3-'+name+'.csv',
  [Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n')+'\n');
const round=x=>+x.toFixed(5),contracts=[],budgets=[],pairs=[];
for(const version of ['S2','S3']){
  const {createArena,stepArena}=await import(pathToFileURL(resolve('artifacts/v393',version,'packages/sim/arena.js')));
  for(const job of jobs)for(const lane of 'abc')for(const [i,opp] of opponents.entries())for(const side of [0,1]){
    const team=[{...signaturePreset(job,19,'baabab'+lane,'a'),id:'0',name:job},
      {...signaturePreset(opp,19,'bac','b'),id:'1',name:opp}];
    const seed=903110+i,a=createArena(side?team.reverse():team,{seed,id:'T'});
    const b=a.index.get('0'),D=b.atk*b.cl.bodyPower,events=[],open=new Map();
    const keys={version,job,lane,opp,side,seed};
    a.traceContactDamage=d=>{
      if(d.source!=='0'||!d.skillAllocated)return;
      const ult=+d.abilityId.includes(':20:');
      assert.ok(d.skillAllocated/D<=(ult?14:10)+1e-6);
      assert.ok(d.used<=d.limit+1e-6&&d.skillSpent<=d.skillAllocated+1e-6);
      budgets.push({...keys,tick:d.tick,root:d.id,kind:d.kind,ult,D:round(D),
        scale:round(d.scale),body:round(d.bodySpent),skill:round(d.skillSpent),cap:round(d.skillAllocated),
        pre:round(d.rawBeforeModifiers),post:round(d.rawAfterModifiers),burn:d.burning,
        blocked:round(d.blocked),loss:round(d.actualHpLost)});
    };
    let denied=0,incoming=0;
    a.traceArmor=(o,k,v)=>{
      if(o!==b)return;
      if(k==='denied'||k==='rejectedEnemyKick')denied++;
      if(k==='incoming')incoming+=v.damage;
      assert.notEqual(k,'acceptedEnemyKick');
    };
    while(!a.done){
      stepArena(a);
      for(const e of a.tickEvents)if(e.sourceId===b.id)events.push(e);
    }
    for(const e of events)if(e.type==='armor'){
      const root=e.rootAttackId;
      if(e.kind==='armor-start'){assert.ok(!open.size);open.set(root,e);continue;}
      const start=open.get(root);
      assert.ok(start&&start.tick<=e.tick&&e.tick<=start.untilTick);
      open.delete(root);
      const same=events.filter(x=>x.rootAttackId===root);
      const skill=same.find(x=>x.type==='skill');
      const launch=same.find(x=>x.kind==='rail-launch');
      assert.ok(skill&&skill.tick===start.tick,JSON.stringify({job,root,skill,start}));
      if(launch)assert.ok(e.tick<=launch.tick+24);
      contracts.push({...keys,root,reason:start.reason,event:skill.kind,start:start.tick,
        launch:launch?.tick??'',deadline:start.untilTick,end:e.tick,
        hits:same.filter(x=>x.type==='hit'&&x.kind!=='body'&&x.damage>0).length});
    }
    assert.equal(open.size,0);
    pairs.push({...keys,ticks:a.tick,win:+(a.outcome.winnerId===b.id),denied,incoming:round(incoming),
      casts:events.filter(x=>x.type==='signature'&&x.kind==='transcend').length,
      hits:events.filter(x=>x.type==='hit'&&x.damage>0&&x.abilityId?.includes(':20:')).length});
  }
}
save('window-contracts',contracts);save('damage-budget',budgets);save('paired',pairs);
console.log({windows:contracts.length,lines:budgets.length,duels:pairs.length});

import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {inside,LIMITS} from '../packages/sim/signature-primitives.js';
import {DOMAIN_TIMING} from '../packages/sim/signature-domains.js';

const roster=Object.keys(SIGNATURE_CLASSES);
const {warning,start,duration}=DOMAIN_TIMING;
const end=start+duration;
const state=(a,b)=>[
  b.x,b.y,b.vx,b.vy,b.kx,b.ky,b.hp,b.angle,b.next,b.sig.guard,b.hero?.resource,
  ...[...a.objects,...a.sig.objects].filter(o=>o.owner===b).map(o=>[o.kind,o.x,o.y,o.vx,o.vy,o.r,o.damage,o.from,o.expires])
];

function match(pick,direction,seed,opponent,controlTick){
  const p={...signaturePreset(pick.classId,17,'bac',pick.direction),id:'p',name:'A'};
  p.augmentPicks[18]=direction;
  const q={...signaturePreset(opponent,15,'abc',pick.direction==='a'?'b':'a'),id:'q',name:'B'};
  const a=createArena([p,q],{seed,id:'domain-split',outcomePolicy:'ranking'});
  const [owner,target]=a.balls;
  const cardId='v3:'+p.classId+':18:'+direction;
  if(controlTick)owner.sig.picks=owner.sig.picks.filter(v=>v.id!==cardId);
  const report={domain:pick.id,cardId,seed,opponent,split:0,checkedHits:0,hits:0,hp:0,shapes:[],signals:0};
  let previous;
  while(!a.done&&a.tick<end){
    stepArena(a);
    if(controlTick===a.tick)return a.balls.map(b=>state(a,b));
    const zone=owner.sig.zone,other=target.sig.zone;
    if(a.tick<start||a.tick>=end)assert.ok(!zone&&!other);
    if(zone&&other){
      report.split++;
      previous=zone;
      for(const x of [0,a.width/2-.0001,a.width/2,a.width/2+.0001,a.width])
        assert.equal([zone,other].filter(z=>inside(z,{x,y:a.height/2})).length,1);
      assert.equal(zone.right-zone.left,a.width/2);
      assert.equal(other.right-other.left,a.width/2);
      assert.equal(zone.until,end);
    }
    for(const o of a.sig.objects)if(o.domainId){
      assert.equal(o.owner.sig.zone.id,o.domainId);
      assert.ok(o.expires<=end&&o.from>=start);
      assert.ok(o.root.used<=LIMITS.domainDamage*o.owner.sig.damageScale+1e-6);
    }
    for(const ev of a.tickEvents){
      if(ev.sourceId!=='p')continue;
      if(ev.abilityId===pick.id){
        if(ev.type==='domain-warning')report.warning=ev.tick;
        if(ev.type==='domain-start')report.start=ev.tick;
        if(ev.type==='domain-end')report.end=ev.tick;
      }
      if(ev.type==='hit'&&ev.domainId===pick.id&&ev.damage>0){
        assert.ok(inside(zone??previous,target),'outside domain '+seed+' '+a.tick);
        report.checkedHits++;
      }
      if(ev.abilityId!==cardId)continue;
      if(ev.type==='signature'){
        assert.equal(ev.domainId,pick.id);
        assert.ok(ev.tick>=start&&ev.tick<end);
        report.signals++;
        if(!report.activation){
          report.activation=ev.tick;
          const matched=match(pick,direction,seed,opponent,ev.tick);
          assert.notDeepEqual(a.balls.map(b=>state(a,b)),matched,cardId+' made no state change');
          report.changed=true;
        }
      }
      if(ev.type==='signature-spawn'){
        assert.equal(ev.domainId,pick.id);
        report.shapes.push(ev.kind);
      }
      if(ev.type==='hit'&&ev.damage>0){
        assert.equal(ev.domainId,pick.id);
        report.hp+=ev.damage;report.hits++;
      }
    }
  }
  report.hp=+report.hp.toFixed(1);
  if(report.activation){
    assert.equal(report.warning,warning);
    assert.equal(report.start,start);
    assert.ok(report.split>0&&report.end<=end);
  }
  return report;
}
const rows=[],misses=[];
for(const [i,pick] of SIGNATURE_DOMAINS.entries()){
  for(const direction of 'abc'){
    let report;
    for(let trial=0;trial<12;trial++){
      const seed=61000+i*100+'abc'.indexOf(direction)*20+trial;
      const opponent=roster[(Math.floor(i/2)+1+trial*4)%roster.length];
      report=match(pick,direction,seed,opponent);
      if(report.changed){report.trials=trial+1;break;}
    }
    if(!report.changed)misses.push(report);
    rows.push(report);
  }
}
const checkedHits=rows.reduce((n,q)=>n+q.checkedHits,0);
const splitTicks=rows.reduce((n,q)=>n+q.split,0);
const result={scope:'Lv18 vs Lv16 split court. Compare the first changing tick to an otherwise identical build with only Lv18 removed. Bounded seed search, not natural probability.',checkedHits,splitTicks,misses,rows};
await mkdir('docs/evidence-v3.3',{recursive:true});
await writeFile('docs/evidence-v3.3/domain-compat.json',JSON.stringify(result,null,2)+'\n');
assert.deepEqual(misses,[]);
assert.equal(rows.length,102);
console.log('PASS',rows.length,'Lv.18 direction x domain controls',splitTicks,'split ticks',checkedHits,'in-zone hits');

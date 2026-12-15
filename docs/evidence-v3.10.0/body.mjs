import assert from 'node:assert/strict';
import {signaturePreset} from '../../packages/content/signature-build.js';
import {createArena,stepArena} from '../../packages/sim/arena.js';
const trial=(id,bulk)=>{
  const builds=[{...signaturePreset(id,19,'abc','b',3,bulk),id:'source'},{...signaturePreset('sig_pure_basic',19),id:'target'}];
  const a=createArena(builds,{seed:2391,mode:'duel',outcomePolicy:'ranking',limitTicks:2400});
  const [b,t]=a.balls;
  Object.assign(b,{x:a.width/2-b.r,y:a.height/2,vx:320,vy:0});
  Object.assign(t,{x:a.width/2+t.r,y:a.height/2,vx:-320,vy:0});
  const old=t.hp;
  for(let n=0;n<4;n++){stepArena(a);if(t.hp<old)break;}
  assert.equal(a.tick,1);
  assert.ok(!a.tickEvents.some(e=>e.type==='wall'));
  const hits=a.tickEvents.filter(e=>e.type==='hit'&&e.sourceId==='source');
  return {damage:old-t.hp,mass:b.cl.mass,body:hits.find(e=>e.kind==='body')?.damage,
    fist:hits.find(e=>e.kind==='brawler-fist')?.damage};
};
const rows={};
for(const id of ['frost','seed','sig_taichi','sig_brawler']){
  const [a,b,c]=['a','b','c'].map(bulk=>trial(id,bulk));
  const near=(v,w)=>assert.ok(Math.abs(v-w)<1e-7,id+' '+v+' vs '+w);
  near(a.mass,b.mass);
  near(c.mass/a.mass,1.03/1.04);
  if(id==='sig_brawler'){
    assert.ok(a.fist>0);
    assert.equal(a.fist,b.fist);assert.equal(a.fist,c.fist);
    assert.ok(Math.abs(a.body*1.06-b.body)<.11);
    assert.ok(Math.abs(a.body*1.03-c.body)<.11);
    near(b.damage-a.damage,2*(c.damage-a.damage));
  }else{
    near(b.damage/a.damage,1.06);
    near(c.damage/a.damage,1.03);
  }
  rows[id]={a,b,c};
}
console.log(JSON.stringify(rows,null,2));

// Run after npm run build. Compare the shipped card formatting against
// actual server spawns, including every legal Lv.20 passive sequence.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {writeFileSync} from 'node:fs';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena,arenaSnapshot} from '../packages/sim/arena.js';

const {ballStats,weightLine}=await import(pathToFileURL(resolve(process.argv[2]??'dist','ball-ui.js')));
const make=(id,pattern,zone)=>({...signaturePreset('sig_pure_basic',19,pattern,zone),name:id,id});
const other=make('opp','a','a'),sample=[];
let checked=0;
for(let i=0;i<729;i++)for(const zone of 'ab')for(const lane of 'abc'){
  const pattern=Array.from({length:6},(_,n)=>'abc'[Math.floor(i/3**n)%3]).join('')+lane;
  const ball=make('me',pattern,zone);
  const a=createArena([ball,other],{seed:4096});
  const b=a.balls[0];
  const hp=b.maxHp, body=b.atk*b.cl.bodyPower;
  const line=weightLine(ball),stats=ballStats(ball,19);
  assert.equal(stats.hp,hp);
  assert.equal(stats.speed,Math.round(b.cl.speed*100)/100);
  assert.ok(line.includes('<b>'+Math.round(hp*10)/10+'</b>'));
  assert.ok(line.includes('<b>'+(Math.round(body*10)/10).toFixed(1)+'</b>'));
  assert.equal(b.armor?.mode,'permanent');
  if(!i&&zone==='a')sample.push({pattern,zone,hp,body,mass:b.cl.mass,speed:b.cl.speed,bounce:b.cl.kickBounce});
  checked++;
}
assert.equal(checked,4374);
function terminal(contact){
  const a=createArena([make('me','a','a'),other],{limitTicks:1,seed:1901});
  const [b,t]=a.balls;
  assert.ok(b.armor&&t.armor);
  if(contact){
    for(const [i,v] of a.balls.entries())Object.assign(v,{x:100+i*36,y:98,vx:i?-150:150,vy:0,hp:1});
  }
  stepArena(a);
  assert.equal(a.done,true);
  assert.ok(a.outcome.winnerId);
  assert.equal(a.balls.filter(x=>x.hp<=0).length,contact?2:0);
  assert.ok(arenaSnapshot(a).balls.every(x=>!x.superArmor));
  const result=JSON.stringify([a.events,a.results,a.outcome]);
  stepArena(a);
  assert.equal(JSON.stringify([a.events,a.results,a.outcome]),result);
  return result;
}
const ties=[];
for(const contact of [false,true]){
  const result=terminal(contact);
  assert.equal(result,terminal(contact));
  ties.push(JSON.parse(result)[2]);
}
const info={checked,sample,ties};
writeFileSync('docs/evidence-v3.9.3/S5-card-check.json',JSON.stringify(info,null,2)+'\n');
console.log(info);

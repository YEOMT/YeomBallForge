// Trace representative decisions from the measured matrix. Never runs on a room.
import { registerHooks } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const [tree,dir='docs/evidence-v3.6.0']=process.argv.slice(2);
const [header,...lines]=readFileSync(dir+'/balance-matches.csv','utf8').trim().split(/\r?\n/);
const fields=header.split(',');
const rows=lines.map(s=>{
  const tokens=s.split(',');
  return Object.fromEntries(fields.map((k,i)=>[k,tokens[i]]));
}).filter(m=>m.group==='fixed'&&m.mode==='selected'&&+m.nudge>0);
const cases=[
  rows.find(m=>m.a==='mace'&&m.b==='gomu_pirate'),
  rows.find(m=>m.a==='crimson'&&m.b==='frost'),
  rows.find(m=>['cue_master','summoner'].includes(m.a)&&['cue_master','summoner'].includes(m.b)),
  rows.find(m=>+m.recontact>1),
  rows.find(m=>+m.contact===0),
].filter(Boolean);
assert(cases.length>=3);

const roots=[pathToFileURL(resolve(tree,'packages')+'/'),new URL('../packages/',import.meta.url)];
registerHooks({load(url,context,next){
  const result=next(url,context);
  if(!roots.some(r=>url===new URL('sim/arena.js',r).href))return result;
  const source=String(result.source),line='b.vx = ux * speed;';
  assert.equal(source.split(line).length,2);
  return {...result, source:source.replace(line,'a.observe(b,current,direction,speed,nx,ny);'+line)};
}});
const rowsOut=[],precise=x=>x.toFixed(4);
for(const [i,root]of roots.entries()){
  const {signaturePreset}=await import(new URL('content/signature-build.js',root));
  const {createArena,stepArena}=await import(new URL('sim/arena.js',root));
  for(const m of cases){
    const {a,b,seed,lv,swap,p,q,d,e}=m;
    const builds=[{id:'p',name:'p',...signaturePreset(a,lv-1,p,d)},{id:'q',name:'q',...signaturePreset(b,lv-1,q,e)}];
    if(+swap)builds.reverse();
    const ar=createArena(builds,{id:'augQA',seed:+seed,outcomePolicy:'ranking'});
    const recent=[];
    ar.observe=(orb,start,end,speed,nx,ny)=>{
      recent.push({orb,t:ar.tick,nx,ny,speed,start,end,x:orb.x,y:orb.y});
    };
    while(!ar.done){
      stepArena(ar);
      for(const c of recent){
        const after=ar.tick-c.t;
        if(![0,6,12,30,60].includes(after))continue;
        rowsOut.push({mode:i?'selected':'base',a,b,seed,swap,lv,id:c.orb.id,tick:c.t,after,nx:c.nx,ny:c.ny,
          originX:precise(c.x),originY:precise(c.y),speed:precise(c.speed),naturalRad:precise(c.start),
          adjustedRad:precise(c.end),adjustmentDegrees:precise((c.end-c.start)*180/Math.PI),
          x:precise(c.orb.x),y:precise(c.orb.y)});
      }
    }
    if(i)assert.equal(recent.length,+m.nudge);
  }
}
writeFileSync(dir+'/balance-turns.csv',[Object.keys(rowsOut[0]).join(','),...rowsOut.map(row=>Object.values(row).join(','))].join('\n')+'\n');
console.log(cases.length,'paired duels;',rowsOut.length,'path samples');

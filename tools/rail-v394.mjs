// Usage: node tools/rail-v394.mjs artifacts/v394/base [levels] [variants]
// First input: v3.9.3 archive. Overlay only the rail block on the old engine.
import {readFileSync,writeFileSync,mkdirSync,cpSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import assert from 'node:assert/strict';

const {roster,patterns,seeds}=JSON.parse(readFileSync('docs/evidence-v3.9.3/balance/final/matrix.json'));
const id='sig_rail';
const configs={
  old:null,
  A:[.42,75,0],
  B:[.50,85,0],
  L:[.42,75,39],
  N:[.50,85,39],
  selected:[.42,75,15]
};
const source='packages/sim/signature-normal39.js';
if(isMainThread){
  const base=process.argv[2]??'artifacts/v394/base',old=readFileSync(base+'/'+source,'utf8');
  const live=readFileSync(source,'utf8');
  const block=live.slice(live.indexOf('// Choose using the incoming'),live.indexOf('// The root and creator'));
  const jobs=[], rows=[];
  for(const name of (process.argv[4]??Object.keys(configs).join(',')).split(',')){
    assert.ok(Object.hasOwn(configs,name));
    const root='artifacts/v394/rail-'+name;
    mkdirSync(root,{recursive:true});
    cpSync(base+'/packages',root+'/packages',{recursive:true});
    writeFileSync(root+'/package.json','{"type":"module"}');
    if(configs[name]){
      const [seconds,length,extra]=configs[name];
      let variant=block.replace(/RAIL_SECONDS=[.\d]+, RAIL_LENGTH=\d+/,`RAIL_SECONDS=${seconds}, RAIL_LENGTH=${length}`);
      if(!extra){
        // First pass: keep the incoming tangent, allowing an immediate corner launch.
        variant=variant.replace(/  if\(!previous\)spin=.*\n/,'')
          .replace(/  const runway=[\s\S]*?  const root=c.root\(0\)/,"  if(available-c.a.inset-b.r<length*(zone==='b'?.4:1)+1)spin*=-1;\n  const root=c.root(0)")
          .replace(/        if\(r.tx\*e.nx[\s\S]*?\n        \}/,"        r.tx*=-1;r.ty*=-1;launch(c,r);")
          .replace('(b.level===19?39:15)+','');
      }else variant=variant.replace('(b.level===19?39:15)+',`(b.level===19?39:${extra})+`);
      writeFileSync(root+'/'+source,old.slice(0,old.indexOf('// Each ride chooses'))+variant+old.slice(old.indexOf('// The root and creator')));
    }
    for(const lv of (process.argv[3]??'3,9,16,20,22').split(',').map(Number)){
      if(name==='selected'||(name==='old'&&[9,20,22].includes(lv))||(name==='L'&&lv===9)||lv===20)jobs.push({name,root,lv});
    }
  }
  async function run(){
    while(jobs.length){
      const row=await new Promise((ok,bad)=>{
        const w=new Worker(new URL(import.meta.url),{workerData:jobs.shift()});
        w.once('message',ok).once('error',bad);
      });
      rows.push(row);
      console.log(row.name,row.lv,'win',row.winPct,'ram',row.ramPct,'rams',row.rams,'miss²',row.consecutiveMissPairs,'mean slide',row.meanDistance,'warnings',row.warned,'launches',row.launches,'gaps',row.meanLongestGap);
    }
  }
  await Promise.all(Array.from({length:4},run));
  rows.sort((a,b)=>a.lv-b.lv||Object.keys(configs).indexOf(a.name)-Object.keys(configs).indexOf(b.name));
  const dir='docs/evidence-v3.9.4/';
  writeFileSync(dir+'rail-ab.json',JSON.stringify({source:'33c00e6 with candidate rail only, 25 opponents × 2 seats × 8 seeds; paid ram requires positive HP loss. Distances in world units, times in seconds. Consecutive misses count adjacent unpaid launches from the same wall.',seeds,patterns,configs,rows},null,2)+'\n');
}else{
  const {name,lv,root}=workerData;
  const load=file=>import(pathToFileURL(resolve(root,'packages/'+file+'.js')));
  const {createArena,stepArena}=await load('sim/arena');
  const {signaturePreset}=await load('content/signature-build');
  const build=(k,i,side)=>({...signaturePreset(k,Math.min(19,lv-1),patterns[i%patterns.length],i%2?'a':'b',Math.max(0,lv-20)),id:String(side),name:k});
  const r={name,lv,games:0,wins:0,slides:0,launches:0,rams:0,sameWall:0,consecutiveMissPairs:0,turned:0,byWall:{},angles:{},warned:0,early:0,noContact:0};
  let slideTicks=0,slideDistance=0,first=0,elapsed=0,gap=0,paid=0;
  const mean=(a,b)=>+(a/Math.max(1,b)).toFixed(3);
  for(const other of roster)if(other!==id)for(const [i,seed] of seeds.entries())for(const side of [0,1]){
    const base=roster.indexOf(other)<roster.indexOf(id)?3:0;
    const pair=[build(id,i+base,side),build(other,i+3-base,1-side)];
    const a=createArena(side?pair.reverse():pair,{seed});
    const b=a.balls[side],rides=[];
    let slide,contact=0,longest=0;
    while(!a.done){
      const x=b.x,y=b.y,sliding=b.sig.state.rail39?.sliding;
      stepArena(a);
      const rail=b.sig.state.rail39;
      if(sliding&&slide&&rail?.sliding)slide.distance+=Math.hypot(b.x-x,b.y-y);
      if(a.tickEvents.some(e=>e.bodyContact)||a.impact?.contacts.at(-1)?.tick===a.tick){
        if(!contact)first+=a.tick;
        longest=Math.max(longest,a.tick-contact);contact=a.tick;
      }
      for(const e of a.tickEvents){
        if(e.sourceId!==b.id)continue;
        if(e.kind==='rail-slide'){
          r.slides++;
          const wall=[e.nx,e.ny].join('/');
          r.byWall[wall]=(r.byWall[wall]??0)+1;
          slide={wall,start:a.tick,distance:0};
        }
        if(e.kind==='rail-warning')slide.cue=e;
        if(e.kind==='rail-launch'){
          const angle=Math.round(Math.asin(Math.abs(e.nx*(rail?.nx??1)+e.ny*(rail?.ny??0)))*180/Math.PI);
          r.angles[angle]=(r.angles[angle]??0)+1;
          if(rail?.turned)r.turned++;
          if(slide.cue){
            assert.equal(slide.cue.nx,e.nx);assert.equal(slide.cue.ny,e.ny);
            assert.equal(slide.cue.rootAttackId,e.rootAttackId);
            r.warned++;
            if(a.tick-slide.cue.tick!==9)r.early++;
          }
          slideTicks+=a.tick-slide.start;slideDistance+=slide.distance;
          rides.push(slide);r.launches++;
        }
        if(e.kind==='rail-ram'&&e.type==='hit'&&e.damage>0){
          r.rams++;rides.at(-1).paid=true;paid+=e.damage;
        }
      }
    }
    for(let k=1;k<rides.length;k++){
      const prev=rides[k-1],next=rides[k];
      if(next.wall!==prev.wall)continue;
      r.sameWall++;
      if(!prev.paid&&!next.paid)r.consecutiveMissPairs++;
    }
    if(!contact)r.noContact++;
    elapsed+=a.tick;gap+=Math.max(longest,a.tick-contact);
    r.games++;r.wins+=Number(a.outcome.winnerId===b.id);
  }
  Object.assign(r,{winPct:mean(100*r.wins,r.games),ramPct:mean(100*r.rams,r.launches),
    meanSlideSeconds:mean(slideTicks,r.launches*60),meanDistance:mean(slideDistance,r.launches),
    meanFirstContact:mean(first,(r.games-r.noContact)*60),meanLongestGap:mean(gap,r.games*60),
    meanDamagePerLaunch:mean(paid,r.launches),meanDuration:mean(elapsed,r.games*60)});
  if(name==='old'&&lv===20)assert.deepEqual([r.games,r.wins,r.launches,r.rams],[400,153,1178,535]);
  parentPort.postMessage(r);
}

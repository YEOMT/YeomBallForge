// Paired, local experiments over a pristine v3.9.3 checkout. Only the
// isolated copies below artifacts/ change. Keep engine hooks and RNG intact.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync,writeFileSync,cpSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const base=resolve(process.argv[2]??'artifacts/v394/base');
const {roster,patterns}=JSON.parse(readFileSync('docs/evidence-v3.9.2/balance/final/matrix.json'));
const alternate=JSON.parse(readFileSync('docs/evidence-v3.9.2/balance/holdout/matrix.json')).patterns;
const variants={
  baseline:[],
  opportunity:[
    ['signature-normal39','const hold=360+','const hold=(b.level===19?384:360)+'],
    ['signature-normal39','next(s,tick,180-(p(6)','next(s,tick,(b.level===19?168:180)-(p(6)'],
    ['signature-hidden','delay:5,life:26,follow:true','delay:5,field:true,life:b.level>=15&&b.level<19?22:26,follow:true']
  ],
  returnDomain:[
    ['signature-normal39','const budget=.60*D*q*','const budget=(b.level===19?.66:.60)*D*q*'],
    ['signature-domains',"case 'muhahan':\n      if(A&&elapsed(86)){","case 'muhahan':{\n      const period=b.level<19?92:86;\n      if(A&&elapsed(period)){"],
    ['signature-domains','const horizontal=elapsed(172);','const horizontal=elapsed(period*2);'],
    ['signature-domains','life:b.level<19?78:92','life:b.level<19?68:92'],
    ['signature-domains',"      break;\n    case 'mace':","      break;\n    }\n    case 'mace':"]
  ]
};
const plans=[['muhahan',16],['sig_taichi',20],['sig_taichi',22]];
const slices=[['main',390001,8],['independent',394861,4]];

if(isMainThread){
  const jobs=Object.entries(variants).map(([id,edits])=>{
    const root=resolve('artifacts/v394/paired-'+id);
    mkdirSync(root,{recursive:true});
    cpSync(base+'/packages',root+'/packages',{recursive:true});
    for(const [moduleName,from,to] of edits){
      const path=root+'/packages/sim/'+moduleName+'.js';
      const source=readFileSync(path,'utf8').replaceAll('\r','');
      assert.equal(source.split(from).length,2,from);
      writeFileSync(path,source.replace(from,to));
    }
    return new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{root,id}});
      w.on('message',resolve).on('error',reject);
      w.on('exit',code=>{if(code)reject(new Error('worker '+id+' exit '+code));});
    });
  });
  const trials=await Promise.all(jobs);
  const summary=[];
  for(const trial of trials)for(const [job,level] of plans)for(const [group] of slices){
    const choose=g=>g.job===job&&g.level===level&&g.group===group;
    const base=trials[0].filter(choose),games=trial.filter(choose);
    const filters=['all','zoneA','zoneB',...level>=20?['ultA','ultB','ultC']:[]];
    for(const filter of filters){
      const subset=games.filter(g=>filter==='all'||g.zone===filter||g.ult===filter);
      const mean=key=>+(subset.reduce((sum,g)=>sum+g[key],0)/subset.length).toFixed(3);
      const gains=subset.filter(g=>g.win&&!base[g.index].win).length;
      const losses=subset.filter(g=>!g.win&&base[g.index].win).length;
      const row={job,level,group,variant:games[0].variant,filter,n:subset.length,
        winPct:+(100*subset.filter(g=>g.win).length/subset.length).toFixed(2),gains,losses,
        seconds:mean('seconds'),koBefore40SecPct:+(100*subset.filter(g=>g.ko).length/subset.length).toFixed(2),
        stores:mean('stores'),returns:mean('returns'),returnDamage:mean('returnDamage'),
        wardTicks:mean('wardTicks'),gapTicks:mean('gapTicks'),seams:mean('seams'),barrierHits:mean('barrierHits')};
      summary.push(row);
      if(filter==='all')console.log(job,level,group,row.variant,row.winPct,gains,losses,row.returns,row.returnDamage,row.wardTicks,row.gapTicks,row.seams);
    }
  }
  const keys=Object.keys(summary[0]);
  writeFileSync('docs/evidence-v3.9.4/p6-returns.csv',[keys.join(','),...summary.map(s=>keys.map(k=>s[k]).join(','))].join('\n')+'\n');
}else{
  const root=pathToFileURL(workerData.root).href;
  const {signaturePreset}=await import(root+'/packages/content/signature-build.js');
  const {createArena,stepArena}=await import(root+'/packages/sim/arena.js');
  const all=[];
  for(const [job,level] of plans)for(const [group,start,count] of slices){
    let pairIndex=0,index=0;
    const fresh=group==='independent',pool=fresh?alternate:patterns;
    for(const [i,x] of roster.entries())for(const y of roster.slice(i)){
      pairIndex++;
      if(x===y||x!==job&&y!==job)continue;
      for(const side of [0,1])for(let n=0;n<count;n++){
        const pair=side?[y,x]:[x,y];
        const builds=pair.map((id,j)=>{
          const p=n+3*(side^j)+(fresh?pairIndex:0);
          return {...signaturePreset(id,Math.min(level-1,19),pool[p%pool.length],(p%2===1)!==fresh?'a':'b',Math.max(0,level-20)),id:String(j),name:id};
        });
        const a=createArena(builds,{seed:start+n}),self=builds[pair.indexOf(job)];
        const row={job,level,group,variant:workerData.id,index:index++,zone:'zone'+self.awakeningPick.toUpperCase(),
          ult:level>=20?'ult'+self.augmentPicks[20].toUpperCase():'',stores:0,returns:0,returnDamage:0,wardTicks:0,gapTicks:0,seams:0,barrierHits:0};
        while(!a.done){
          stepArena(a);
          assert.ok(a.tick<=2400&&!a.eventOverflow);
          if(job==='muhahan')for(const o of a.sig.objects)if(o.ownerId===self.id&&o.from<=a.tick&&o.expires>a.tick&&!o.retired){
            if(o.kind==='gap-ward')row.wardTicks++;
            if(o.kind==='absolute-gap')row.gapTicks++;
          }
          for(const e of a.tickEvents)if(e.sourceId===self.id){
            if(e.type==='skill'&&e.kind==='taichi-store')row.stores++;
            if(e.type==='skill'&&e.kind==='taichi-release')row.returns++;
            if(e.type==='hit'&&e.kind==='taichi-counter')row.returnDamage+=e.damage;
            if(e.type==='signature-spawn'&&e.kind==='seam-entry')row.seams++;
            if(e.type==='hit'&&['signature-gap-ward','signature-absolute-gap'].includes(e.kind))row.barrierHits++;
          }
        }
        row.win=a.outcome.winnerId===self.id;row.seconds=a.tick/60;row.ko=a.tick<2400;
        all.push(row);
      }
    }
    assert.equal(index,count*50);
  }
  parentPort.postMessage(all);
}

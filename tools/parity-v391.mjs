// v3.9.0 legacy parity. Fixtures mirror tools/impact-matrix-v39.mjs digest() exactly.
// node tools/parity-v391.mjs --base artifacts/v391/base --save artifacts/v391/reference.json
// node tools/parity-v391.mjs --reference artifacts/v391/reference.json --out docs/evidence-v3.9.1/regression/parity-S1.json
// Add --allow class1,class2 only when comparing jobs intentionally changed in S4.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';

const levels=[3,9,16,20],patterns=['a','b','c','abc','bca','cab','acb','bac'];
const seed0=38001;
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const file=(path,data)=>{
  if(!path)return;
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,JSON.stringify(data,null,2)+'\n');
};
const rootURL=root=>pathToFileURL(resolve(root,'packages')).href;

if(!isMainThread){
  const {root,jobs}=workerData;
  const {signaturePreset}=await import(root+'/content/signature-build.js');
  const {createArena,stepArena}=await import(root+'/sim/arena.js');
  const results=[];
  for(const [x,y] of jobs)for(let side=0;side<2;side++)for(const [i,level] of levels.entries()){
    const builds=(side?[y,x]:[x,y]).map((id,j)=>{
      const k=i+3*(side^j);
      return {...signaturePreset(id,level-1,patterns[k],k%2?'a':'b',0),id:String(j),name:id};
    });
    const arena=createArena(builds,{seed:seed0+i});
    const digest=createHash('sha256');
    while(!arena.done){
      stepArena(arena);
      if(arena.eventOverflow)throw Error('event overflow');
      if(arena.tickEvents.length)digest.update(JSON.stringify(arena.tickEvents));
    }
    const hp=arena.balls.map(b=>b.hp);
    assert.ok(hp.every(v=>Number.isFinite(v)&&v>=0));
    assert.ok(['0','1'].includes(arena.outcome.winnerId));
    results.push([x,y,side,level,arena.tick,arena.outcome.winnerId,...hp,digest.digest('hex')]);
  }
  parentPort.postMessage(results);
}else{
  const {values:opts}=parseArgs({options:Object.fromEntries(
    ['base','save','reference','root','workers','allow','out'].map(k=>[k,{type:'string'}]))});
  const count=Number(opts.workers??3);
  assert.ok(Number.isInteger(count)&&count>0&&count<=16);
  async function collect(path){
    const root=rootURL(path);
    const {SIGNATURE_CLASSES,SIGNATURE_META:meta}=await import(root+'/content/signature-v3.js');
    const ids=Object.keys(SIGNATURE_CLASSES).filter(id=>!id.startsWith('sig_'));
    assert.equal(ids.length,17);
    const pairs=ids.flatMap((x,i)=>ids.slice(i).map(y=>[x,y]));
    const output=await Promise.all(Array.from({length:count},(_,i)=>new Promise((yes,no)=>{
      const jobs=pairs.filter((_,j)=>j%count===i);
      const worker=new Worker(new URL(import.meta.url),{workerData:{root,jobs}});
      worker.once('message',yes);
      worker.once('error',no);
      worker.once('exit',code=>{if(code)no(Error('worker exit '+code));});
    })));
    const rows=output.flat().sort((a,b)=>a.join(',').localeCompare(b.join(','),'en'));
    assert.equal(rows.length,1224);
    return {meta,ids,rows,digest:hash(rows)};
  }
  const baseline=opts.reference?JSON.parse(readFileSync(opts.reference,'utf8')):await collect(opts.base??'artifacts/v391/base');
  assert.equal(baseline.meta.combatVersion,'3.9.0');
  assert.equal(baseline.meta.abilityRevision,9);
  assert.equal(baseline.digest,hash(baseline.rows));
  if(opts.save){
    file(opts.save,baseline);
    console.log('Reference',baseline.rows.length,baseline.digest);
  }else{
    const current=await collect(opts.root??'.');
    assert.deepEqual(current.ids,baseline.ids);
    assert.equal(current.rows.length,baseline.rows.length);
    const allow=opts.allow?.split(',')??[];
    assert.ok(allow.every(id=>baseline.ids.includes(id)));
    assert.ok(allow.length<baseline.ids.length,'at least one control job required');
    const report={
      baseline:baseline.meta,candidate:current.meta,levels,seeds:levels.map((_,i)=>seed0+i),
      pairs:153,sides:2,total:current.rows.length,baseSHA256:baseline.digest,currentSHA256:current.digest,
      allow,unmodified:0,involvingChanges:0,identical:0,changed:0,unexpected:0,
      differences:{tick:0,winner:0,hp:0,events:0},changedPairs:{},failures:[]
    };
    for(const [i,row] of current.rows.entries()){
      const prev=baseline.rows[i];
      assert.deepEqual(prev.slice(0,4),row.slice(0,4));
      const intentional=allow.includes(row[0])||allow.includes(row[1]);
      report[intentional?'involvingChanges':'unmodified']++;
      const diff={tick:prev[4]!==row[4],winner:prev[5]!==row[5],hp:prev[6]!==row[6]||prev[7]!==row[7],events:prev[8]!==row[8]};
      if(!Object.values(diff).some(Boolean)){report.identical++;continue;}
      report.changed++;
      for(const [k,v] of Object.entries(diff))if(v)report.differences[k]++;
      const pair=row[0]+'/'+row[1];
      report.changedPairs[pair]=(report.changedPairs[pair]??0)+1;
      if(!intentional){
        report.unexpected++;
        if(report.failures.length<10)report.failures.push({prev,row});
      }
    }
    file(opts.out,report);
    console.log(JSON.stringify({...report,changedPairs:Object.keys(report.changedPairs).length}));
    assert.equal(report.unexpected,0,'changed an unmodified match');
  }
}

// Regenerate from main's archived packages before making gameplay changes.
// node tools/parity-v392.mjs --base artifacts/v392/base --save artifacts/v392/reference.json
// node tools/parity-v392.mjs --reference artifacts/v392/reference.json
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';

const levels=[3,9,16,20,22],patterns=['a','b','c','abc','bca','cab','acb','bac'];
const seeds=levels.map((_,i)=>392101+i);
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
function save(path,data){
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,JSON.stringify(data,null,2)+'\n');
}

if(!isMainThread){
  const {root,jobs}=workerData;
  const {signaturePreset}=await import(root+'/content/signature-build.js');
  const {createArena,stepArena}=await import(root+'/sim/arena.js');
  const results=[];
  for(const [x,y] of jobs)for(let side=0;side<2;side++)for(const [i,level] of levels.entries()){
    const builds=(side?[y,x]:[x,y]).map((id,j)=>{
      const k=i+3*(side^j);
      return {...signaturePreset(id,Math.min(level-1,19),patterns[k],k%2?'a':'b',Math.max(0,level-20)),id:String(j),name:id};
    });
    const arena=createArena(builds,{seed:seeds[i]});
    const digest=createHash('sha256');
    while(!arena.done){
      stepArena(arena);
      assert.ok(!arena.eventOverflow&&arena.tick<=2400);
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
    ['base','save','reference','root','workers','out'].map(k=>[k,{type:'string'}]))});
  const count=Number(opts.workers??4);
  assert.ok(Number.isInteger(count)&&count>0&&count<=16);
  async function collect(path,prior){
    const root=pathToFileURL(resolve(path,'packages')).href;
    const {SIGNATURE_CLASSES,SIGNATURE_META:meta}=await import(root+'/content/signature-v3.js');
    assert.equal(meta.combatVersion,prior?'3.9.1':'3.9.2');
    assert.equal(meta.abilityRevision,prior?10:11);
    const ids=Object.keys(SIGNATURE_CLASSES).filter(id=>!['sig_bomb','sig_golden_spin','sig_vampire','sig_pure_basic'].includes(id)).sort();
    assert.equal(ids.length,23);
    const pairs=ids.flatMap((x,i)=>ids.slice(i).map(y=>[x,y]));
    const output=await Promise.all(Array.from({length:count},(_,i)=>new Promise((yes,no)=>{
      const jobs=pairs.filter((_,j)=>j%count===i);
      const worker=new Worker(new URL(import.meta.url),{workerData:{root,jobs}});
      worker.once('message',yes);
      worker.once('error',no);
      worker.once('exit',code=>{if(code)no(Error('worker exit '+code));});
    })));
    const rows=output.flat().sort((a,b)=>a.slice(0,4).join(',').localeCompare(b.slice(0,4).join(','),'en'));
    assert.equal(rows.length,2760);
    return {meta,ids,rows,digest:hash(rows)};
  }
  const baseline=opts.reference?JSON.parse(readFileSync(opts.reference,'utf8')):await collect(opts.base??'artifacts/v392/base',true);
  assert.equal(baseline.meta.combatVersion,'3.9.1');
  assert.equal(baseline.meta.abilityRevision,10);
  assert.equal(baseline.digest,hash(baseline.rows));
  const report={baseline:baseline.meta,ids:baseline.ids,levels,seeds,patterns,pairs:276,sides:2,total:baseline.rows.length,
    columns:['firstClass','secondClass','side','level','tick','winner','hp0','hp1','tickEventsSHA256'],baseSHA256:baseline.digest};
  if(opts.save){
    save(opts.save,baseline);
    save(opts.out??'docs/evidence-v3.9.2/balance/parity-base.json',report);
    console.log('Reference',baseline.rows.length,baseline.digest);
  }else{
    const current=await collect(opts.root??'.',false);
    assert.deepEqual(current.ids,baseline.ids);
    assert.equal(current.rows.length,baseline.rows.length);
    Object.assign(report,{candidate:current.meta,currentSHA256:current.digest,identical:0,changed:0,
      differences:{tick:0,winner:0,hp:0,events:0},failures:[]});
    for(const [i,row] of current.rows.entries()){
      const prev=baseline.rows[i];
      assert.deepEqual(prev.slice(0,4),row.slice(0,4));
      const diff={tick:prev[4]!==row[4],winner:prev[5]!==row[5],hp:prev[6]!==row[6]||prev[7]!==row[7],events:prev[8]!==row[8]};
      if(!Object.values(diff).some(Boolean)){report.identical++;continue;}
      report.changed++;
      for(const [k,v] of Object.entries(diff))if(v)report.differences[k]++;
      if(report.failures.length<10)report.failures.push({prev,row});
    }
    save(opts.out??'docs/evidence-v3.9.2/balance/parity-final.json',report);
    console.log(JSON.stringify({...report,failures:report.failures.length}));
    assert.equal(report.changed,0,'v3.9.1 combat regression');
  }
}

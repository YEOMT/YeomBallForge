// Usage: node tools/live-duels.mjs <base at 9c2e4e72> <supplied balance dir> <scratch> [phase] [workers]
// Scratch output only. No mutation of either source tree or the supplied CSVs.
import {cpSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const [base,input,out,phase='decide',workers='4']=process.argv.slice(2);
assert(base&&input&&out&&['decide','regression','repeat','verify'].includes(phase));
assert.ok(Number.isInteger(+workers)&&+workers>0&&+workers<=8);
assert.ok(process.versions.node.startsWith('24.'));
const read=f=>readFileSync(f,'utf8');
const file=f=>join(out,f);
const hash=text=>createHash('sha256').update(text).digest('hex');
assert.equal(JSON.parse(read(join(base,'package.json'))).version,'3.4.1');
mkdirSync(out,{recursive:true});
const full=read(join(input,'matches.csv'));
const [columns,...lines]=full.trim().split(/\r?\n/);
const fields=columns.split(',').slice(0,11);
assert.equal(lines.length,4800);
const rows=lines.map(s=>{
  const v=s.split(',');
  return {...Object.fromEntries(fields.map((key,i)=>[key,v[i]])),tag:v[11],line:v.slice(0,11).join(',')};
});
const target=(row,id)=>row.a===id&&row.p.endsWith('c')||row.b===id&&row.q.endsWith('c');
const extra=rows.filter(r=>r.tag==='extra');
assert.equal(extra.length,1536);
const schedule=new Map();
for(const m of rows){
  const key=[m.tag,m.seed,m.swap].join('/');
  assert.ok(!schedule.has(key));
  schedule.set(key,m);
}
for(const m of rows)if(m.swap==='0')assert.deepEqual({...m,swap:'1',line:undefined},
 {...schedule.get(m.tag+'/'+m.seed+'/1'),line:undefined});
assert.equal(new Set(rows.map(r=>r.seed)).size,2400);
for(const job of ['crimson','summoner']){
 const cells=new Map();
 for(const m of extra.filter(r=>r.a===job)){
   assert.equal(m.p.at(-1),'c');
   const key=[m.b,m.q.at(-1),m.d,m.e,m.swap].join('/');
   cells.set(key,(cells.get(key)||0)+1);
 }
 assert.equal(cells.size,16*3*2*2*2);
 assert.ok([...cells.values()].every(c=>c===2));
}

const clock=Date.now();
const source=variant=>variant==='base'?base:file(variant);
function prepare(variant){
  const tree=source(variant);
  assert.notEqual(resolve(tree),resolve(base));
  assert.notEqual(resolve(tree),resolve('.'));
  cpSync(join(base,'packages'),join(tree,'packages'),{recursive:true});
  cpSync(join(base,'package.json'),join(tree,'package.json'));
  const edit=(file,from,to)=>{
    const f=join(tree,'packages',file),src=read(f);
    assert.equal(src.split(from).length,2);
    writeFileSync(f,src.replace(from,to));
  };
  if(variant!=='giant')edit('sim/signature-finishers.js',"'phoenix-flight',b,e,25,27,","'phoenix-flight',b,e,25,25,");
  if(variant!=='flight')edit('sim/signature-finishers.js',"'giant',C,e,64,","'giant',C,e,68,");
  edit('content/signature-v3.js',"SIGNATURE_VERSION='3.4.1'","SIGNATURE_VERSION='3.5.0'");
  edit('content/signature-v3.js','ABILITY_REVISION=5','ABILITY_REVISION=6');
}
function simulate(variant,task,sample=null){
  const label=variant+'-'+task;
  const csv=file(label+'.sample.csv');
  if(sample)writeFileSync(csv,[fields.join(','),...sample.map(x=>x.line)].join('\n')+'\n');
  const concurrency=phase==='repeat'?String(Math.min(2,+workers)):workers;
  const run=spawnSync(process.execPath,['tools/clarity-duels.mjs',source(variant),label,sample?'csv':task,concurrency],
    {env:{...process.env,DUEL_CSV:csv,DUEL_JOB:'',DUEL_OUT:out,DUEL_REPLAY:task==='repeat'?'1':''},stdio:'inherit'});
  assert.equal(run.status,0);
  const keys=read(file(label+'.csv')).trim().split(/\r?\n/).slice(1).map(v=>v.split(',').slice(0,11).join(','));
  const fixture=sample||rows.filter(r=>r.tag===task);
  if(fixture.length)assert.deepEqual(keys,fixture.map(m=>m.line));
  const result=JSON.parse(read(file(label+'.json'))).results;
  const faults=result.filter(r=>r.unwarned);
  if(faults.length)console.log('warning audit',label,faults.length);
  for(const id of ['crimson','summoner']){
    const subset=result.filter((r,i)=>fixture.length&&(fixture[i].tag==='extra'?fixture[i].a===id:target(fixture[i],id)));
    if(subset.length)console.log(id,subset.filter(r=>r.winner===id).length,subset.length);
  }
}
if(phase==='decide'){
  for(const v of ['flight','giant','proposal'])prepare(v);
  const files=['README.md','matches.csv','node388.csv','verify.mjs'];
  writeFileSync(file('checksums.json'),JSON.stringify({
    version:process.version,platform:process.platform,arch:process.arch,
    input:Object.fromEntries(files.map(f=>[f,hash(read(join(input,f)))])),
    engine:Object.fromEntries(['base','flight','giant','proposal'].map(v=>[v,
      hash(read(join(source(v),'packages/sim/signature-finishers.js')).replaceAll('\r',''))]))
  },null,2));
  for(const v of ['base','proposal']){
    simulate(v,'extra',extra);
    simulate(v,'focus',rows.filter(r=>r.tag!=='extra'&&(target(r,'crimson')||target(r,'summoner'))));
  }
  for(const [v,job] of [['flight','crimson'],['giant','summoner']])simulate(v,'isolated',rows.filter(r=>target(r,job)));
}
if(phase==='regression'){
  for(const task of ['20','20fresh','20hold','20v19','15v19','fixed','fresh']){
    for(const v of ['base','proposal'])simulate(v,task);
  }
}
if(phase==='repeat'){
  for(const v of ['base','proposal'])simulate(v,'repeat',rows);
}
if(phase==='verify'){
  // The package's verifier is executable code. Only run the reviewed file.
  assert.equal(hash(read(join(input,'verify.mjs')).replaceAll('\r','')),
    '058c6f9a007f20a15a04e76eb4921830d6fdc6bfef288af90417733741cbe26b');
  for(const v of ['base','proposal'])for(const sample of ['differences','paired']){
    const run=spawnSync(process.execPath,[resolve(input,'verify.mjs'),resolve(source(v)),v,sample],{encoding:'utf8'});
    writeFileSync(file(v+'-'+sample+'.log'),run.stdout+run.stderr);
    console.log(v,sample,run.status,run.stdout.trim().split('\n').at(-1));
    if(run.status!==0)process.exitCode=1;
  }
}
console.log(phase,(Date.now()-clock)/1000,'seconds');

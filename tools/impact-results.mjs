// node tools/impact-results.mjs [run directory] [output directory]
// Summarise only completed, explicitly paired schedules, including swaps.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { SIGNATURE_CLASSES } from '../packages/content/signature-v3.js';
const [src='artifacts/v360/complete',out='docs/evidence-v3.6.0']=process.argv.slice(2);
mkdirSync(out,{recursive:true});
const ids=Object.keys(SIGNATURE_CLASSES), groups=[];
const versions=['base','display','field','wall','mace','recoil','soft','full','selected','narrower'];
const sum=(rows,key)=>rows.reduce((s,v)=>s+(typeof key==='function'?Number(key(v)):+v[key]),0);
const fixed=v=>Number(v.toFixed(4));
function metrics(rows){
  const n=rows.length,t=sum(rows,'ticks');
  const rate=k=>fixed(sum(rows,k)*3600/t);
  return {matches:n,seconds:fixed(t/n/60),contacts:sum(rows,'contact'),cpm:rate('contact'),fast:rate('fast'),
    none:sum(rows,r=>!r.contact),gap8:sum(rows,r=>r.gap>=480),gap10:sum(rows,r=>r.gap>=600),
    nudged:sum(rows,r=>r.nudge>0),adjustments:sum(rows,'nudge'),maxTurns:Math.max(...rows.map(r=>r.nudge)),
    degrees:fixed(sum(rows,'degrees')),within1s:sum(rows,'recontact'),wall:sum(rows,'wall'),slam:sum(rows,'slam'),
    hits:sum(rows,'hits'),ko:sum(rows,'ko'),extra:sum(rows,'boost')};
}
const index=r=>[r.lv,r.lv2,r.a,r.b,r.rep,r.swap,r.seed,r.p,r.q,r.d,r.e].join('/');
const data=[],classes=[],levels=[],drift=[],matches=[],roles=[],focus=[],focused=[];
// Predefined examples only. Classes with a mixed identity may appear in
// both the close-range and wall lists. These are independent cuts.
const ranged=['frost','seed','summoner','beam','prism'];
const cuts={melee:['mace','blade','gomu_pirate'],wall:['mace','crimson','cue_master']};
function load(file,dir=src){
 const [header,...lines]=readFileSync(dir+'/'+file,'utf8').trim().split(/\r?\n/);
 const keys=header.split(',');
 return lines.map(line=>{
   const fields=line.split(',');
   assert.equal(fields.length,keys.length,file);
   return Object.fromEntries(keys.map((k,i)=>[k,['a','b','p','q','d','e','winner','digest'].includes(k)?fields[i]:Number(fields[i])]));
 });
}
function output(name,rows){
 if(!rows.length)return;
 const keys=Object.keys(rows[0]);
 writeFileSync(out+'/balance-'+name+'.csv',[keys.join(','),...rows.map(r=>keys.map(k=>r[k]??'').join(','))].join('\n')+'\n');
}
function pairControls(current,reference){
 const selected=reference.filter((r,i)=>i%2===0);
 assert.equal(new Set(selected.map(r=>r.seed)).size,selected.length);
 for(let i=0;i<current.length;i+=2){
  const [a,b]=current.slice(i,i+2);assert.equal(a.seed,b.seed);
  assert.equal(a.swap,0);assert.equal(b.swap,1);assert.equal(index({...a,swap:1}),index(b));
 }
}
for(const group of ['fixed','fresh','reseed']){
 const files=readdirSync(src);
 if(!files.includes(group+'-base.csv'))continue;
 const base=load(group+'-base.csv');
 assert([5440,816].includes(base.length)||group==='reseed'&&base.length>=160);groups.push(group);
 const byKey=new Map(base.map(r=>[index(r),r]));
 if(base.length===5440&&existsSync(src+'/mace/'+group+'-oldMace.csv')){
   const includesMace=r=>r.a==='mace'||r.b==='mace';
   const reference=base.filter(includesMace);
   assert.equal(reference.length,640);
   for(const mode of ['base','full','oldMace','soft','field','narrowFull','oldWall']){
     const dir=['base','full'].includes(mode)?src:src+'/mace';
     const name=group+'-'+mode+'.csv';
     if(!existsSync(dir+'/'+name))continue;
     const rows=load(name,dir).filter(includesMace);
     assert.deepEqual(rows.map(index),reference.map(index));
     assert(rows.every(r=>r.revision===(mode==='base'?6:7)));
     const wins=r=>r.winner==='mace';
     focus.push({group,mode,before:sum(reference,wins),wins:sum(rows,wins),
       delta:fixed(100*(sum(rows,wins)-sum(reference,wins))/rows.length),...metrics(rows)});
     if(dir!==src)focused.push(...rows.map(r=>({group,mode,...r})));
   }
 }
 for(const mode of [...versions,'baseProbe','fullProbe','selectedProbe']){
  if(group==='reseed'&&mode.endsWith('Probe'))continue;
  const overlay=mode.startsWith('selected');
  const name=group+'-'+(overlay?'full':mode.replace('Probe',''))+'.csv';
  if(!files.includes(name))continue;
  let raw=load(name);
  if(overlay){
    if(!existsSync(src+'/mace/'+group+'-oldMace.csv'))continue;
    const keyed=new Map(load(group+'-oldMace.csv',src+'/mace').map(row=>[index(row),row]));
    assert.equal(keyed.size,640);
    // Only the mace passive turn coefficient changes. No other class reads it.
    raw=raw.map(row=>{
      if(row.a!=='mace'&&row.b!=='mace')return row;
      const replacement=keyed.get(index(row));
      assert(replacement&&replacement.side===244&&replacement.revision===7);
      keyed.delete(index(row));
      return replacement;
    });
    assert.equal(keyed.size,0);
  }
  const rows=mode.endsWith('Probe')?raw.filter(r=>r.rep===0&&[9,15,20].includes(r.lv)):raw,ref=rows.map(r=>byKey.get(index(r)));
  assert([5440,816].includes(rows.length)||group==='reseed'&&rows.length===base.length);assert(ref.every(Boolean));pairControls(rows,ref);
  assert(rows.every(r=>r.revision===(mode.startsWith('base')?6:7)),mode+' revision');
  if(mode==='full' && group==='fixed' && existsSync(out+'/balance-pilot.csv')){
    const prior=load('balance-pilot.csv',out);
    assert.equal(prior.length,rows.length);
    // The exploratory run straddled the metadata change. Do not relabel its rows.
    assert.equal(prior.filter(r=>r.revision===6).length,2721);
    for(const [i,row] of rows.entries()){
      const {revision,...actual}=row;
      const {revision:pilotRevision,...trial}=prior[i];
      assert.equal(revision,7);
      assert([6,7].includes(pilotRevision));
      assert.deepEqual(actual,trial,'changed after revision bump '+index(row));
    }
    console.log('Revision-independent match results:',prior.length);
  }
  if(mode==='mace'){
    let unchanged=0;
    for(const [i,r] of rows.entries()){
      if(r.a==='mace'||r.b==='mace')continue;
      const {revision,digest,...control}=ref[i];
      const {revision:current,...trial}=r;
      assert.deepEqual(trial,control,'mace turn leaked to '+index(r));unchanged++;
    }
    console.log('Non-mace controls unchanged:',unchanged);
  }
  if(mode==='display'){
    for(let i=0;i<rows.length;i++)assert.deepEqual({...rows[i],revision:ref[i].revision},ref[i],'display-only drift '+index(rows[i]));
  }
  const before=metrics(ref),after=metrics(rows);
  const pct=k=>fixed((after[k]/before[k]-1)*100),pp=k=>fixed((after[k]-before[k])*100/rows.length);
  const changed=rows.filter((r,i)=>r.winner!==ref[i].winner).length;
  const thresholds=[['cpm',pct('cpm') < -5],['fast',pct('fast') < -5],['gap8',pp('gap8')>3],['none',pp('none')>1],['time',Math.abs(pct('seconds'))>5]];
  const review=thresholds.filter(a=>a[1]).map(a=>a[0]).join('+')||'ok';
  data.push({group,mode,...after,changed,secondsPct:pct('seconds'),cpmPct:pct('cpm'),fastPct:pct('fast'),gap8pp:pp('gap8'),nonePP:pp('none'),review});
  for(const lv of [...new Set(rows.map(r=>r.lv))]){
    const pick=r=>r.lv===lv;
    levels.push({group,mode,lv,...metrics(rows.filter(pick))});
  }
  for(const [role,ids]of Object.entries(cuts)){
    const slice=rows.filter(r=>ids.includes(r.a)&&ranged.includes(r.b)||ids.includes(r.b)&&ranged.includes(r.a));
    if(slice.length){
      const wins=r=>ids.includes(r.winner),before=sum(slice,r=>wins(byKey.get(index(r)))),now=sum(slice,wins);
      roles.push({group,mode,role,before,wins:now,delta:fixed((now-before)*100/slice.length),...metrics(slice)});
    }
  }
  for(const id of ids){
    const which=r=>r.a===id||r.b===id;
    const own=rows.filter(which),previous=ref.filter(which);
    const won=r=>r.winner===id;
    const before=sum(previous,won),wins=sum(own,won),n=own.length;
    if(!n)continue;
    const delta=fixed((wins-before)*100/n);
    classes.push({group,mode,id,n,before,wins,delta,...metrics(own)});
    if(Math.abs(delta)<3)continue;
    const splits=new Map();
    for(const r of own){
      const key=r.a===id?'p':'q',side=key==='p'?'d':'e',enemy=r.a===id?r.b:r.a;
      for(const [split,item] of [['opponent',enemy],['build',[r.lv,r[key],r[side]].join('/')],['level',r.lv]]){
        const k=split+'/'+item,entry=splits.get(k)??{group,mode,id,delta,split,item,n:0,before:0,wins:0};
        entry.n++;
        entry.before+=+won(byKey.get(index(r)));entry.wins+=+won(r);
        splits.set(k,entry);
      }
    }
    drift.push(...splits.values());
  }
  if(!mode.endsWith('Probe'))matches.push(...rows.map(r=>({group,mode,source:overlay?(r.a==='mace'||r.b==='mace'?'oldMace':'full'):mode,...r,digest:r.digest??''})));
 }
}
assert(groups.length);
output('mace',focus);output('mace-matches',focused);output('ranges',roles);output('summary',data);output('classes',classes);output('levels',levels);output('breakdown',drift);output('matches',matches);
for(const d of data){
 console.log(d.group,d.mode,d.matches,d.seconds,d.cpm,d.fast,d.none,d.gap8,d.ko,d.extra,d.review,
   classes.filter(c=>c.group===d.group&&c.mode===d.mode&&Math.abs(c.delta)>=3).map(c=>c.id+' '+c.delta));
}

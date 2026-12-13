// For each of 20, 20fresh, 20hold, run tools/clarity-duels.mjs with
// labels base-<set> from the base tree and impact-<set> from this tree.
// Both label files live under DUEL_OUT. Keep mirror pairs in input order.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const path=process.env.DUEL_OUT||'artifacts/v360/high';
const dest='docs/evidence-v3.6.0';
mkdirSync(dest,{recursive:true});
const comparisons=['set,lv,lv2,a,b,rep,swap,seed,p,q,d,e,winner35,winner36,ko35,ko36,ticks35,ticks36'];
const tests=['20','20fresh','20hold'];
const classes=new Map(),splits=new Map();
function record(map,key,winBefore,winAfter){
  const rec=map.get(key)??[0,0,0];
  rec[0]++;rec[1]+=Number(winBefore);rec[2]+=Number(winAfter);
  map.set(key,rec);
}
const summary={};
function read(name){
  const [header,...rows]=readFileSync(path+'/'+name+'.csv','utf8').trim().split(/\r?\n/);
  const {info}=JSON.parse(readFileSync(path+'/'+name+'.json'));
  assert.equal(rows.length,1088);
  assert.equal(header.split(',')[11],'winner');
  return {info,rows:rows.map(row=>row.split(','))};
}
for(const set of tests){
  const base=read('base-'+set),impact=read('impact-'+set);
  assert.equal(base.info.abilityRevision,6);
  assert.equal(impact.info.abilityRevision,7);
  const totals=summary[set]={games:base.rows.length,baseDigest:base.info.digest,impactDigest:impact.info.digest,
    winnerChanged:0,ko35:0,ko36:0,ticks35:0,ticks36:0};
  for(const [i,old] of base.rows.entries()){
    const row=impact.rows[i];
    assert.deepEqual(old.slice(0,11),row.slice(0,11));
    assert.equal(+row[5],i%2);
    if(i%2)assert.equal(row[6],impact.rows[i-1][6]);
    const [a,b]=row.slice(2,4);
    assert.ok([a,b].includes(old[11])&&[a,b].includes(row[11]));
    totals.winnerChanged+=Number(old[11]!==row[11]);
    totals.ko35+=+old[12];totals.ko36+=+row[12];
    totals.ticks35+=+old[13];totals.ticks36+=+row[13];
    comparisons.push([set,...row.slice(0,11),old[11],row[11],old[12],row[12],old[13],row[13]].join(','));
    for(const [id,key] of [[a,7],[b,8]]){
      const pick=row[key].at(-1),before=old[11]===id,after=row[11]===id;
      for(const label of ['all',pick])record(classes,id+','+label,before,after);
      for(const sample of ['all',set]){
        for(const opp of ['all',id===a?b:a]){
          for(const way of ['all',pick])record(splits,[id,sample,opp,way].join(','),before,after);
        }
      }
    }
  }
}
function table(map,title){
const lines=[title+',games,wins35,wins36,pct35,pct36,delta_pp'];
for(const [key,[games,a,b]] of [...map].sort()){
  lines.push([key,games,a,b,...[a,b,b-a].map(n=>(100*n/games).toFixed(2))].join(','));
}
return lines;
}
for(const [file,rows] of [['high-pairs',comparisons],['high-classes',table(classes,'class,lv20')],
  ['high-opponents',table(splits,'class,set,opponent,lv20')]])
  writeFileSync(dest+'/'+file+'.csv',rows.join('\n')+'\n');
writeFileSync(dest+'/high.json',JSON.stringify(summary,null,2)+'\n');
console.table(summary,['games','winnerChanged','ko35','ko36','ticks35','ticks36']);

import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {SIGNATURE_CLASSES,SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {summarizeEvents} from '../packages/sim/replay.js';

if(isMainThread){
  const out='docs/evidence-v3.3.1';
  const expected=(await readFile(out+'/combat-3.3.0.csv','utf8')).trim().split(/\r?\n/).slice(1);
  const rows=process.argv.includes('--check-report')?
    JSON.parse(await readFile(out+'/combat-names.json','utf8')):
    await Promise.all([9,15,16].map(level=>new Promise((resolve,reject)=>{
    const w=new Worker(new URL(import.meta.url),{workerData:level});
    w.once('message',resolve);w.once('error',reject);
  })));
  await mkdir(out,{recursive:true});
  if(!process.argv.includes('--check-report'))await writeFile(out+'/combat-names.json',JSON.stringify(rows,null,2)+'\n');
  // Hidden base actions are class-specific but not unlockable cards.
  const known=new Set([...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].map(card=>card.id));
  known.add('v3:gomu_pirate:base:a');known.add('v3:muhahan:base:a');
  for(const row of rows){
    console.log(row.level,row.records,row.hits,row.unknown);
    assert.deepEqual(row.unknown,{});
    const badIds=Object.fromEntries(Object.entries(row.counts)
      .filter(([id])=>id.startsWith('v3:')&&!known.has(id)).map(([id,item])=>[id,item.hits]));
    assert.deepEqual(badIds,{});
  }
  assert.equal(rows.reduce((n,r)=>n+r.legacyGeneric,0),8132);
  assert.deepEqual(rows.map(r=>[r.level,r.n,r.ko,r.n-r.ko,r.sha256].join(',')),expected);
}else{
  const jobs='crimson frost bolt mace seed blade portal summoner crystal beam cue_master scrap_mech prism gravity hourglass gomu_pirate muhahan'.split(' ');
  assert.deepEqual(Object.keys(SIGNATURE_CLASSES),jobs,'use the v3.3.0 fixture order');
  const pattern=['a','b','c','abc','bca','cab'];

  const counts={},unknown={},l=workerData;
  let hits=0,records=0,groups=0,legacyGeneric=0;
  const oldNames=new Set('mace wallslam blade trinity body beam dash icewave ice-shatter familiar absorb block largest-hit burn poison'.split(' '));
  const hash=createHash('sha256');
  let ko=0,n=0;
  for(let i=0;i<17;i++)for(let j=i+1;j<17;j++)for(let rep=0;rep<6;rep++)for(let sw=0;sw<2;sw++){
    const d=pattern[rep],f=pattern[(rep+1+(i+j)%2)%3+3*Math.floor(rep/3)];
    const seed=(rep<3?700000:710000)+(i*17+j)*20+rep;
    const z=(rep+i+j)%2?'a':'b',w=z==='a'?'b':'a';
    const b=[{id:'p',name:jobs[i],...signaturePreset(jobs[i],l-1,d,z)},{id:'q',name:jobs[j],...signaturePreset(jobs[j],l-1,f,w)}];
    if(sw)b.reverse();
    const a=createArena(b,{id:'probe',seed,outcomePolicy:'ranking'});
    const events=[];
    while(!a.done){
      stepArena(a);
      if(a.tick>2400||a.eventOverflow)throw Error('invalid arena');
      events.push(...a.tickEvents);
      for(const e of a.tickEvents)if(e.type==='hit')hash.update(JSON.stringify([a.tick,e.kind,e.sourceId,e.targetId,e.damage]));
    }
    assert(['p','q'].includes(a.outcome.winnerId));
    for(const p of b){
      const report=summarizeEvents(events,p.id,b);
      const dealt=events.filter(e=>e.type==='hit'&&e.sourceId===p.id&&e.damage>0);
      const old=new Map();
      for(const e of dealt)old.set(e.kind,(old.get(e.kind)??0)+e.damage);
      if([...old].sort((a,b)=>Math.round(b[1]*10)-Math.round(a[1]*10)).slice(0,2).some(([k])=>!oldNames.has(k)))legacyGeneric++;
      assert.equal(report.damage,Math.round(dealt.reduce((s,e)=>s+e.damage,0)*10)/10);
      const ids=report.details.flatMap(x=>x.eventIds);
      assert.equal(ids.length,dealt.length);
      assert.equal(new Set(ids).size,dealt.length);
      records++;hits+=ids.length;groups+=report.details.length;
      for(const hit of report.details){
        const key=hit.abilityId??hit.domainId??(p.classId+':'+hit.kind);
        counts[key]??={name:hit.name,hits:0};
        counts[key].hits+=hit.count;
        if(!hit.name||['기타 피해','기술 적중'].includes(hit.name))unknown[key]=(unknown[key]||0)+hit.count;
      }
    }
    n++;ko+=a.outcome.reason==='ko';
    hash.update(JSON.stringify([l,i,j,rep,sw,a.tick,a.outcome.winnerId,a.outcome.reason]));
  }

  parentPort.postMessage({level:l,n,ko,sha256:hash.digest('hex'),records,hits,groups,legacyGeneric,unknown,counts});
}

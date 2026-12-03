import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {sourceFingerprint} from './source-fingerprint.mjs';
const root=path.resolve(process.env.V24_TARGET_ROOT??'.'),load=p=>import(pathToFileURL(path.join(root,p)));
const [{createArena,stepArena},{BALL_CATALOG}]=await Promise.all([load('packages/sim/index.js'),load('packages/content/balls.js')]);
const source=await sourceFingerprint(root,{directories:['packages'],excludeDirectories:['packages/replay']});
const form=(profile,id)=>{const f=BALL_CATALOG.find(f=>f.classId===profile&&f.tier===5);return {...f,id,name:profile,ballId:f.id};};
const rows=[];
for(let seed=1;seed<=24;seed++){
  const a=createArena([form('reactor','O'),form('gulper','G')],{seed,outcomePolicy:'ranking'}),b=a.index.get('G');let captures=0,fed=0,mouthTicks=0;const fedRoots=new Set();
  while(!a.done){for(const o of a.objects)if(o.owner===b&&o.kind==='hero-spit'&&o.ateFood)fedRoots.add(o.rootAttackId);stepArena(a);for(const e of a.tickEvents){if(e.sourceId==='G'&&e.kind==='hero-gulp')captures++;if(e.sourceId==='G'&&e.kind==='hero-spit'&&e.damage>0&&fedRoots.has(e.rootAttackId))fed++;}if(b.hero.phase==='mouth')mouthTicks++;}
  rows.push({seed,captures,spitHits:fed,progress:b.hero.progress,stage:b.hero.stage,winner:a.outcome?.winnerId,seconds:a.tick/60,mouthTicks});
}
const report={source,generatedAt:new Date().toISOString(),sourceStable:source.sha256===(await sourceFingerprint(root,{directories:['packages'],excludeDirectories:['packages/replay']})).sha256,scope:'24 preselected seeds 1..24, natural legal Lv.16 reactor/gulper; no priming, no trait synthetic screen. Cross-version comparison includes physics and other version changes, not an isolated causal ablation.',rows,totals:{captures:rows.reduce((a,r)=>a+r.captures,0),spitHits:rows.reduce((a,r)=>a+r.spitHits,0),evolved:rows.filter(r=>r.stage>0).length,wins:rows.filter(r=>r.winner==='G').length}};
await fs.writeFile(process.env.GULPER_OUT??'artifacts/v24-gulper.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report.totals));
if(!report.sourceStable)process.exitCode=1;

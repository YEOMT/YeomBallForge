import {writeFile,mkdir} from 'node:fs/promises';
import {AUGMENT_LEVELS} from '../packages/content/signature-v3.js';
import {shot as captureShot,record} from './signature-v31-showcase.mjs';

const jobs=['gomu_pirate','muhahan'];
const out='docs/evidence-v3.2/';
export async function showcase(page,capture){
  await mkdir(out+'gallery',{recursive:true});
  const log=[],segments=[];
  const shot=(job,level,dir,mode)=>captureShot(job,level,dir,mode,jobs.find(id=>id!==job),log);
  for(const level of AUGMENT_LEVELS){
    const rows=[];
    for(const job of jobs){
      const items=Array.from('abc',d=>shot(job,level,d));
      for(const {frame,prior,label} of items)rows.push({frame,prior,label});
      if([9,15,20].includes(level))
        segments.push(items.map(({title,frames})=>({level,title,frames})));
    }
    await capture('gallery/lv'+level,rows,3,390,450);
    console.log('captured',level);
  }
  for(const mode of ['solo','duel']){
    const domains=jobs.flatMap(job=>Array.from('ab',d=>shot(job,16,d,mode)));
    await capture('gallery/'+mode,domains.map(({prior,frame,label})=>({prior,frame,label})),2,454,520);
  }
  await writeFile(out+'gallery/manifest.json',JSON.stringify(log,null,2)+'\n');
  if(log.length!==50||log.some(x=>!x.found||x.frame<x.firstAction))throw new Error('missing confirmed action');
  await record(page,segments,out);
}

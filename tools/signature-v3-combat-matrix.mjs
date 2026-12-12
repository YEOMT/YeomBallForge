import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';

const ids=Object.keys(SIGNATURE_CLASSES),normal=ids.filter(k=>!SIGNATURE_CLASSES[k].hidden),hidden=ids.filter(k=>!normal.includes(k));
const builds=['a','b','c','abc','bca','cab'];
const repeats=Number(process.env.V3_REPEATS||5);
const out=process.env.V3_MATRIX_OUT||'docs/evidence-v3.2/matrix.json';
const report={repeats,groups:{},matches:[]};
const build=(id,cls,lv,pattern,zone)=>({...signaturePreset(cls,lv-1,pattern,zone),id,name:id});
for(const [key,l,r] of [['20v19',20,19],['20v20',20,20],['15v19',15,19],['normalHidden',16,16],['early',9,9]]){
  const stats=report.groups[key]={matches:0,leftWins:0,ko:0,transcendCasts:0,byClass:{},byPattern:{},peakObjects:0,peakEvents:0};
  const track=(dict,k,success)=>{const row=dict[k]??={wins:0,total:0};row.total++;if(success)row.wins++;};
  for(let round=0;round<repeats;round++)for(let i=0;i<(key==='normalHidden'?normal.length:ids.length);i++){
    for(let j=0;j<3;j++){
      const pattern=builds[j+3*(round%2)],other=builds[(i+round+j)%6];
      const left=key==='normalHidden'?normal[i]:ids[i],right=key==='normalHidden'?hidden[(round+j+i)%hidden.length]:ids[(i+1+(round*5+j*3)%(ids.length-1))%ids.length];
      const seed=300000+round*1024+i*8+j;
      const p=build('p',left,l,pattern,round%2?'a':'b'),q=build('q',right,r,other,round%2?'b':'a');
      const a=createArena(round%2?[p,q]:[q,p],{seed,id:'matrix',outcomePolicy:'ranking'});
      let ult=0,activations=0,signatureDamage=0;
      const warnings=new Set();
      while(!a.done){
        stepArena(a);
        assert.ok(!a.eventOverflow);
        stats.peakObjects=Math.max(stats.peakObjects,a.objects.length+a.sig.objects.length);
        stats.peakEvents=Math.max(stats.peakEvents,a.tickEvents.length);
        for(const e of a.tickEvents){
          if(e.type==='signature-warning'&&e.tick<=90)warnings.add(e.sourceId);
          if(e.sourceId!=='p'||!e.abilityId)continue;
          if(e.type==='signature'&&e.kind==='transcend')ult++;
          if(e.type==='signature'&&e.kind==='augment')activations++;
          if(e.type==='hit')signatureDamage+=e.damage;
        }
      }
      if(l===20)assert.ok(warnings.has('p'));
      if(r===20)assert.ok(warnings.has('q'));
      assert.ok(a.balls.every(b=>Number.isFinite(b.x+b.y+b.hp+b.damage)));
      assert.ok(a.tick<=2400&&a.outcome.winnerId);
      const win=a.outcome.winnerId==='p';
      stats.matches++;stats.leftWins+=Number(win);stats.ko+=Number(a.outcome.reason==='ko');stats.transcendCasts+=ult;
      track(stats.byClass,left,win);track(stats.byPattern,pattern,win);
      report.matches.push({key,seed,left,right,pattern,other,win,tick:a.tick,reason:a.outcome.reason,activations,signatureDamage:Math.round(signatureDamage)});
    }
  }
  console.log(key,stats.leftWins,'/',stats.matches,'KO',stats.ko,'peak',stats.peakObjects,'class wins',Object.values(stats.byClass).map(s=>s.wins).join(','));
}
await mkdir('docs/evidence-v3.2',{recursive:true});
await writeFile(out,JSON.stringify(report)+'\n');

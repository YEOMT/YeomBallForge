// Run cohorts in fresh processes to avoid attributing the old engine's retained heap to the new one.
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const script=fileURLToPath(import.meta.url),cohort=process.argv[2];
if(!cohort){
  const records=['old36','current36','currentNew'].map(group=>{
    const result=spawnSync(process.execPath,['--expose-gc',script,group],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
  });
  assert.equal(records[0].totalTicks,records[1].totalTicks);
  console.table(records);
  writeFileSync('docs/evidence-v3.14.0/performance.json',JSON.stringify(records,null,2)+'\n');
}else{
  const path=cohort==='old36'?'../artifacts/v314/base/':'../';
  const {signaturePreset}=await import(path+'packages/content/signature-build.js');
  const {SIGNATURE_CLASSES}=await import(path+'packages/content/signature-v3.js');
  const {createArena,stepArena,arenaSnapshot}=await import(path+'packages/sim/arena.js');
  const ids=Object.keys(SIGNATURE_CLASSES);
  const x=[],cpu=[],bytes=[],rss=[],heap=[];let totalTicks=0;
  const quantile=(s,p)=>s.sort((a,b)=>a-b)[Math.floor(s.length*p)];
  for(let k=-36;k<216;k++){
    const j=Math.abs(k),level=j%2?19:15;
    const pair=[cohort==='currentNew'?36+j%4:j%36,(j+1+Math.floor(j/36))%36].map((z,n)=>({
      ...signaturePreset(ids[z],level,['abcabca','bcabcab','cabcabc'][j%3],'ab'[(j+n)%2]),id:String(n),name:ids[z]}));
    const a=createArena(pair,{id:'bench',mode:'duel',seed:314700+k,outcomePolicy:'ranking',limitTicks:2400});
    const before=process.cpuUsage(),now=performance.now();
    while(!a.done){
      stepArena(a);
      if(k>=0&&(a.tick%120===0||a.done))bytes.push(Buffer.byteLength(JSON.stringify(arenaSnapshot(a))));
    }
    if(k<0)continue;
    x.push(performance.now()-now);totalTicks+=a.tick;
    const used=process.cpuUsage(before);cpu.push((used.user+used.system)/1000);rss.push(process.memoryUsage.rss()/2**20);
    if(k%36===35){global.gc();heap.push(+(process.memoryUsage().heapUsed/2**20).toFixed(2))}
  }
  const pct=y=>[.5,.95].map(p=>+quantile(y,p).toFixed(2));
  console.log(JSON.stringify({cohort,matches:x.length,totalTicks,wallMs:pct(x),cpuMs:pct(cpu),snapshotBytes:pct(bytes),rssMiB:pct(rss),heapAfterGC:heap}));
}

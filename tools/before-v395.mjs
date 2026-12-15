// Run before modifying gameplay. Same pair index and seat offset as v393 matrix.
import assert from 'node:assert/strict';
import {readFileSync as read,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
const prev='docs/evidence-v3.9.4/',out='docs/evidence-v3.9.5/';
const {roster,patterns}=JSON.parse(read(prev+'balance/holdout/matrix.json'));
const hash=f=>createHash('sha256').update(read('public/'+f)).digest('hex');
const art=read(prev+'assets.csv','utf8').trim().split(/\r?\n/).slice(1);
assert.equal(art.length,234);
for(const row of art){const cols=row.split(',');assert.equal(hash(cols[4]),cols.at(-1));}
const report={SIGNATURE_HANDSHAKE,roster,verifiedHashes:art.length,bgm:hash('assets/audio/ball-forge.mp3'),arena:hash('assets/arena-v394.svg')};
if(process.argv.includes('--verify')){
  const baseline=JSON.parse(read(out+'before.json'));
  const {SIGNATURE_CLASSES}=await import('../packages/content/signature-v3.js');
  assert.deepEqual(Object.keys(SIGNATURE_CLASSES).sort(),[...baseline.roster].sort());
  for(const k of ['verifiedHashes','bgm','arena'])assert.equal(report[k],baseline[k]);
  assert.equal(JSON.parse(read('package.json')).version,'3.9.5');
  assert.deepEqual({...SIGNATURE_HANDSHAKE},{...baseline.SIGNATURE_HANDSHAKE,
    buildVersion:'3.9.5',contentVersion:'3.9.5',combatVersion:'3.9.5',abilityRevision:14});
  writeFileSync(out+'release.json',JSON.stringify({...report,status:'PASS'},null,2)+'\n');
  process.exit(0);
}
assert.equal(SIGNATURE_HANDSHAKE.buildVersion,'3.9.4','Use --verify on the release branch');
const balanced=['aaaaaaa','cccccca','bbbbbbb','aaaaaab','ccccccc','bbbbbbc'];
const counts={prism:['ab',18],crystal:['aa',8],sig_balloon:['bb',10],sig_warlord:['ac',12],sig_one_punch:['bb',18]};
const wins=Object.fromEntries(Object.keys(counts).map(k=>[k,0]));
let pair=0,cancel=0;
for(const [i,x] of roster.entries())for(const y of roster.slice(i)){
 pair++;if(x===y)continue;
 for(const k of [x,y]){
  if(k!=='sig_rail'&&!counts[k])continue;
  const rail=k==='sig_rail',profiles=rail?patterns:balanced;
  for(const seat of rail?[0]:[0,1])for(const idx of rail?[1]:[0,1,2,3,4,5]){
    const side=k===x?seat:1-seat;
    const builds=(side?[y,x]:[x,y]).map((id,j)=>{
     const p=idx+3*(side^j)+pair;
     return {...signaturePreset(id,19,profiles[p%profiles.length],(p%2===1)!==rail?'a':'b'),id:String(j),name:id};
    });
    const b=builds[seat];
    if(!rail&&b.awakeningPick+b.augmentPicks[20]!==counts[k][0])continue;
    const a=createArena(builds,{seed:rail?592202:793301+idx});
    while(!a.done){
     const s=a.balls[seat].sig.state.rail39?.sliding;stepArena(a);
     if(rail&&s&&!a.balls[seat].sig.state.rail39?.sliding){
      if(!a.tickEvents.some(e=>e.kind==='rail-launch'&&e.sourceId===b.id)&&(a.tickEvents.some(e=>e.bodyContact)||a.impact?.contacts.at(-1)?.tick===a.tick))cancel++;
      break;
     }
    }
    if(!rail)wins[k]+=Number(a.outcome.winnerId===b.id);
  }
 }
}
assert.equal(cancel,20);for(const [k,v] of Object.entries(counts))assert.equal(2*wins[k],v[1],k);
writeFileSync(out+'before.json',JSON.stringify({...report,cancel,wins,counts},null,2)+'\n');
console.log(report,wins,cancel);

import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
const baseline=resolve(process.argv[2]??'../ballforge-v2.4'),current=resolve('.'),probe=fileURLToPath(new URL('./knockout-probe.mjs',import.meta.url));
function fingerprint(root){const h=createHash('sha256');for(const folder of ['packages/content','packages/sim'])for(const file of readdirSync(resolve(root,folder)).filter(x=>x.endsWith('.js')).sort()){h.update(folder+'/'+file);h.update(readFileSync(resolve(root,folder,file)));}return h.digest('hex');}
const fingerprints={baseline:fingerprint(baseline),current:fingerprint(current)};
const cases=[['v2.4 default',baseline],['v2.4 pressure removed only',baseline,{pressure:false}],['v2.5 default',current],['v2.5 burning disabled only',current,{burning:false}],['v2.5 radius15 only',current,{radius:15}],['v2.5 directScale1 only',current,{directScale:1}]];
const cohorts=[];
for(const [name,root,tuning] of cases){const args=[probe,root];if(tuning)args.push(JSON.stringify(tuning));const r=spawnSync(process.execPath,args,{encoding:'utf8',maxBuffer:4*1024*1024});if(r.status!==0)throw Error(`${name}: ${r.stderr}`);cohorts.push({name,...JSON.parse(r.stdout)});}
if(fingerprint(current)!==fingerprints.current||fingerprint(baseline)!==fingerprints.baseline)throw Error('Combat source changed during the ablation: rerun all cohorts');
console.log(JSON.stringify({kind:'legal-unprimed-natural-motion',fingerprints,selection:'14 disclosed subjects versus six disclosed opponents, seeds401/402, same legal Lv15 forms; directional tuning sample, not a full-grid balance pass',cohorts},null,2));

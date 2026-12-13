// Rebuild the diagnostic arms from the read-only base revision. Never patches the checkout.
// Requires Git and tar. Run from repository root. Use the printed paths as <tree>
// in tools/clarity-duels.mjs. No server, client or production imports these deltas.
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,mkdtempSync,cpSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const base=JSON.parse(readFileSync('spec/rules.json')).baseCommit;
assert.equal(base,'0f65db43af98e7b0d7fac5c03a94eedf876f2168');
const parent='artifacts';
mkdirSync(parent,{recursive:true});
const tmp=mkdtempSync(join(parent,'clarity-'));
const cwd=join(tmp,'base232');
mkdirSync(cwd);
const tar=execFileSync('git',['archive',base,'packages'],{maxBuffer:32*1024*1024});
execFileSync('tar',['-xf','-','-C',cwd],{input:tar});
writeFileSync(join(tmp,'package.json'),'{"type":"module"}');
console.log('base232',cwd);
const deltas=JSON.parse(gunzipSync(readFileSync('tools/fixtures/clarity-stages.json.gz')));
let previous=cwd;
for(const {label,patch,files} of deltas){
 assert.ok(['size240','six','seven','twin','aux','pre20'].includes(label));
 const dir=join(tmp,'stage-'+label);
 cpSync(previous,dir,{recursive:true});
 const root=dir.replaceAll('\\','/')+'/packages';
 execFileSync('git',['apply','--no-index','--directory='+root,'-'],{input:patch});
 for(const [file,hash] of Object.entries(files)){
   const src=readFileSync(join(root,file),'utf8').replaceAll('\r','');
   assert.equal(createHash('sha256').update(src).digest('hex'),hash,file);
 }
 previous=dir;
 console.log(label,dir);
}

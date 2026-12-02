// Run after git add. Relates measured Windows bytes to Git's LF-normalized blobs.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {sourceFingerprint} from './source-fingerprint.mjs';
const files=['package.json','package-lock.json'];
async function walk(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const rel=dir+'/'+entry.name;if(entry.isDirectory())await walk(rel);else if(entry.isFile())files.push(rel);}}
for(const dir of ['apps','packages','public'])await walk(dir);files.sort();
const response=spawnSync('git',['cat-file','--batch'],{input:Buffer.from(files.map(f=>':'+f+'\n').join('')),maxBuffer:16*1024*1024});
if(response.error)throw response.error;assert.equal(response.status,0,response.stderr?.toString());
let offset=0;const hash=createHash('sha256'),differences=[];
for(const file of files){
  const end=response.stdout.indexOf(10,offset),header=response.stdout.subarray(offset,end).toString();
  const match=header.match(/^[a-f0-9]+ blob (\d+)$/);assert.ok(match,file+': '+header);
  const size=Number(match[1]),blob=response.stdout.subarray(end+1,end+1+size),working=await fs.readFile(file);offset=end+size+2;
  hash.update(file+'\0');hash.update(blob);hash.update('\0');
  if(!blob.equals(working)){
    assert.ok(Buffer.from(working.toString('utf8')).equals(working),file+' changed binary bytes');
    assert.ok(Buffer.from(working.toString('utf8').replaceAll('\r\n','\n')).equals(blob),file+' differs beyond CRLF normalization');
    differences.push({path:file,change:'Only CRLF to LF per .gitattributes',workingBytes:working.length,stagedBytes:blob.length});
  }
}
assert.equal(offset,response.stdout.length);
const report={status:'PASS',scope:'Staged runtime blobs before commit; tests and browser reports retain their exact working-file fingerprint. Only Git line-ending normalization may differ.',working:await sourceFingerprint('.'),staged:{algorithm:'SHA-256 of sorted runtime paths and bytes',files:files.length,sha256:hash.digest('hex')},differences};
await fs.writeFile('docs/evidence-v2.3/staged-source.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));

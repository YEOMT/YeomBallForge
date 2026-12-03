import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {sourceFingerprint} from './source-fingerprint.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function verifiedDescriptionCorrections(){
  const proof=JSON.parse(await fs.readFile('docs/evidence-v2.4/description-corrections.json','utf8'));
  assert.deepEqual(proof.files.map(f=>f.path).sort(),['packages/content/awakening.js','packages/content/domain-descriptions.js']);
  const restored=new Map();
  for(const row of proof.files){
    const bytes=await fs.readFile(row.path);assert.equal(digest(bytes),row.afterSha256,row.path+' final bytes');
    let text=bytes.toString('utf8');
    for(const edit of [...row.replacements].reverse()){
      assert.ok(edit.old&&edit.new&&edit.old!==edit.new&&Number.isInteger(edit.count)&&edit.count>0);
      assert.equal(text.split(edit.new).length-1,edit.count,row.path+' exact new text count');
      text=text.replaceAll(edit.new,edit.old);
    }
    const original=Buffer.from(text,'utf8');assert.equal(digest(original),row.beforeSha256,row.path+' exact original bytes');
    restored.set(row.path,original);
  }
  return {proof,restored};
}

// This does not disguise the current raw source hash. It reconstructs only the
// enumerated UI prose edits and proves the entire measured input is identical.
export async function measuredCombatSource(){
  const current=await sourceFingerprint('.',{directories:['packages'],excludeDirectories:['packages/replay']});
  const {proof,restored}=await verifiedDescriptionCorrections(),files=['package.json','package-lock.json'];
  async function walk(rel){for(const e of await fs.readdir(rel,{withFileTypes:true})){const p=rel+'/'+e.name;if(p==='packages/replay')continue;if(e.isDirectory())await walk(p);else if(e.isFile())files.push(p);}}
  await walk('packages');const hash=createHash('sha256');
  for(const file of files.sort()){hash.update(file+'\0');hash.update(restored.get(file)??await fs.readFile(file));hash.update('\0');}
  const measured={...current,sha256:hash.digest('hex')};
  assert.equal(files.length,42);assert.equal(measured.sha256,'68c93e02ae1ec74b0d41769456fcad98c140b5ac83f203c20e8c5f308f0e6631');
  return {current,measured,corrections:proof.files,scope:'Measured combat bytes are reconstructed by reverting only the exact, SHA-verified presentation strings listed in description-corrections.json. All other bytes, including every mechanic and numeric value, must match the measured 42-file source. The current raw source hash is reported separately. This is not a new simulation run.'};
}

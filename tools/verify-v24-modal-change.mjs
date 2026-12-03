import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {sourceFingerprint} from './source-fingerprint.mjs';
import {verifiedDescriptionCorrections} from './presentation-equivalence-v24.mjs';

const dir='docs/evidence-v2.4',beforeFile=dir+'/runtime-before-modal-cleanup.json';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const normalize=text=>text.replaceAll('\r\n','\n');
async function files(){
  const paths=['package.json','package-lock.json'];
  async function walk(rel){for(const e of await fs.readdir(rel,{withFileTypes:true})){const p=rel+'/'+e.name;if(e.isDirectory())await walk(p);else if(e.isFile())paths.push(p);}}
  for(const rel of ['apps','packages','public'])await walk(rel);
  return await Promise.all(paths.sort().map(async file=>({file,sha256:sha(await fs.readFile(file))})));
}
if(process.argv.includes('--capture')){
  const source=await sourceFingerprint('.');assert.equal(source.sha256,'e29c747287e70fa140261baa374d1719c5f1c00519365d2117a2959c8630ad36');
  const rows=await files(),sessionNormalizedSha=sha(normalize(await fs.readFile('public/session.js','utf8')));
  assert.equal((await sourceFingerprint('.')).sha256,source.sha256);
  await fs.writeFile(beforeFile,JSON.stringify({capturedAt:new Date().toISOString(),source,files:rows,sessionNormalizedSha},null,2));
  console.log('Captured pre-modal runtime '+source.sha256);
}else{
  const before=JSON.parse(await fs.readFile(beforeFile,'utf8')),rows=await files(),old=new Map(before.files.map(r=>[r.file,r.sha256]));
  assert.equal(rows.length,before.files.length);
  const changed=rows.filter(r=>old.get(r.file)!==r.sha256).map(r=>r.file);
  assert.deepEqual(changed,['packages/content/awakening.js','packages/content/domain-descriptions.js','public/session.js']);
  const {proof,restored}=await verifiedDescriptionCorrections();
  for(const [file,bytes]of restored)assert.equal(sha(bytes),old.get(file),file+' rendering measurement bytes');
  const session=normalize(await fs.readFile('public/session.js','utf8'));
  const insertion='    closeLab(d);\n';assert.equal(session.split(insertion).length,2,'only one explicit modal cleanup insertion');
  assert.equal(sha(session.replace(insertion,'    if (d.open) d.close();\n')),before.sessionNormalizedSha,'the only SessionUI source change must replace native close with explicit replay cleanup');
  const full=await sourceFingerprint('.');
  const report={status:'PASS',generatedAt:new Date().toISOString(),measuredRuntime:before.source,finalRuntime:full,changedFiles:changed,changes:['SessionUI.modal replaces native dialog.close with closeLab(d) before replacing the shared dialog.','Exact presentation strings for three hero finishers now describe actual existing mechanics.'],descriptionCorrections:proof.files,usageAudit:proof.usageAudit,unchangedRuntimeFiles:rows.length-3,scope:'The standalone render/scenes harness constructs ArenaView and replaces document.body with its own canvas. It does not instantiate SessionUI, call its generic modal, or read the corrected prose fields. Every other runtime byte is identical; exact reversion also matches the original two content-file bytes. This supports reusing that measured rendering workload, not testing the changed modal or prose UI. Full tests/build and classroom/replay/Pages regressions are rerun on the final runtime. Raw measured and final source hashes remain distinct.'};
  await fs.writeFile(dir+'/render-source-equivalence.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}

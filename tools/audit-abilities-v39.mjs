// Join the supplied 168-row design inventory to real passing node:test cases.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES,signaturePick} from '../packages/content/signature-v3.js';

const input=readFileSync('spec/data/abilities-v39.csv','utf8').trim().split(/\r?\n/);
const output=[input.shift()+',runtimeId,implementation,testFile,testId,status'];
const log=readFileSync(process.argv[2],'utf8');
const names=new Set([...log.matchAll(/(?:✔|ok \d+ -) (sig_\w+:\d+:(?:base|[abc]))\s/g)].map(m=>m[1]));
const methods={
  sig_brawler:'openCombo/swing',sig_taichi:'taichi',sig_rail:'startRide/launch/rail',sig_bomb:'plant/roll/detonate',
  sig_one_punch:'punch/wallRider',sig_balloon:'balloonBuild/balloon/balloonWall',sig_warlord:'prepare/start/release'
};
const ids=new Set();
for(const line of input){
  const fields=line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(s=>s.replace(/^"|"$/g,'').replaceAll('""','"'));
  assert.equal(fields.length,9);
  const [id,ball,,type,level,choice,,name,effect]=fields;
  const cl=SIGNATURE_CLASSES[id],dir=choice==='-'?'base':choice.toLowerCase(),key=id+':'+level+':'+dir;
  const card=signaturePick(id,type==='awakening'?'domain':level,dir);
  const runtime=type==='base'?'v3:'+id+':base:a':card.id;
  assert.equal(cl.n[0],ball.replace('(가칭)',''));
  assert.equal(type==='base'?cl.desc:card.summary,effect,key);
  if(card)assert.equal(card.name,name.split(' · ').at(-1),key);
  assert.ok(!ids.has(runtime)&&names.has(key),key);ids.add(runtime);
  const kind=cl.hidden?'hidden':'normal';
  const impl='packages/sim/signature-'+(id==='sig_warlord'?'grab':kind)+'39.js';
  const source=readFileSync(impl,'utf8');
  for(const method of methods[id].split('/'))assert.ok(source.includes('function '+method+'('),method);
  output.push([line,runtime,impl+'#'+methods[id],'tests/v39-'+kind+'.test.js',key,'PASS'].join(','));
}
assert.equal(ids.size,168);
writeFileSync('docs/evidence-v3.9.0/Ability_Inventory_168.csv',output.join('\n')+'\n');
console.log('PASS',ids.size,'distinct effects, IDs and matching test outcomes');

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SIGNATURE_CLASSES,SIGNATURE_ARCHIVE,signatureName,signaturePick} from '../packages/content/signature-v3.js';
import {signatureReady,signaturePreset,signatureCombatFields,signatureRef,signatureAction,
  migrateRetiredBomb,signatureCandidates} from '../packages/content/signature-build.js';
import {createArena} from '../packages/sim/arena.js';

test('45 active jobs and 69 distinct contracts match the source table',()=>{
  assert.deepEqual(signatureCandidates({pendingChoice:'class'}).classes,[]);
  const normal=Object.keys(SIGNATURE_CLASSES).filter(id=>!SIGNATURE_CLASSES[id].hidden);
  assert.equal(normal.length,35);
  assert.ok(normal.includes('sig_pure_basic'));
  assert.equal(Object.keys(SIGNATURE_CLASSES).length,45);
  for(const id of ['sig_bomb','vampire','basic','fuse_bomber'])assert.ok(!SIGNATURE_CLASSES[id]);
  assert.ok(SIGNATURE_ARCHIVE.sig_bomb&&signatureName('sig_bomb',1).includes('폭탄'));
  const csv=readFileSync(new URL('../spec/data/abilities-v392.csv',import.meta.url),'utf8');
  const ids=new Set();
  for(const line of csv.trim().split(/\r?\n/).slice(1)){
    const [id,,rarity,level,type,direction,name,...fields]=line.split(',');
    const p=signaturePick(id,type==='awakening'?'domain':level,direction);
    assert.equal(SIGNATURE_CLASSES[id].hidden,rarity==='hidden'&&id!=='sig_vampire');
    assert.equal(p.name,name);
    assert.equal(p.summary,fields.slice(0,-1).join(',').replace(/^"|"$/g,'').replaceAll('""','"'));
    ids.add(p.id);
  }
  assert.equal(ids.size,69);
});

const retired=()=>({...signaturePreset('sig_pure_basic',19,'cab','b',2),classId:'sig_bomb',profileId:'sig_bomb',
  slotId:1,instanceId:'private',revision:9,changePasses:1,safeguardUsed:true,tickets:13,investedTickets:42,
  abilityRevision:10,contentVersion:'3.9.1',lastForge:{resultId:'receipt',acknowledged:true}});
test('archive cannot enter combat, legacy pass cannot buy any job',()=>{
  const b=retired();
  assert.throws(()=>signaturePreset('sig_bomb',1));
  assert.throws(()=>signatureCombatFields(b));
  assert.ok(!signatureReady(b));
  const other=signaturePreset('crimson',19);
  assert.throws(()=>createArena([{...other,id:'x',classId:'sig_bomb'},{...other,id:'y'}],{seed:333}));
  other.changePasses=1;
  const change=classId=>signatureAction(other,{...signatureRef(other),type:'changeClass',classId,confirm:true},1);
  for(const id of ['sig_bomb','sig_golden_spin','sig_vampire','vampire'])assert.throws(()=>change(id));
  assert.equal(other.changePasses,1);
  assert.throws(()=>change('sig_pure_basic'));
  assert.equal(other.classId,'crimson');
});
test('local retirement is explicit, idempotent and preserves historical choices, wallet and receipt',()=>{
  const b=retired(),old=structuredClone(b);
  assert.ok(migrateRetiredBomb(b,5));
  assert.ok(signatureReady(b));
  assert.equal(b.classId,'sig_pure_basic');
  assert.equal(migrateRetiredBomb(b,6),'');
  assert.deepEqual(b.retiredClass,{id:'sig_bomb',from:'3.9.1',at:5});
  for(const key of ['level','prestige','augmentPicks','awakeningPick','tickets','investedTickets',
    'lastForge','best','slotId','safeguardUsed','instanceId','revision','changePasses'])assert.deepEqual(b[key],old[key]);
});
test('outstanding receipt and live offer block migration until acknowledgement and expiry',()=>{
  const b=retired();
  b.lastForge.acknowledged=false;
  b.hiddenOffer={offerId:'pending',classId:'prism',expiresAt:30};
  assert.equal(migrateRetiredBomb(b,31),'');
  b.lastForge.acknowledged=true;
  assert.equal(migrateRetiredBomb(b,29),'');
  assert.equal(b.classId,'sig_bomb');
  assert.ok(migrateRetiredBomb(b,30));
  assert.equal(b.lastForge.resolvedOffer.decision,'expired');
  assert.equal(b.hiddenOffer,null);
});

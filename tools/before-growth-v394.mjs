// Run at S0 (or v3.9.3 main) to reproduce the former policy.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {signaturePreset,signatureAction,signatureRef,resetSignature} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';
const b={...signaturePreset('crimson',17,'bac','b'),slotId:0,generation:0,instanceId:'s0',
  investedTickets:40,tickets:10,safeguardUsed:true,changePasses:1};
const q=signatureQuote(b);
assert.equal(q.failureDisplayLevel,2);
signatureAction(b,{...signatureRef(b),type:'changeClass',classId:'mace',confirm:true},0);
assert.equal(b.level,17);
const changed={lv:b.level+1,classId:b.classId,wallet:b.tickets,picks:b.augmentPicks};
resetSignature(b);
assert.equal(b.tickets,30);
writeFileSync('docs/evidence-v3.9.4/before-growth.json',JSON.stringify({
  version:q.version,changed,failed:q.failureDisplayLevel,autoRefund:q.failureRefundTickets,
  reset:{lv:b.level+1,manualRefund:b.tickets-10}
},null,2)+'\n');

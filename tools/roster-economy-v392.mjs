import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as live from '../packages/content/signature-economy.js';
const old=await import(pathToFileURL(resolve(process.argv[2],'packages/content/signature-economy.js')));
assert.deepEqual(live.SIGNATURE_LEVELS,old.SIGNATURE_LEVELS);
const strip=({version,economyVersion,...rest})=>rest;
assert.deepEqual(strip(live.SIGNATURE_ECONOMY),strip(old.SIGNATURE_ECONOMY));
let checked=0;
for(let i=0;i<22;i++)for(const safeguardUsed of [false,true])for(const protect of [false,true]){
  const build={level:Math.min(19,i),prestige:Math.max(0,i-19),investedTickets:47,safeguardUsed};
  assert.deepEqual(strip(live.signatureQuote(build,protect)),strip(old.signatureQuote(build,protect)));
  checked++;
}
console.log('Economy parity',old.SIGNATURE_ECONOMY.version,live.SIGNATURE_ECONOMY.version,checked,'quotes PASS');

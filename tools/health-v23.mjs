import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {once} from 'node:events';
import {createGameServer} from '../apps/server/index.js';
import {sourceFingerprint} from './source-fingerprint.mjs';
const source=await sourceFingerprint('.',{includePublic:false});
const app=createGameServer({password:'local-health-fixture',production:false,origins:[]});
app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
try {
  const base='http://127.0.0.1:'+app.server.address().port;
  const response=await fetch(base+'/health'),health=await response.json();
  assert.equal(response.status,200);assert.deepEqual(health,{ok:true,protocol:4});
  const qr=await fetch(base+'/api/qr?url='+encodeURIComponent('https://yeomt.github.io/YeomBallForge/'));
  const bytes=Buffer.from(await qr.arrayBuffer());assert.equal(qr.status,200);assert.equal(qr.headers.get('content-type'),'image/png');
  assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);
  const sourceAfter=await sourceFingerprint('.',{includePublic:false});assert.equal(source.sha256,sourceAfter.sha256);
  const report={status:'PASS',scope:'Local server HTTP health and PNG QR, no deployment',source,sourceAfter,sourceStable:true,health,qrStatus:qr.status,qrBytes:bytes.length};
  await fs.mkdir('artifacts',{recursive:true});await fs.writeFile('artifacts/v23-health.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
} finally {await app.close();}

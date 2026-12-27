// Pass a local checkout of v3.23.0 with its dependencies. Neither server
// binds to the LAN. No valid teacher credentials are needed for this test.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {TestPeer} from './ws-client.js';
import {SIGNATURE_HANDSHAKE as latest} from '../packages/protocol/index.js';
import {createGameServer} from '../apps/server/index.js';

const baseline=process.argv[2];
assert.ok(baseline,'node tools/versions324.mjs <local-v3.23.0-checkout>');
const load=file=>import(pathToFileURL(resolve(baseline,file)).href);
const {SIGNATURE_HANDSHAKE:prior}=await load('packages/protocol/index.js');
const {createGameServer:previous}=await load('apps/server/index.js');
assert.equal(prior.buildVersion,'3.23.0');
assert.equal(latest.buildVersion,'3.24.0');
for(const [make,local,remote] of [[previous,prior,latest],[createGameServer,latest,prior]]){
  const game=make({production:false,origins:[]});
  try{
    game.server.listen(0,'127.0.0.1');await once(game.server,'listening');
    const peer=await TestPeer.connect('ws://127.0.0.1:'+game.server.address().port+'/ws');
    const release=await peer.send('probe',local);
    assert.equal(release.buildVersion,local.buildVersion);
    const codes=[];
    peer.ws.on('message',raw=>{
      const packet=JSON.parse(raw);
      if(packet.type==='ack')codes.push([packet.code,packet.recovery]);
    });
    for(const type of ['probe','create','join','resume']){
      await assert.rejects(peer.send(type,remote),/새로고침/);
    }
    assert.deepEqual(codes,Array.from({length:4},()=>['VERSION_MISMATCH','refresh']));
    assert.equal(game.rooms.size,0);
    console.log('PUB07',remote.buildVersion,'to',local.buildVersion,'4/4 VERSION_MISMATCH, no rooms');
  }finally{await game.close();}
}

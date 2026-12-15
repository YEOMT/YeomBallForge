import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createGameServer} from '../apps/server/index.js';

test('S5 · local server serves the classroom and arena module graphs, without exposing server files',async t=>{
  const app=createGameServer({production:false,origins:[]});
  t.after(()=>app.close());
  app.server.listen(0,'127.0.0.1');
  await once(app.server,'listening');
  const url='http://127.0.0.1:'+app.server.address().port;
  const queue=new Set(['/home.js','/arena.js','/packages/sim/arena.js']);
  const missing=[];
  for(const path of queue){
    const response=await fetch(url+path);
    const source=await response.text();
    if(!response.ok){missing.push(path);continue;}
    assert.match(response.headers.get('Content-Type'),/^text\/javascript/,path);
    for(const [,spec] of source.matchAll(/\b(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"\n]+\.m?js)['"]/g))
      queue.add(new URL(spec,url+path).pathname);
  }
  assert.deepEqual(missing,[]);
  for(const path of ['/super-armor.js','/packages/sim/unstoppable-v393.js',
    '/packages/sim/contact-budget393.js','/packages/sim/tuning-v393.js','/packages/sim/middle-rewards394.js','/packages/content/signature-roster392.js'])
    assert.ok(queue.has(path),path);
  for(const path of ['/apps/server/index.js','/packages/sim/package.json','/.env','/spec/rules.json'])
    assert.equal((await fetch(url+path)).status,404,path);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,copyFile,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';

test('Pages cannot publish an absent or unsafe backend. Local practice and the source config stay independent',async t=>{
  // Isolate the build script so a running test cannot replace the user's dist.
  const dir=await mkdtemp(join(tmpdir(),'ballforge-pages-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  for(const path of ['tools','public','packages/content','packages/protocol','packages/sim','packages/replay'])
    await mkdir(join(dir,path),{recursive:true});
  for(const file of ['package.json','tools/build-client.js','public/config.js','public/session-network.js'])
    await copyFile(file,join(dir,file));
  const workflow=await readFile('.github/workflows/pages.yml','utf8');
  assert.match(workflow,/BALLFORGE_PAGES_BUILD: '1'/);
  const sha='f'.repeat(40);
  function build(ws,pages=true){
    const env={...process.env,BALLFORGE_PAGES_BUILD:pages?'1':'',BALLFORGE_BUILD_SHA:'',GITHUB_SHA:sha};
    if(ws===undefined)delete env.BALLFORGE_WS_URL;
    else env.BALLFORGE_WS_URL=ws;
    return spawnSync(process.execPath,['tools/build-client.js'],{cwd:dir,env,encoding:'utf8'});
  }
  const config=async()=>JSON.parse((await readFile(join(dir,'dist/config.js'),'utf8')).split(' = ')[1].split(';')[0]);
  assert.equal(build(undefined,false).status,0);
  assert.deepEqual(await config(),{version:meta.buildVersion,requiresBackend:true,wsUrl:'',buildSha:sha});
  await writeFile(join(dir,'dist/keep'),'before invalid builds');
  for(const invalid of [undefined,'','  ','ws://host/ws','https://host/ws','wss://host',
    'wss://host/ws/','wss://user@host/ws','wss://host/ws?','wss://host/ws#fragment','wss://host/a/../ws']){
    assert.notEqual(build(invalid).status,0);
    assert.equal(await readFile(join(dir,'dist/keep'),'utf8'),'before invalid builds');
  }
  const wsUrl='wss://class.invalid/ws';
  assert.equal(build(wsUrl).status,0);
  assert.deepEqual(await config(),{version:meta.buildVersion,requiresBackend:true,wsUrl,buildSha:sha});
  assert.match(await readFile(join(dir,'public/config.js'),'utf8'),/BALLFORGE_CONFIG = \{\}/);
  assert.equal(await readFile(join(dir,'dist/session-network.js'),'utf8'),await readFile('public/session-network.js','utf8'));
});

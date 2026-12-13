// Negative browser checks. Two loopback rooms, temporary credentials, no
// deployment config or output files. --legacy also runs the archived v3.4.1 server.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {createGameServer} from '../apps/server/index.js';
import {SIGNATURE_HANDSHAKE} from '../packages/protocol/index.js';
import {TestPeer} from './ws-client.js';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const browser=await chromium.launch({headless:true});
const password=randomUUID();
const app=createGameServer({password,production:false,origins:[]});
async function listen(game){
  game.server.listen(0,'127.0.0.1');
  await once(game.server,'listening');
  return 'http://127.0.0.1:'+game.server.address().port;
}
const origin=await listen(app);
const service=origin.replace('http:','ws:')+'/ws';
const errors=[];
let teacher,legacy;

// The real socket sends its normal approval. Hold only the following state,
// including repeated lobby broadcasts, until the test releases or drops it.
const faults=[];
function withhold(mode,drop=false){
  const gate={mode,drop};
  gate.wait=new Promise(resolve=>{gate.arrived=resolve;});
  faults.push(gate);
  return gate;
}
app.wss.on('connection',socket=>{
  const send=socket.send.bind(socket);
  let gate;
  socket.prependListener('message',raw=>{
    if(!gate&&faults.length&&JSON.parse(raw).type===faults[0].mode)gate=faults.shift();
  });
  socket.send=(text,callback)=>{
    if(!gate||JSON.parse(text).type!=='state')return send(text,callback);
    callback?.();
    if(gate.release)return;
    gate.release=()=>{gate=null;send(text);};
    gate.cut=()=>socket.close(1013,'fixture disconnect');
    gate.arrived();
    if(gate.drop)gate.cut();
  };
});
async function page(){
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  p.setDefaultTimeout(10000);
  p.on('pageerror',e=>errors.push(e.name));
  p.sent=[];
  p.on('websocket',socket=>socket.on('framesent',({payload})=>{
    if(typeof payload==='string')p.sent.push(JSON.parse(payload).type);
  }));
  p.count=type=>p.sent.filter(t=>t===type).length;
  await p.route('**/config.js',r=>r.fulfill({
    contentType:'application/javascript',body:'window.BALLFORGE_CONFIG='+JSON.stringify(p.config||{})+';'
  }));
  return p;
}
const submit=p=>p.locator('.entry-form [type=submit]').click();
async function create(p){
  await p.locator('.hero-create').click();
  await p.locator('[data-server-status]').filter({hasText:'수업 서버 연결됨'}).waitFor();
  await p.locator('[name=password]').fill(password);
  await submit(p);
}
async function join(p,code){
  await p.locator('.hero-play').click();
  await p.locator('[name=name]').fill('fixture');
  if(await p.locator('[data-other-room]').isVisible())await p.locator('[data-other-room]').click();
  await p.locator('[name=code]').fill(code);
  await submit(p);
}
async function fingerprint(p){
  // Token and player ID never leave the page.
  return p.evaluate(async()=>{
    const {getSavedSession}=await import('./session-network.js');
    const s=getSavedSession();
    if(!s)return null;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode([s.code,s.role,s.playerId,s.token].join('|')));
    return Array.from(new Uint8Array(hash)).join('.');
  });
}
async function waitForGate(gate){
  let timer;
  try{await Promise.race([gate.wait,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No post-approval state')),8000);})]);}
  finally{clearTimeout(timer);}
}
const admitted=p=>p.locator('.sf-lobby-name').waitFor();
const blocked=p=>p.locator('.entry-form .error:not(:empty)').waitFor();

try{
  teacher=await TestPeer.connect(service);
  const {code:a}=await teacher.send('create',{...SIGNATURE_HANDSHAKE,password});
  const host=await page();
  await host.goto(origin+'/?code='+a);
  await host.locator('#dismiss').click();
  const createGate=withhold('create');
  await create(host);await waitForGate(createGate);
  await host.waitForFunction(()=>!location.search);
  assert.equal(await host.locator('#session').isVisible(),false);
  await host.locator('#dismiss').click();
  await create(host);await blocked(host);
  assert.equal(host.count('create'),1);
  assert.equal(app.rooms.size,2);
  createGate.release();
  await host.locator('.sf-code').waitFor();
  const b=await host.locator('.sf-code').textContent();
  assert.ok(a!==b&&app.rooms.has(b));
  await host.reload();
  await host.locator('.sf-code').waitFor();
  assert.equal(host.count('create'),1);
  assert.equal(host.count('resume'),1);
  console.log('PASS pending create guard, teacher admitted from QR, same-room reload');

  const student=await page();
  await student.goto(origin+'/?code='+a);
  await student.locator('[data-other-room]').waitFor();
  assert.equal(await student.locator('[name=code]').isVisible(),false);
  await student.locator('[data-other-room]').click();
  await student.locator('[name=code]').fill(b);
  await student.locator('[name=name]').fill('fixture');
  const joinGate=withhold('join');
  await submit(student);await waitForGate(joinGate);
  await student.waitForFunction(code=>location.search==='?code='+code,b);
  const identity=await fingerprint(student);
  assert.ok(identity);
  assert.equal(await student.locator('#session').isVisible(),false);
  await student.locator('#dismiss').click();
  await join(student,b);await blocked(student);
  assert.equal(student.count('join'),1);
  joinGate.cut();
  await admitted(student);
  assert.equal(student.count('resume'),1);
  await student.reload();await admitted(student);
  assert.equal(student.count('resume'),2);
  assert.equal(student.count('join'),1);
  assert.ok(await fingerprint(student)===identity);
  assert.equal(app.rooms.get(a).students.size,0);
  assert.equal(app.rooms.get(b).students.size,1);
  console.log('PASS QR A to B, pending join guard, cut after ACK before state, reload same seat');

  // Force an HTTP upgrade refusal at a non-WebSocket path. No production URL.
  student.config={requiresBackend:true,wsUrl:service+'-offline'};
  await student.reload();
  await student.locator('#restore-msg:not(:empty)').waitFor();
  assert.ok(await fingerprint(student)===identity);
  assert.equal(student.count('join'),1);
  assert.equal(await student.locator('.entry-form').count(),0);
  student.config={};
  await student.goto(origin+'/?code=invalid');
  await admitted(student);
  assert.ok(await fingerprint(student)===identity);
  assert.equal(student.count('join'),1);
  assert.equal(app.rooms.get(b).students.size,1);
  console.log('PASS failed restore preserves tab, malformed QR ignored, no automatic join');

  const unavailable=await page();
  const unknown=['000000','000001','000002'].find(code=>!app.rooms.has(code));
  await unavailable.goto(origin+'/');
  await join(unavailable,unknown);await blocked(unavailable);
  assert.match(await unavailable.locator('.entry-form .error').innerText(),/방을 찾을 수 없|만료/);
  assert.ok(await unavailable.locator('[name=code]').inputValue()===unknown);
  assert.equal(await unavailable.locator('[name=name]').inputValue(),'fixture');
  assert.equal(await fingerprint(unavailable),null);
  await unavailable.locator('#dismiss').click();
  await unavailable.locator('.hero-create').click();
  await unavailable.locator('[data-server-status]').filter({hasText:'수업 서버 연결됨'}).waitFor();
  await unavailable.locator('[name=password]').fill(randomUUID());
  await submit(unavailable);await blocked(unavailable);
  assert.match(await unavailable.locator('.entry-form .error').innerText(),/비밀번호/);
  assert.equal(await fingerprint(unavailable),null);
  assert.equal(app.rooms.size,2);
  await unavailable.close();
  console.log('PASS nonexistent room and incorrect password are distinct, no extra seats');

  const interrupted=await page();
  await interrupted.goto(origin+'/');
  withhold('join',true);withhold('resume',true);withhold('resume',true);
  await join(interrupted,a);
  await interrupted.locator('#restore-msg:not(:empty)').waitFor();
  const interruptedIdentity=await fingerprint(interrupted);
  assert.ok(interruptedIdentity);
  assert.equal(interrupted.count('join'),1);
  assert.equal(interrupted.count('resume'),2);
  await interrupted.locator('#resume').click();await admitted(interrupted);
  assert.ok(await fingerprint(interrupted)===interruptedIdentity);
  assert.equal(interrupted.count('resume'),3);
  assert.equal(interrupted.count('join'),1);
  assert.equal(app.rooms.get(a).students.size,1);
  console.log('PASS three post-approval cuts lead to manual restore, no duplicate join');

  for(const missing of [true,false]){
    const p=await page();
    p.config={requiresBackend:true,wsUrl:missing?'':'ws://[invalid'};
    await p.goto(origin+'/');
    await p.locator('.hero-create').click();
    if(missing){
      assert.match(await p.locator('#dialog-title').innerText(),/서버 설정 필요/);
      await p.locator('#try-practice').click();
    }else{
      await p.locator('[data-recheck]').waitFor();
      assert.match(await p.locator('[data-server-status]').innerText(),/연결 지연/);
      assert.equal(await p.locator('.entry-form [type=submit]').isDisabled(),true);
      await p.locator('#dismiss').click();await p.locator('.hero-practice-note').click();
    }
    await p.locator('[data-action=beginGrowth]').click();
    await p.locator('.practice-mount .sf-quiz').waitFor();
    assert.equal(await fingerprint(p),null);
    assert.equal(p.sent.length,0);
    await p.close();
  }
  console.log('PASS missing and invalid URL diagnostics, local practice quiz without sockets or seats');

  const stale=await page();
  if(process.argv.includes('--legacy')){
    const {createGameServer:older}=await import('../artifacts/v350/base/apps/server/index.js');
    legacy=older({password,production:false,origins:[origin]});
    stale.config={wsUrl:(await listen(legacy)).replace('http:','ws:')+'/ws'};
  }else{
    // Default requires only this checkout. Simulate a cached old client module.
    await stale.route('**/packages/content/signature-v3.js',async r=>{
      const response=await r.fetch();
      const body=(await response.text()).replace("SIGNATURE_VERSION='3.5.0'","SIGNATURE_VERSION='3.4.1'");
      await r.fulfill({response,body});
    });
  }
  await stale.goto(origin+'/');await stale.locator('.hero-create').click();
  await stale.locator('[data-recheck]').waitFor();
  assert.match(await stale.locator('[data-server-status]').innerText(),/버전이 달라요/);
  assert.equal(stale.count('create'),0);
  await stale.locator('#dismiss').click();await join(stale,b);
  await stale.locator('.entry-form .error button').waitFor();
  assert.match(await stale.locator('.entry-form .error').innerText(),/새로고침/);
  assert.ok(await stale.locator('[name=code]').inputValue()===b);
  assert.equal(await stale.locator('[name=name]').inputValue(),'fixture');
  assert.equal(await fingerprint(stale),null);
  if(legacy)assert.equal(legacy.rooms.size,0);
  assert.equal(app.rooms.get(b).students.size,1);
  assert.equal(app.rooms.size,2);
  assert.equal(faults.length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS stale '+(legacy?'server':'client')+' teacher probe and join rejection, form retained');
  console.log('PASS Chromium '+browser.version()+', 390x844, zero page errors');
}finally{
  await browser.close();
  teacher?.disconnect();
  await legacy?.close();
  await app.close();
}

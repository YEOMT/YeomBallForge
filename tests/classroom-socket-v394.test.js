import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createGameServer} from '../apps/server/index.js';
import {TestPeer} from '../tools/ws-client.js';
import {SIGNATURE_HANDSHAKE as meta} from '../packages/protocol/index.js';
import {signaturePreset,signatureRef} from '../packages/content/signature-build.js';
import {signatureResetQuote} from '../packages/content/signature-economy.js';

test('a private wallet, streak and reset choice survive actual socket replacement without double-credit',async t=>{
  const password='local-test-only';
  const app=createGameServer({production:false,password,origins:[]});
  app.server.listen(0,'127.0.0.1');await once(app.server,'listening');
  const peers=[];
  t.after(async()=>{for(const p of peers)p.disconnect();await app.close();});
  const open=async()=>{
    const peer=await TestPeer.connect('ws://127.0.0.1:'+app.server.address().port+'/ws');
    peers.push(peer);return peer;
  };
  const host=await open(),peer=await open();
  const {code}=await host.send('create',{...meta,password});
  await host.until(p=>p.state?.room);
  const {token}=await peer.send('join',{...meta,code,name:'도전'});
  await host.send('start');
  await peer.until(p=>p.state?.room.phase==='QUIZ');
  const room=app.rooms.get(code),student=[...room.students.values()][0];
  let current=peer;
  async function reconnect(){
    current.disconnect();
    current=await open();
    await current.send('resume',{...meta,code,token});
    await current.until(p=>p.state?.me.inventory);
  }
  for(let i=1;i<=10;i++){
    const q=student.rankingQuestion;
    const msg={questionId:q.id,attemptId:q.attemptId,answerId:q.correctAnswer.id};
    const receipt=await current.send('answer',msg,'q'+i);
    if(i===5)await reconnect();
    assert.equal(receipt.streak,i);
    assert.deepEqual(await current.send('answer',msg,'q'+i),receipt);
  }
  assert.equal(student.inventory.tickets,49);
  await host.send('advance',{confirm:true});
  await current.until(p=>p.state.room.phase==='FORGE');
  // Inject a paid loadout on the test server only. The resumed browser
  // must receive enough owner fields to construct the identical quote.
  Object.assign(student.inventory.slots[0],signaturePreset('sig_vampire',17),{investedTickets:40});
  await reconnect();
  const ball=current.state.me.inventory.slots[0];
  const req={...signatureRef(ball),confirm:true,quote:signatureResetQuote(ball)};
  const result=await current.send('resetBall',req,'reset-1');
  assert.equal(result.refundedTickets,24);
  await reconnect();
  assert.deepEqual(await current.send('resetBall',req,'reset-1'),result);
  const after=current.state.me.inventory.slots[0];
  assert.equal(after.lastResetRefund.resultId,result.resultId);
  assert.equal(current.state.me.inventory.tickets,73);
  assert.ok(!JSON.stringify(room.state(room.teacher,room.lastTickAt)).includes(result.resultId));
  await assert.rejects(current.send('changeClass',{...signatureRef(after),classId:'mace',confirm:true}));
  assert.equal(after.level,0);assert.equal(after.pendingChoice,null);
  await assert.rejects(current.send('chooseClass',{...signatureRef(after),classId:'mace',resultId:result.resultId}));
  assert.equal(student.inventory.tickets,73);
});

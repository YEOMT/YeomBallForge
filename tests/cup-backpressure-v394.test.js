import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sendCupSnapshot,output} from '../apps/server/index.js';

test('shared film suppresses redundant countdown, tick and KO only on the same connection',()=>{
  const socket=()=>({readyState:1,bufferedAmount:0,once(){},sent:[],send(data,cb){this.sent.push(JSON.parse(data));cb();}});
  const ws=socket(),cp={playbackId:'host:3',stageId:2,bracketRevision:4};
  const film={id:'duel',tick:0,done:false};
  const b={battleId:'cup',round:1,countdownRemainingMs:3000,arenas:[film],cupPresentation:cp};
  const push=(peer=ws)=>sendCupSnapshot(peer,{type:'battle',runId:'r',battle:b});
  assert.ok(push());
  b.countdownRemainingMs=2100;assert.ok(!push());
  assert.ok(push(socket()));
  b.countdownRemainingMs=2000;assert.ok(push());
  b.countdownRemainingMs=0;assert.ok(push());
  film.tick=6;ws.bufferedAmount=300*1024;assert.ok(!push());
  ws.bufferedAmount=0;assert.ok(push());assert.ok(!push());
  film.done=true;assert.ok(push());assert.ok(!push());
  cp.canAdvance=true;assert.ok(push());
  assert.ok(output(ws,{type:'ack',commandId:'watch',ok:true}));
  cp.playbackId='host:4';assert.ok(push());
  assert.equal(ws.sent.length,8);
});

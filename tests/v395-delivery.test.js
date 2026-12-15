import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sendCupSnapshot,output} from '../apps/server/index.js';

test('backlogged cup suppresses replaceable samples but preserves controls, restart and KO in order',()=>{
  const queue=[],ws={readyState:1,bufferedAmount:3000,once(){},
    send(data,cb){queue.push([JSON.parse(data),cb]);}};
  const sample=(tick,done=false,playbackId='a')=>sendCupSnapshot(ws,{runId:'r',type:'battle',
    battle:{cupPresentation:{playbackId},arenas:[{id:'d',tick,done}]}});
  assert.ok(sample(0));
  assert.ok(!sample(5));
  assert.ok(output(ws,{type:'ack',commandId:'watch',ok:true}));
  assert.ok(output(ws,{type:'state',ackCommandId:'watch'}));
  assert.ok(sample(10,true));assert.ok(sample(0,false,'b'));
  assert.deepEqual(queue.map(([p])=>p.battle?.arenas[0].tick??p.type),[0,'ack','state',10,0]);
  queue.forEach(([,done])=>done());
  assert.ok(sample(5,false,'b'));
});

test('shared public frame does not share contact history across students',()=>{
  const socket=()=>({readyState:1,bufferedAmount:0,once(){},send(data,cb){this.packet=JSON.parse(data);cb();}});
  const a=socket(),b=socket(),cache=new Map();
  const frame=tick=>({runId:'r',type:'battle',battle:{cupPresentation:{playbackId:'join'},
    arenas:[{id:'battle',tick,contacts:tick===1?[{tick:1}]:[{tick:1},{tick:2}]}]}});
  assert.ok(sendCupSnapshot(a,frame(1)));
  const next=frame(2);
  for(const peer of [a,b])assert.ok(sendCupSnapshot(peer,next,cache));
  assert.equal(a.packet.battle.arenas[0].contacts.length,1);
  assert.equal(b.packet.battle.arenas[0].contacts.length,2);
});

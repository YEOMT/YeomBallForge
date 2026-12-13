import test from 'node:test';
import assert from 'node:assert/strict';
import {output,sendCupSnapshot} from '../apps/server/index.js';

function socket() {
  return {
    readyState:1,bufferedAmount:0,messages:[],once(){},
    send(text,accepted){this.messages.push(JSON.parse(text));accepted();}
  };
}
function packet(id,tick,ticks) {
  return {type:'battle',battle:{arenas:[{id,tick,contacts:ticks.map(tick=>({tick}))}]}};
}
test('socket contact windows are independent for two spectators sharing a cup snapshot',()=>{
  const a=socket(),b=socket(),first=packet('cup',6,[4]);
  assert.ok(output(a,first,true));
  assert.ok(output(a,first,true));
  assert.equal(a.messages[1].battle.arenas[0].contacts,undefined);
  const second=packet('cup',12,[4,11]);
  assert.ok(output(a,second,true));assert.ok(output(b,second,true));
  assert.deepEqual(a.messages.at(-1).battle.arenas[0].contacts,[{tick:11}]);
  assert.deepEqual(b.messages.at(-1),second);
  assert.deepEqual(second.battle.arenas[0].contacts,[{tick:4},{tick:11}]);
  const next=packet('next',6,[4]);
  assert.ok(output(a,next,true));assert.deepEqual(a.messages.at(-1),next);
});

test('backpressure does not advance cursor and terminal arena never consumes live deltas',()=>{
  const ws=socket(),first=packet('duel',6,[6]);
  ws.bufferedAmount=300*1024;assert.equal(output(ws,first,true),false);
  ws.bufferedAmount=0;
  const state={type:'state',room:{battle:first.battle}};
  assert.ok(output(ws,state));assert.deepEqual(ws.messages[0],state);
  assert.ok(output(ws,first,true));assert.equal(ws.messages.at(-1).battle.arenas[0].contacts,undefined);
  const end={type:'state',room:{battle:{arenas:[],finalArena:{...first.battle.arenas[0],done:true}}}};
  assert.ok(output(ws,end));assert.deepEqual(ws.messages.at(-1),end);
});

test('idle brackets skip only identical spectator updates and never delay the next arena',()=>{
  const a=socket(),b=socket();
  const state={runId:'r',type:'battle',battle:{round:1,arenas:[],matches:[],broadcast:{id:'selected',players:[{hp:20}]},waitTicks:60}};
  assert.ok(sendCupSnapshot(a,state));
  state.battle.waitTicks=55;
  assert.equal(sendCupSnapshot(a,state),false);
  assert.ok(sendCupSnapshot(b,state));
  state.battle.broadcast.players[0].hp=12;
  assert.ok(sendCupSnapshot(a,state));
  state.battle.matches=[{id:'next',done:false}];
  assert.ok(sendCupSnapshot(a,state));
  state.battle.waitTicks=0;
  assert.ok(sendCupSnapshot(a,state));
  const active=packet('next',1,[1]);
  assert.ok(sendCupSnapshot(a,active));
  assert.ok(sendCupSnapshot(a,packet('next',2,[])));
  assert.ok(sendCupSnapshot(a,state));
  assert.equal(a.messages.length,7);
});

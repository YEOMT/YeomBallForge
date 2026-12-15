import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {signatureRef} from '../packages/content/signature-build.js';
import {createBall} from '../packages/content/inventory.js';
function scenario(){
  const room=new Room('395210',0,'signature-v3'),me=room.add('철수');
  let serial=0;
  const cmd=(type,fields,id='req'+(++serial))=>room.dispatch(type==='start'?room.teacher:me,
    {runId:room.runId,phaseRevision:room.phaseRevision,commandId:id,type,...fields},0);
  cmd('start');room.advance(0);room.advance(0);
  const inv=me.inventory;inv.battleSlotId=null;
  const ball=inv.slots[0],ref=signatureRef(ball);
  const select=()=>cmd('selectBattleSlot',{...ref,soleEntry:true});
  return {cmd,inv,ref,select,me,ball};
}
test('one-tap selection never guesses between balls or overrides a prior choice',()=>{
  for(const scenarioName of ['two','locked','stored','explicit','pending','replaced']){
    const {inv,select,me,ball}=scenario();
    if(scenarioName==='two')createBall(inv,1);
    if(scenarioName==='locked')ball.locked=true;
    if(scenarioName==='stored')ball.storageLocked=true;
    if(scenarioName==='explicit')me.battleSelectionMade=true;
    if(scenarioName==='pending')ball.lastForge={acknowledged:false};
    if(scenarioName==='replaced')ball.generation++;
    assert.throws(select,undefined,scenarioName);
    assert.equal(inv.battleSlotId,null);assert.ok(!me.queue);
  }
});
test('two independent references, queue ACK and retransmission are idempotent',()=>{
  const {select,me,ball,cmd,ref}=scenario();
  select();assert.ok(!me.queue);ball.revision++;
  assert.throws(()=>cmd('queue',ref));assert.ok(!me.queue);
  const current=signatureRef(ball);
  cmd('queue',current,'same');const state=me.queue;assert.ok(state);
  cmd('queue',current,'same');assert.equal(me.queue,state);
  cmd('cancelQueue');assert.ok(!me.queue&&!ball.locked);
});

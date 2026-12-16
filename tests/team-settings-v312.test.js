import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../tools/connected-room.js';
import {SIGNATURE_HANDSHAKE as meta,checkCompatibility} from '../packages/protocol/index.js';

test('ranking settings normalize old booleans and team mode gates the sole active slot',()=>{
  const r=new Room('311200',0,'signature-v3'),p=r.add('한별');
  const configure=data=>r.teacherAction({type:'settings',...data},0);
  for(const finalTournament of [true,false]){
    configure({finalTournament});
    assert.equal(r.settings.finalMode,finalTournament?'individual_tournament':'league_only');
  }
  assert.throws(()=>configure({finalMode:'other'}));
  configure({mode:'tournament',finalMode:'black_white'});
  assert.equal(r.settings.finalMode,'league_only');
  configure({mode:'ranking',finalTournament:true,finalMode:'black_white'});
  assert.equal(r.settings.finalTournament,false);
  assert.throws(()=>r.startQuiz(0),/2명/);
  r.add('바다');r.startQuiz(0);
  assert.throws(()=>configure({finalMode:'league_only'}));
  r.tick(60000);
  for(const type of ['selectSlot','selectBattleSlot','enhance','createBall','deleteBall','storageLock','resetBall','queue','challenge']){
    assert.throws(()=>r.ranking.action(p,{type,slotId:1,generation:0},60000),/첫 번째/);
  }
  for(const type of ['deleteBall','storageLock','createBall'])
    assert.throws(()=>r.ranking.action(p,{type,slotId:0},60000),/유일한/);
  assert.equal(p.inventory.slots.length,2);assert.equal(p.inventory.slots[1],null);
  assert.ok(!r.state(p,60000).me.goals.some(g=>g.id==='two-profiles'));
  assert.deepEqual([meta.buildVersion,meta.combatVersion,meta.abilityRevision],['3.13.2','3.13.2',19]);
  assert.throws(()=>checkCompatibility({...meta,buildVersion:'3.11.1',contentVersion:'3.11.1'},{}));
});

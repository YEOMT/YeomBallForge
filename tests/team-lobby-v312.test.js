import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {signaturePreset} from '../packages/content/signature-build.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {lobby}=await import('../public/session-screens.js');
const {teacherControls}=await import('../public/teacher-v331.js');
const {RankingView}=await import('../public/ranking-view.js');
const {signatureForge,resetSummary}=await import('../public/signature-forge.js');
hooks.deregister();

const setup=()=>({
  room:{code:'001122',phase:'LOBBY',settings:{mode:'ranking',sessionMinutes:15,finalMode:'black_white'},
    bank:{count:50},players:[{id:'1',name:'다온',connected:true}]},
  teacher:true,me:{role:'teacher'},connection:{url:new URL('ws://localhost:3100/ws')}
});

test('v3.12 lobby · committed classroom flow, pending choice, old booleans and direct tournament',t=>{
  const s=setup();
  globalThis.location={href:'http://localhost:3100/game/'};
  t.after(()=>{delete globalThis.location;});
  const expected=/흑백 팀 결정전[\s\S]*1개의 볼만 육성/;
  const teacher=lobby(s);
  assert.match(teacher,expected);
  assert.match(teacher,/name="finalMode"/);
  assert.match(teacher,/value="black_white" selected/);
  assert.match(teacher,/data-qr/);
  assert.match(teacher,/학생 2명/);
  const pupil=lobby({...s,teacher:false,me:{id:'1'}});
  assert.match(pupil,expected);
  assert.doesNotMatch(pupil,/name="finalMode"|data-qr/);
  s.room.settings={mode:'ranking',sessionMinutes:15,finalTournament:true};
  assert.match(lobby(s),/value="individual_tournament" selected/);
  s.room.settings.finalTournament=false;
  assert.match(lobby(s),/value="league_only" selected/);
  s.settingsDraft={mode:'ranking',finalMode:'black_white'};
  assert.match(lobby(s),expected);
  assert.doesNotMatch(lobby({...s,teacher:false,me:{id:'1'}}),/흑백 팀 결정전/);
  s.settingsDraft.mode='tournament';
  assert.doesNotMatch(lobby(s),/name="(?:finalMode|sessionMinutes)"|1개의 볼만 육성/);
});

test('v3.12 host · team finals require two entrants, keep classroom controls without a solo cup start',()=>{
  const {room}=setup();
  room.players.push({id:'2',connected:true,waiting:true});
  assert.match(teacherControls(room,false),/data-action="start"[^>]*disabled/);
  room.players[1].waiting=false;
  assert.doesNotMatch(teacherControls(room,false),/data-action="start"[^>]*disabled/);
  room.phase='ACTIVE';
  assert.match(teacherControls(room,false),/리그 마감 · 흑백 팀 결정전/);
  room.phase='LOCKED';
  assert.doesNotMatch(teacherControls(room,false),/data-action="advance"/);
  assert.match(teacherControls(room,false),/data-action="pause"/);
  room.settings.finalMode='individual_tournament';
  assert.match(teacherControls(room,false),/data-action="advance"/);
});

test('v3.12 student · one forge with reset, no second slot or entry picker commands',async()=>{
  const {room}=setup();
  room.phase='ACTIVE';
  const first={...signaturePreset('sig_dice',1),slotId:0,tickets:10};
  const inventory={slots:[first,null],tickets:10,battleSlotId:0};
  const v=Object.create(RankingView.prototype);
  v.s={room,me:{inventory},cmd:()=>assert.fail('unexpected inventory command')};
  v.localSlot=1;
  assert.equal(v.selected().slotId,0);
  assert.equal(v.quickCandidate().slotId,0);
  const forge=signatureForge({room,me:v.selected()});
  assert.match(forge,/내 공/);
  assert.match(forge,/data-action="resetBall"/);
  assert.doesNotMatch(forge,/슬롯|다른 공을 육성/);
  assert.doesNotMatch(resetSummary(first,true).join(' '),/출전 공을 다시 지정/);
  assert.equal(v.battlePickerMarkup(),'');
  assert.doesNotMatch(v.entryMarkup(),/공 바꾸기|출전 공 선택|battlePicker/);
  assert.match(v.entryMarkup(),/data-action="queue"/);
  for(const action of ['battlePicker','createBall','selectSlot','selectBattleSlot','storageLock','deleteBall','resetBall'])
    assert.equal(await v.action(action,'1'),true);
  inventory.battleSlotId=1;
  inventory.slots[1]={...first,slotId:1};
  assert.equal(v.quickCandidate(),null);
  room.settings.finalMode='individual_tournament';
  assert.equal(v.selected().slotId,1);
  assert.match(v.battlePickerMarkup(),/슬롯 2/);
  assert.match(v.entryMarkup(),/공 바꾸기/);
});

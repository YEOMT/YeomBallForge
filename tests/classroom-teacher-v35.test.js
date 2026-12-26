import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {attendance,bankFields,drainingText,samePhase,studentLink,voidText,who} from '../public/classroom-live.js';

// Same /packages mount as the local HTTP server, without a prior Pages build.
const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {teacherControls,teacherPrep}=await import('../public/teacher-v331.js');
const {roster,cheerControls,cheerLabel}=await import('../public/session-screens.js');
const {classResults}=await import('../public/results-v331.js');
const {SessionUI}=await import('../public/session.js');
hooks.deregister();

test('323 · cheers keep wire values but use the same short words on buttons and captions',()=>{
  const options=[...cheerControls(false).matchAll(/data-value="([^"]+)">([^<]+)<\/button>/g)];
  assert.deepEqual(options.map(([,value,label])=>[value,label]),[['🔥','가자'],['👏','박수'],['⚡','힘내'],['💫','최고']]);
  for(const [,value,label] of options)assert.equal(cheerLabel(value),label);
  assert.equal(cheerLabel('unknown'),'응원');
  assert.equal(cheerControls(true).match(/ disabled/g).length,4);
});

const makeRoom=()=>({
  code:'012345',runId:'run',runGeneration:3,phase:'LOBBY',phaseRevision:5,
  settings:{mode:'ranking',questionCount:50},bank:{count:50},
  players:[
    {id:'one',name:'<A>',connected:true,answered:4},
    {id:'two',name:'<A>',connected:false},
    {id:'next',name:'Next',connected:true,waiting:true}
  ]
});

test('student QR preserves pathname and leading zero; no page secrets, fragments or extra fields',()=>{
  assert.equal(studentLink('https://teacher:password@yeomt.github.io/YeomBallForge/?token=x&code=987654#part','012345','http://localhost'),
    'https://yeomt.github.io/YeomBallForge/?code=012345');
  assert.equal(studentLink('http://localhost:3000/game/?x=1','000000','http://192.168.1.20:8080/?extra=1'),
    'http://192.168.1.20:8080/game/?code=000000');
  for(const malformed of ['12345',123456,'1234567','123456&token=secret'])
    assert.throws(()=>studentLink('https://example.org/',malformed),/코드/);
});

test('teacher list separates waiters and sorts reconnecting pupils before connected pupils',()=>{
  const room=makeRoom();
  const html=roster({room,me:{role:'teacher'},teacher:true},true);
  assert.match(html,/등록 2명 · 접속 1명 · 재접속 대기 1명/);
  assert.match(html,/다음 판 대기 1명/);
  assert.ok(html.indexOf('data-value="two"')<html.indexOf('data-value="one"'));
  assert.notEqual(who(room,'one'),who(room,'two'));
  assert.match(html,/aria-label="&lt;A&gt; · 2번 제외"/);
  assert.doesNotMatch(html,/<A>/);
  assert.doesNotMatch(teacherControls(room,false),/data-action="start"[^>]*disabled/);
  room.players[0].connected=false;
  assert.equal(attendance(room).online.length,0);
  assert.match(teacherControls(room,false),/data-action="start"[^>]*disabled/);
  assert.match(roster({room,me:{}},true),/한 명 이상 접속/);
});

test('prep counts separate connection and progress, excluding next-round spectators',()=>{
  const room=makeRoom();
  room.phase='QUIZ';
  const quiz=teacherPrep({room});
  assert.match(quiz,/미응답<\/dt><dd>1명/);
  assert.match(quiz,/재접속 대기<\/dt><dd>1명/);
  assert.match(quiz,/다음 판 대기 · 1명/);
  room.phase='FORGE';
  room.players[0].pendingSlots=2;
  room.players[1].readySlots=1;
  const forge=teacherPrep({room});
  assert.match(forge,/미선택<\/dt><dd>1명/);
  assert.match(forge,/준비 완료<\/dt><dd>1명/);
});

test('confirmation cannot authorize actions across phase, pause, choice-only or run changes',async()=>{
  const room=makeRoom();
  assert.ok(samePhase(room,{...room,players:[]}));
  for(const change of [{phase:'QUIZ'},{phaseRevision:6},{runId:'other'},{runGeneration:4},{paused:true},{choiceOnly:true}]){
    assert.equal(samePhase(room,{...room,...change}),false);
  }
  const ui=Object.create(SessionUI.prototype);
  Object.assign(ui,{room,connection:{ready:false,request:()=>assert.fail('locked command executed')}});
  await ui.cmd('start');
  ui.connection.ready=true;
  ui.networkMessage='내 공과 점수를 확인 중';
  await ui.cmd('start');
  assert.equal(ui.locked,true);
});

test('pre-attach state is retained; stale generations, battle packets and result regressions are ignored',t=>{
  const prior=globalThis.window;
  globalThis.window={};
  t.after(()=>{if(prior===undefined)delete globalThis.window;else globalThis.window=prior;});
  const ui=Object.create(SessionUI.prototype);
  const state={type:'state',room:makeRoom(),me:{role:'teacher',id:'host'}};
  ui.receive(state);
  assert.equal(ui.room,state.room);
  assert.equal(ui.teacher,true);
  ui.receive({...state,room:{...state.room,runGeneration:2,runId:'old'}});
  ui.receive({type:'battle',runId:'old',battle:{tick:45}});
  assert.equal(ui.room,state.room);
  assert.equal(ui.lastFrame,null);
  ui.connection={};
  const result={...state.room,phase:'RESULTS',phaseRevision:9};
  ui.receive({...state,room:result});
  ui.receive({type:'battle',runId:'run',battle:{tick:99}});
  ui.receive({...state,room:{...state.room,phase:'BATTLE',phaseRevision:9}});
  assert.equal(ui.room,result);
  assert.equal(ui.lastFrame,null);
});

test('bank rejects excessive bytes, logical lines, corrupt UTF-8 and JSON expansion before sending',async()=>{
  const file=raw=>new File([raw],'bank.txt');
  const value='가'.repeat(33333)+'b';
  assert.equal((await bankFields(file(value))).text,value);
  await assert.rejects(bankFields(file(value+'b')),/100,000/);
  assert.equal((await bankFields(file('a\r\n'.repeat(1499)))).filename,'bank.txt');
  await assert.rejects(bankFields(file('a\r'.repeat(1500))),/1,500/);
  await assert.rejects(bankFields(file(Uint8Array.from([0xc0]))),/UTF-8/);
  await assert.rejects(bankFields(file('"'.repeat(70000))),/128KiB/);
});

test('ranking drain reports real blockers; a void-only class displays learning and the reason, never a winner',()=>{
  assert.equal(drainingText({activeCount:3,pendingStudents:1}),'3경기 마무리 중 · 선택 마무리 대기 1명');
  assert.equal(drainingText({pendingStudents:1}),'선택 마무리 대기 1명');
  assert.equal(drainingText({activeCount:0,pendingStudents:0}),'최종 결과 확인 중');
  const room={...makeRoom(),phase:'RESULTS',results:{ranking:[]}};
  const match={status:'void',reason:'종료 정리 시간 초과: 무효 경기'};
  assert.equal(voidText(match),'무효 경기 · 종료 정리 시간 초과 · 점수 변동 없음');
  const html=classResults({room,teacher:true,me:{role:'teacher',recentMatches:[match]}});
  assert.match(html,/오늘의 학습 결과/);
  assert.match(html,/종료 정리 시간 초과 · 점수 변동 없음/);
  assert.doesNotMatch(html,/우리 반 우승|최종 TOP 10|원본 재생/);
});

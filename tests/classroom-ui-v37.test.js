import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {BackgroundMusic} from '../public/background-music.js';
import {matchCountdown,countdownMarkup,canAutoQueue} from '../public/classroom-playback.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {RankingView}=await import('../public/ranking-view.js');
const {classResults}=await import('../public/results-v331.js');
const {teacherControls}=await import('../public/teacher-v331.js');
hooks.deregister();

function musicFixture(play){
  let created=0,hidden=false;
  const audio={paused:true,currentTime:47,plays:0,pauses:0,
    play(){this.plays++;if(play)return play(this);this.paused=false;return Promise.resolve();},
    pause(){this.pauses++;this.paused=true;}};
  const player=new BackgroundMusic({createAudio:()=>{created++;return audio;},isHidden:()=>hidden,src:'song.mp3'});
  return {player,audio,get created(){return created;},hide(value){hidden=value;player.sync();}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('v3.7 music starts with a gesture and one looping player survives repeated screen refreshes',async()=>{
  const f=musicFixture();f.player.configure({});assert.equal(f.created,0);
  f.player.unlock();await settle();
  for(let i=0;i<20;i++){f.player.configure({music:true});f.player.unlock();}
  assert.equal(f.created,1);assert.equal(f.audio.plays,1);assert.equal(f.audio.loop,true);
  assert.equal(f.audio.currentTime,47);assert.equal(f.audio.volume,.12);
});
test('v3.7 music respects mute/volume and resumes from its position after a hidden tab',async()=>{
  const f=musicFixture();f.player.configure({music:false});f.player.unlock();assert.equal(f.created,0);
  f.player.configure({music:true,volume:.5,musicVolume:.4});await settle();assert.equal(f.audio.volume,.2);
  f.hide(true);assert.equal(f.audio.paused,true);f.hide(false);await settle();assert.equal(f.audio.paused,false);
  f.player.configure({music:true,volume:0});assert.equal(f.audio.paused,true);
  f.player.configure({music:true,volume:1});await settle();
  f.player.suspend();assert.equal(f.audio.paused,true);f.player.resume();await settle();
  assert.equal(f.audio.currentTime,47);assert.equal(f.created,1);
  f.player.destroy();f.player.unlock();assert.equal(f.audio.paused,true);
});
test('v3.7 blocked autoplay can retry without leaking a second player; mute wins a pending play',async()=>{
  let blocked=true;
  const f=musicFixture(a=>{if(blocked)return Promise.reject(new Error('NotAllowedError'));a.paused=false;return Promise.resolve();});
  f.player.unlock();await settle();assert.equal(f.player.blocked,true);
  blocked=false;f.player.unlock();await settle();assert.equal(f.audio.paused,false);assert.equal(f.created,1);
  let release;
  const pending=musicFixture(a=>new Promise(resolve=>{release=()=>{a.paused=false;resolve();};}));
  pending.player.unlock();pending.player.configure({music:false});release();await settle();
  assert.equal(pending.audio.paused,true);
});
test('v3.7 music retries an interrupted play after a fast hide and return without retrying autoplay denial',async()=>{
  for(const name of ['AbortError','NotAllowedError']){
    let rejectFirst;
    const f=musicFixture(audio=>audio.plays===1?new Promise((_,reject)=>{rejectFirst=reject;}):
      (audio.paused=false,Promise.resolve()));
    f.player.unlock();f.hide(true);f.hide(false);
    rejectFirst(new DOMException('Playback interrupted',name));await settle();await settle();
    assert.equal(f.audio.plays,name==='AbortError'?2:1,name);
    assert.equal(f.audio.paused,name!=='AbortError',name);
    assert.equal(f.created,1);
  }
});
test('v3.7 countdown uses server values and auto queue never interrupts quiz, choice or reconnect',()=>{
  assert.equal(matchCountdown({countdownRemainingMs:2050}),3);
  assert.equal(matchCountdown({countdownRemainingMs:0,waitTicks:180}),0);
  assert.equal(matchCountdown({arenas:[{id:'own'}],matches:[{id:'own',countdownRemainingMs:950}]}),1);
  assert.equal(matchCountdown({waitTicks:180}),3);
  for(const waitTicks of [300,240,120,30])
    assert.equal(countdownMarkup({waitTicks,arenas:[{id:'finished-round',done:true}]}),'','inter-round timer never covers the final impact');
  const eligible={enabled:true,phase:'ACTIVE',paused:false,currentMatch:null,queue:null,ready:true,busy:false,connected:true,visible:true,tab:'live',modal:false};
  assert.equal(canAutoQueue(eligible),true);
  for(const change of [{enabled:false},{phase:'DRAINING'},{paused:true},{currentMatch:'match'},{queue:{}},{ready:false},{busy:true},{connected:false},{visible:false},{tab:'quiz'},{tab:'forge'},{modal:true}])
    assert.equal(canAutoQueue({...eligible,...change}),false,JSON.stringify(change));
});
test('v3.7 full leaderboard retains all 30 rows and challenge controls never trust unavailable opponents',()=>{
  const rows=Array.from({length:30},(_,i)=>({id:'p'+i,name:'P<'+i+'>',rank:i+1,rating:1100-i,
    challengeable:i%2===0,availabilityLabel:i%2===0?'도전 가능':'대결 중',challengeReason:'진행 중'}));
  const view=Object.create(RankingView.prototype);
  const room={phase:'ACTIVE',players:rows};
  view.s={room,busy:false};view.battleSelected=()=>({level:0,classId:'basic',ballId:'neutral-basic',pendingChoice:null});
  const html=view.boardMarkup({standings:rows,top10:rows.slice(0,10)},{id:'p0'});
  assert.equal((html.match(/<li /g)||[]).length,30);
  assert.equal((html.match(/data-action="challenge"/g)||[]).length,29);
  assert.match(html,/P&lt;29&gt;/);assert.doesNotMatch(html,/P<29>/);
  assert.match(html,/data-value="p1" disabled/);
  rows[0].status='finishing';
  const ending=view.boardMarkup({standings:rows},{id:'p0'});
  assert.equal((ending.match(/data-value="p\d+" disabled/g)||[]).length,29);
  assert.match(ending,/경기 결과 연출이 끝나면 도전할 수 있어요/);
});
test('v3.7 league-final awards use frozen tournament champion and retain league seed history',()=>{
  const room={phase:'RESULTS',settings:{mode:'ranking',finalTournament:true},ranking:{finalsStarted:true},
    players:[{id:'a',name:'League first',answered:20,correct:20},{id:'b',name:'Cup winner',answered:19,correct:18}],
    results:{league:[{id:'a',name:'League first',rating:1500,rank:1},{id:'b',name:'Cup winner',rating:1200,rank:2}],
      tournament:[{id:'b',name:'Cup winner',rank:1,wins:1},{id:'a',name:'League first',rank:2,wins:0}]}};
  const html=classResults({room,me:{role:'teacher'},teacher:true});
  assert.match(html,/토너먼트 우승/);assert.match(html,/<h2>Cup winner<\/h2>/);
  assert.match(html,/토너먼트 시드 · 리그 최종 순위/);
  const control=teacherControls({...room,phase:'ACTIVE'},false);
  assert.match(control,/리그 마감 · 토너먼트/);
});

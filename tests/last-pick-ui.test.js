import {registerHooks} from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import {LAST_PICKS} from '../packages/content/last-pick.js';

// Mirror the client build's public/packages path without generating a build.
const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(name,ctx,next){
  if(name.startsWith('./packages/')&&new URL(name,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+name.slice(2),import.meta.url).href,ctx);
  return next(name,ctx);
}});
const {specialSettings,specialNotice,lastPickScreen,perkLabel}=await import('../public/special325.js');
const {quizMarkup}=await import('../public/quiz-v331.js');
const {showFinal}=await import('../public/finals324.js');
const {drawLastPick}=await import("../public/last-pick-hud.js");
hooks.deregister();

test('teacher rules start unchecked and only the final card requires a bracket',()=>{
  const defaults={mode:'ranking',finalMode:'individual_tournament'};
  assert.doesNotMatch(specialSettings(defaults),/checked|disabled/);
  assert.equal(specialNotice(defaults),'');
  const cfg={...defaults,finalMode:'league_only',overdrive:true,lastPick:true};
  assert.match(specialSettings(cfg),/name="overdrive" checked/);
  assert.match(specialSettings(cfg),/name="lastPick" disabled/);
  assert.match(specialNotice(cfg),/시작 50장 · 정답 보상 2배/);
  assert.doesNotMatch(specialNotice(cfg),/최강의 한 수/);
  for(const mode of [{mode:'tournament'},{finalMode:'individual_tournament'},{finalMode:'black_white'}]){
    assert.match(specialSettings({...cfg,...mode}),/name="lastPick" checked>/);
    assert.match(specialNotice({...cfg,...mode}),/최강의 한 수/);
  }
});

test('only the player sees three enabled choices, then a single immutable card',()=>{
  const room={lastPick:{total:20,selected:7}},choices=['survive','glass','accelerate'];
  const me={lastPick:{choices,chosenId:null}};
  const open=lastPickScreen({room,me});
  assert.equal(open.match(/data-action="chooseLastPick"/g).length,3);
  assert.equal(open.match(/<svg/g).length,3);
  assert.doesNotMatch(open,/disabled/);
  for(const id of choices)assert.ok(open.includes('data-value="'+id+'"'));
  for(const state of [{busy:true},{locked:true},{room:{...room,paused:true}}]){
    assert.equal(lastPickScreen({room,me,...state}).match(/disabled/g).length,3);
  }
  const closed=lastPickScreen({room,me:{lastPick:{choices,chosenId:'glass'}}});
  assert.match(closed,/선택 완료/);
  assert.match(closed,/유리 대포/);
  assert.doesNotMatch(closed,/chooseLastPick|생존 본능/);
  for(const view of [{teacher:true,me},{me:{}}]){
    const result=lastPickScreen({room,...view});
    assert.match(result,/progress value="7" max="20"/);
    assert.doesNotMatch(result,/chooseLastPick|유리 대포|생존 본능/);
  }
  for(const {name,id} of LAST_PICKS){
    assert.ok(perkLabel(id).includes(name));
    assert.doesNotMatch(lastPickScreen({room,me:{lastPick:{choices,chosenId:id}}}),/undefined/);
  }
  assert.equal(perkLabel(null),'');
});

test('the final introduction uses revealed cards only on enabled finals',()=>{
  const sides=['one','two'].map(id=>[{id,name:id,ballName:'기본볼',classId:'basic',displayLevel:1}]);
  const run=(lastPickIds)=>{
    const el={dataset:{},style:{setProperty(){}}};
    showFinal(el,sides,'cup',3000,{room:{runId:1,lastPickIds},options:{reduced:true}});
    return el.innerHTML;
  };
  assert.doesNotMatch(run(),/stars-perk/);
  assert.match(run({one:'glass',two:'giant'}),/유리 대포.*거인의 심장/);
});

test('overdrive displays the actual base, bonus, and next sustained reward',()=>{
  const q={text:'문제',answers:[{id:1,text:'답'}],attemptId:'q'};
  const render=(overdrive,streak,streakBonus)=>quizMarkup({q,overdrive,streak,number:1,correct:1,tickets:54,
    feedback:{correct:true,awarded:(overdrive?4:2)+streakBonus,streak,streakBonus}});
  assert.match(render(false,0,0),/정답 \+2장/);
  assert.doesNotMatch(render(false,0,0),/폭주/);
  assert.match(render(true,0,0),/정답 \+4장/);
  assert.match(render(true,3,2),/정답 \+4장 · 연속 정답 3회! 보너스 \+2장/);
  for(const [n,bonus,next,tickets] of [[2,0,3,6],[4,2,5,8],[6,4,7,10],[9,6,10,12]]){
    assert.ok(render(true,n,bonus).includes('다음 '+next+'연속부터 '+tickets+'장'));
  }
  assert.match(render(true,12,8),/매 문제 강화권 12장/);
  assert.match(render(true,12,8),/보너스 \+8장/);
});

test('solo and duo HUD cards use only available space and the recorded ability state',()=>{
  const labels=[];
  const c={fillStyle:'white',measureText:text=>({width:text.length*10}),
    fillText(text,x,y){labels.push([text,this.fillStyle,x,y]);}};
  const ball={alive:true,lastPickId:'accelerate',lastPickActive:true,lastPickStacks:3};
  const paint=(patch={},width=200)=>drawLastPick(c,{...ball,...patch},'학생',40,12,width);
  paint({lastPickId:null});
  paint({alive:false});
  paint({},95);
  assert.deepEqual(labels,[]);
  paint();
  assert.deepEqual(labels[0],['가속 본능 3/8','#ffdc89',69,12]);
  paint({lastPickId:'survive',lastPickActive:false,lastPickUsed:true});
  assert.equal(labels[1][0],'생존 본능 · 사용 완료');
  assert.notEqual(labels[0][1],labels[1][1]);
  paint({lastPickId:'last-stand',lastPickActive:true,lastPickUsed:true});
  assert.equal(labels[2][0],'최후의 저항');
  assert.equal(c.fillStyle,'white');
});

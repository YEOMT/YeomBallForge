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
const {channelCards,cupControls,treeMarkup}=await import('../public/cup-bracket.js');
hooks.deregister();

const room={players:['하늘','해솔','가람','새봄','한빛'].map((name,i)=>({
  ...signaturePreset('sig_rail',19),name,id:'s'+i,seed:i+1
}))};
const host={teacher:true,room},student={teacher:false,room};
const bracket=[
  {round:1,roundSize:8,pair:0,id:'a',ids:['s0','s1'],winnerId:'s1',done:true,canWatch:true,viewState:'watched'},
  {round:1,roundSize:8,pair:1,id:'b',ids:['s2','s3'],winnerId:'s2',done:true,canWatch:true,viewState:'playing'},
  {round:1,roundSize:8,pair:2,id:'c',ids:['s4'],winnerId:'s4',done:true,bye:true},
  {round:2,roundSize:4,pair:0,id:'d',ids:['s1','s2'],canWatch:false}
];
const cp={round:1,roundSize:8,stage:'round-results',selectedMatchId:'b',watchMode:'manual',canAdvance:true};
const frame={bracket,cupPresentation:cp};

test('v394 S2 · host channels include finished matches only in current round, never byes, never pupil selection',()=>{
  const html=channelCards(host,frame);
  assert.equal(html.match(/data-action="cupWatch"/g)?.length,2);
  assert.match(html,/시청 완료 · 처음부터 보기/);
  assert.match(html,/data-value="b" aria-pressed="true"[^>]*disabled/);
  assert.doesNotMatch(html,/data-value="c"|data-value="d"/);
  assert.equal(channelCards(host,{...frame,cupPresentation:{...cp,stage:'round-intro'}}),'');
  assert.equal(channelCards(student,frame),'');
  assert.match(treeMarkup(room,'s4',frame),/부전승/);
  const live=channelCards(host,{bracket:[{...bracket[0],viewState:'unwatched',canWatch:false}],cupPresentation:{...cp,stage:'round-live'}});
  assert.match(live,/미시청 · 경기 준비 중" disabled/);
});
test('v394 S2 · restarting replay and advancing are explicit, distinct, and server gated',()=>{
  assert.equal(cupControls(student,cp),'');
  const controls=cupControls(host,cp);
  assert.match(controls,/data-action="cupRestart" data-value="b">처음부터 보기/);
  assert.match(controls,/data-action="cupAdvance" data-value="">다음 라운드/);
  assert.match(cupControls(host,{...cp,roundSize:2}),/시상 보기/);
  assert.match(cupControls(host,{...cp,canAdvance:false}),/data-action="cupAdvance"[^>]*disabled/);
  assert.match(cupControls(host,{...cp,watchMode:'auto'}),/자동 중계 끄기/);
  for(const extra of [{busy:true},{room:{...room,paused:true}},{connection:{ready:false}}])
    assert.equal(cupControls({...host,...extra},cp).match(/disabled/g)?.length,4);
});

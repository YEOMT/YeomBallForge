import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {signaturePreset,resetSignature} from '../packages/content/signature-build.js';
import {signatureQuote} from '../packages/content/signature-economy.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {signatureCommand,signatureDraft,signatureForge,resetSummary,riskKey}=await import('../public/signature-forge.js');
hooks.deregister();

const ball=lv=>({...signaturePreset('sig_golden_spin',Math.min(lv-1,19),'abc','b',Math.max(0,lv-20)),
  slotId:1,instanceId:'slot-b',generation:2,tickets:90,investedTickets:40,safeguardUsed:true});
const room={phase:'ACTIVE'};
test('v394 S1 · only one quoted reset, disabled with locks, pending decisions or connection loss',()=>{
  const me=ball(18);
  const html=signatureForge({me,room});
  assert.equal(html.match(/data-action="resetBall"/g)?.length,1);
  assert.match(html,/예상 환급 \+24장/);
  assert.doesNotMatch(html,/직업 변경|변경권/);
  assert.match(resetSummary(me).join(' '),/Lv\.18 · 히든.*40장 중 24장.*초월.*Lv\.1로 돌아갑니다/);
  for(const extra of [{busy:true},{resetBlocked:true},{connection:{ready:false}},{me:{...me,storageLocked:true}},{me:{...me,locked:true}}])
    assert.match(signatureForge({me,room,...extra}),/data-action="resetBall"[^>]*disabled/);
  resetSignature(me);
  assert.equal(me.level,0);assert.doesNotMatch(signatureForge({me,room}),/sigPreview/);
  Object.assign(me,{level:1,pendingChoice:'class',lastForge:{resultId:'paid',acknowledged:true},
    classOffer:{offerId:'chosen',candidates:['sig_pure_basic','sig_rail','bolt','seed','mace']}});
  const select=signatureForge({me,room});
  assert.equal(select.match(/data-action="sigPreview"/g)?.length,5);
  assert.doesNotMatch(select,/sig_golden_spin|sig_pendulum|sig_sporearmor|data-action="resetBall"|data-action="enhance"/);
  assert.equal(signatureCommand(me,signatureDraft(me,'sigPreview','sig_golden_spin')),null);
  const draft=signatureDraft(me,'sigPreview','sig_rail');
  const [cmd,args]=signatureCommand(me,draft);
  assert.equal(cmd,'chooseClass');assert.equal(args.resultId,'paid');
  assert.equal(args.slotId,1);assert.equal(args.classId,'sig_rail');
  assert.equal(signatureCommand({...me,classOffer:{...me.classOffer,offerId:'another'}},draft),null);
});
test('v394 S1 · failure levels and high-risk checks use the shared quote, including prestige and safeguard',()=>{
  for(const [lv,target] of [[14,10],[15,10],[17,9],[18,8],[19,9],[20,10],[21,11]]){
    const me=ball(lv),risk=riskKey(me),html=signatureForge({me,room});
    assert.ok(html.includes('실패 시 Lv.'+target+' (−'+(lv-target)+')'));
    assert.ok(html.includes('실패해도 유지'));
    assert.equal(!!risk,lv-target>=5);
    if(!risk)continue;
    const warning=signatureForge({me,room,confirmRisk:risk});
    assert.ok(warning.includes('Lv.'+lv+' → 실패 시 Lv.'+target));
    assert.match(warning,/data-action="riskPay"/);
    assert.notEqual(risk,riskKey({...me,tickets:100}));
    assert.equal(riskKey({...me,safeguardUsed:false},signatureQuote(me)),null);
  }
  const me={...ball(18),safeguardUsed:false};
  assert.match(signatureForge({me,room}),/안전장치 사용 → Lv\.9/);
  assert.match(signatureForge({me,room,confirmRisk:riskKey(me)}),/Lv\.18 → 실패 시 Lv\.9/);
});
test('v394 S1 · hidden offer choices and terms are separate from manual reset',()=>{
  const me={...signaturePreset('sig_rail',4),tickets:9,pendingChoice:'hidden-offer',
    hiddenOffer:{classId:'sig_golden_spin',offerId:'offer-a',expiresAt:31000}};
  const html=signatureForge({me,room});
  assert.match(html,/data-offer-id="offer-a"/);assert.match(html,/data-offer-end="31000"/);
  assert.match(html,/히든 전직 찬스![\s\S]+Lv\.2로 시작[\s\S]+강화권 9장 유지[\s\S]+환급되지 않아요[\s\S]+현재 공 유지/);
  assert.doesNotMatch(html,/60%|data-action="resetBall"|autofocus/);
});

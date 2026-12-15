import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';

const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount))
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  return next(specifier,ctx);
}});
const {guideMarkup}=await import('../public/signature-guide.js');
const {signatureSide,labBuild}=await import('../public/signature-lab.js');
const {signatureCommand,signatureDraft,signatureForge}=await import('../public/signature-forge.js');
const {choiceInfo}=await import('../public/signature-choice.js');
const {ballOf,ballStats,weightLine,ballCard}=await import('../public/ball-ui.js');
const {combatName,loadoutLabel,signatureLabel,drawSignatureGround,drawSignatureAura}=await import('../public/signature-battle.js');
hooks.deregister();

test('anonymous and student galleries reveal only discovered hidden portraits and names',()=>{
  const anon=guideMarkup(),hidden=Object.values(classes).filter(c=>c.hidden);
  assert.equal(hidden.length,10);
  for(const c of hidden){
    const personal=guideMarkup([c.id]);
    for(const text of [c.n[0],c.id,'/classes/'+c.visualId+'/']){
      assert.ok(!anon.includes(text),text);assert.ok(personal.includes(text),text);
    }
    assert.equal((personal.match(/sg-mystery/g)||[]).length,9);
    assert.doesNotMatch(personal,/퇴역 기록|data-size|data-paper|undefined|상성|Lv\.|쿨타임|기술과|<select/);
  }
  const all=guideMarkup(hidden.map(c=>c.id));
  assert.equal((all.match(/data-guide-job=/g)||[]).length,26);
  assert.equal((all.match(/data-stage=/g)||[]).length,3);
  assert.doesNotMatch(all,/sg-mystery|undefined/);
  for(const c of Object.values(classes))assert.ok(all.includes(c.n[0]));
});

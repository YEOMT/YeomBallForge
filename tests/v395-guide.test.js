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
hooks.deregister();

test('anonymous and student galleries reveal only discovered hidden portraits and names',()=>{
  const anon=guideMarkup(),hidden=Object.values(classes).filter(c=>c.hidden);
  assert.equal(hidden.length,16);
  for(const c of hidden){
    const personal=guideMarkup([c.id]);
    for(const text of [c.n[0],c.id,'/classes/'+c.visualId+'/']){
      assert.ok(!anon.includes(text),text);assert.ok(personal.includes(text),text);
    }
    assert.equal((personal.match(/sg-mystery/g)||[]).length,15);
    assert.doesNotMatch(personal,/퇴역 기록|data-size|data-paper|undefined|×1\.20|×0\.85|Lv\.|쿨타임|기술과|<select/);
  }
  const all=guideMarkup(hidden.map(c=>c.id));
  assert.match(all,/바로 다음 속성에 <b>데미지 \+6%/);
  assert.match(all,/무속성 · 상성 없음/);
  assert.equal((all.match(/data-guide-job="sig_pure_basic"/g)||[]).length,1);
  assert.equal((all.match(/class="sg-cycle"/g)||[]).length,2);
  assert.equal((all.match(/data-guide-job=/g)||[]).length,54);
  assert.equal((all.match(/data-stage=/g)||[]).length,3);
  assert.doesNotMatch(all,/sg-mystery|undefined/);
  for(const c of Object.values(classes))assert.ok(all.includes(c.n[0]));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {SIGNATURE_CLASSES as classes,SIGNATURE_DOMAINS,SIGNATURE_AUGMENTS,SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {resolveBallVisual} from '../public/visual-assets.js';
import {signatureStyle} from '../public/signature-feedback.js';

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
const {combatName,loadoutLabel}=await import('../public/signature-battle.js');
hooks.deregister();

const rare=['sig_golden_spin','sig_vampire'];
const room={phase:'ACTIVE'};
test('G1 · guide keeps ten mysteries and separates bomb history from all selectable cards',()=>{
  const guide=guideMarkup();
  assert.equal((guide.match(/data-guide-job=/g)||[]).length,26);
  assert.equal((guide.match(/class="sg-mystery"/g)||[]).length,10);
  assert.match(guide,/발견 0 \/ 10/);
  assert.match(guide,/퇴역 기록 · 폭탄볼/);
  assert.doesNotMatch(guide,/data-guide-job="sig_bomb"|value="sig_bomb"|\/classes\/(golden_spin|vampire)\//);
  const found=guideMarkup([...rare,'sig_bomb']);
  assert.match(found,/발견 2 \/ 10/);
  for(const id of rare)assert.ok(found.includes('/classes/'+classes[id].visualId+'/'));
  const b={rulesetId:SIGNATURE_RULESET,level:1,slotId:0,pendingChoice:'class'};
  const html=signatureForge({me:b,room});
  assert.equal((html.match(/class="sig-card"/g)||[]).length,16);
  assert.match(html,/data-value="sig_pure_basic"/);
  for(const id of ['sig_bomb',...rare]){
    assert.ok(!html.includes(id));
    const stale=signatureDraft(b,'sigPreview',id);
    assert.equal(signatureCommand(b,stale),null);
    assert.doesNotThrow(()=>signatureForge({me:b,room,draft:stale}));
  }
  const archived={classId:'sig_bomb',level:19,signature:{awakeningPick:'b',augmentPicks:{20:'c'}},abilityRevision:10};
  assert.match(combatName(archived),/폭탄|폭발|도화|폭격/);
  assert.match(loadoutLabel(archived),/영역 B · 초월 C/);
  assert.match(resolveBallVisual(archived).coreUrl,/\/bomb\/ball_bomb_transcend_core.png$/);
});

test('G1 · 69 server names reach lab and growth, with hidden classes gated by personal discovery',()=>{
  const rows=[...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].filter(r=>classes[r.classId].pickNames);
  assert.equal(rows.length,69);
  const state={leftLevel:21,left:'sig_bomb'};
  assert.notEqual(labBuild(state,'left').classId,'sig_bomb');
  const start=signatureSide(state,'left');
  assert.doesNotMatch(start,/value="sig_(vampire|bomb|golden_spin)"/);
  for(const id of ['sig_pure_basic',...rare]){
    const panel=signatureSide({...state,left:id,acceptedHidden:rare},'left');
    const preset=signaturePreset(id,19);
    for(const card of rows.filter(r=>r.classId===id)){
      const {name}=choiceInfo(classes[id],card.level,card.direction);
      assert.equal(name,card.name);
      assert.equal(signatureStyle(card.id).contactLabel,card.name);
      assert.ok(panel.includes(name),name);
      const me={...preset,level:card.level-1,pendingChoice:card.level===16?'awakening':'augment'};
      assert.ok(signatureForge({me,room}).includes(name),name);
    }
  }
  assert.notEqual(resolveBallVisual({classId:'vampire',level:1}).coreUrl,resolveBallVisual({classId:'sig_vampire',level:1}).coreUrl);
  assert.notEqual(resolveBallVisual({classId:'basic',level:0}).coreUrl,resolveBallVisual({classId:'sig_pure_basic',level:1}).coreUrl);
});

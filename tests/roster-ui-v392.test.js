import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {SIGNATURE_CLASSES as classes,SIGNATURE_DOMAINS,SIGNATURE_AUGMENTS,SIGNATURE_RULESET} from '../packages/content/signature-v3.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {resolveBallVisual} from '../public/visual-assets.js';
import {signatureStats,signatureProfile} from '../packages/content/signature-stats.js';
import {signatureStyle,signatureSignal} from '../public/signature-feedback.js';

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

const rare=['sig_golden_spin','sig_golden'];
const room={phase:'ACTIVE'};
test('G1 · guide keeps sixteen mysteries and separates bomb history from all selectable cards',()=>{
  const guide=guideMarkup();
  assert.equal((guide.match(/data-guide-job=/g)||[]).length,54);
  assert.equal((guide.match(/class="sg-mystery"/g)||[]).length,16);
  assert.match(guide,/발견 0 \/ 16/);
  assert.match(guide,/퇴역 기록 · 폭탄볼/);
  assert.doesNotMatch(guide,/data-guide-job="sig_bomb"|value="sig_bomb"|\/classes\/(golden_spin|golden)\//);
  const found=guideMarkup([...rare,'sig_bomb']);
  assert.match(found,/발견 2 \/ 16/);
  for(const id of rare)assert.ok(found.includes('/classes/'+classes[id].visualId+'/'));
  const b={rulesetId:SIGNATURE_RULESET,level:1,slotId:0,pendingChoice:'class',classOffer:{candidates:['sig_pure_basic','sig_shooter','sig_rebound','mace','seed','sig_vampire']}};
  const html=signatureForge({me:b,room});
  assert.equal((html.match(/class="sig-card"/g)||[]).length,6);
  assert.match(html,/data-value="sig_pure_basic"/);
  for(const id of ['sig_bomb',...rare]){
    assert.ok(!html.includes('data-value="'+id+'"'));
    const stale=signatureDraft(b,'sigPreview',id);
    assert.equal(signatureCommand(b,stale),null);
    assert.doesNotThrow(()=>signatureForge({me:b,room,draft:stale}));
  }
  const archived={classId:'sig_bomb',level:19,signature:{awakeningPick:'b',augmentPicks:{20:'c'}},abilityRevision:10};
  assert.match(combatName(archived),/폭탄|폭발|도화|폭격/);
  assert.match(loadoutLabel(archived),/영역 B · 초월 C/);
  assert.match(resolveBallVisual(archived).coreUrl,/\/bomb\/ball_bomb_transcend_core.png$/);
});

test('G1 · 713 server names reach lab and growth, with hidden classes gated by personal discovery',()=>{
  const rows=[...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS].filter(r=>classes[r.classId].pickNames);
  assert.equal(rows.length,713);
  const state={leftLevel:21,left:'sig_bomb'};
  assert.notEqual(labBuild(state,'left').classId,'sig_bomb');
  const start=signatureSide(state,'left');
  assert.doesNotMatch(start,/value="sig_(golden|bomb|golden_spin)"/);
  for(const id of new Set(rows.map(r=>r.classId))){
    const panel=signatureSide({...state,left:id,acceptedHidden:[...rare,id]},'left');
    const preset=signaturePreset(id,19);
    for(const card of rows.filter(r=>r.classId===id)){
      const {name,description}=choiceInfo(classes[id],card.level,card.direction,labBuild({...state,left:id,acceptedHidden:[...rare,id]},'left'));
      assert.ok(description.length>0);
      assert.doesNotMatch(description,/root|READY|J_ref|영역\/시간창|기술 예산|금지/);
      assert.ok(panel.includes(description));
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

test('G2 · passive selections appear in stats without a zone, skill, cooldown or warning',()=>{
  const id='sig_pure_basic',job=classes[id];
  const panel=signatureSide({leftLevel:21,left:id},'left');
  assert.match(panel,/각성\(상시\)/);
  assert.match(panel,/초월\(6초 주기\)/);
  for(const pick of [...SIGNATURE_DOMAINS,...SIGNATURE_AUGMENTS].filter(c=>c.classId===id)){
    const info=choiceInfo(job,pick.level,pick.direction);
    if(pick.level<20)assert.match(info.trigger,/상시/);
    if(pick.level===20){
      assert.equal(info.trigger,'초월(6초 주기)');
      const duration={a:5.4,b:4,c:4.5}[pick.direction];
      assert.ok(info.description.includes('6초마다 슈퍼아머 '+duration+'초'));
      assert.ok(info.detail.includes('빈틈 '+{a:.6,b:2,c:1.5}[pick.direction]+'초'));
      assert.match(info.detail,/넉백과 경직 무시, 데미지는 적용/);
      assert.ok(panel.includes(info.description));
    }else assert.doesNotMatch(info.description,/저지불가|슈퍼아머/);
    assert.equal(signatureSignal({type:'signature-warning',abilityId:pick.id}),undefined);
    const me={...signaturePreset(id,pick.level-1),pendingChoice:pick.level===16?'awakening':'augment'};
    assert.ok(signatureForge({me,room}).includes(info.trigger));
    assert.ok(signatureForge({me,room}).includes(info.description));
  }
  for(const lane of ['a','b','c','bac'])for(const awakening of ['a','b'])for(const prestige of [0,1,2]){
    const me=signaturePreset(id,19,lane,awakening,prestige);
    const expected=signatureStats(id,19,{},prestige,me);
    const ball=ballOf(me),stats=ballStats(ball,19);
    assert.equal(stats.hp,expected.maxHp);
    assert.equal(stats.speed,Math.round(signatureProfile(id,19,me).speed*100)/100);
    assert.ok(weightLine(ball).includes((Math.round(expected.bodyDamage*10)/10).toFixed(1)));
    assert.match(ballCard(ball),/패시브 · 고유 공격 없음/);
    assert.doesNotMatch(ballCard(ball),/전투 스킬|영역|충전/);
    const b={classId:id,level:19,prestige,signature:{augmentPicks:me.augmentPicks,awakeningPick:awakening,status:'passive',zone:null}};
    assert.equal(weightLine(b),weightLine(me));
    assert.match(signatureLabel({...b,abilityRevision:23},360,true),/^초월\(상시\)/);
    assert.match(signatureLabel({...b,abilityRevision:24},355,true),/빈틈/);
    assert.match(signatureLabel({...b,abilityRevision:24,superArmor:{active:true,untilTick:500}},360,true),/슈퍼아머/);
    assert.doesNotMatch(loadoutLabel(b),/영역/);
    assert.doesNotThrow(()=>drawSignatureAura(null,b,33,{}));
    assert.doesNotThrow(()=>drawSignatureGround(null,{balls:[b]},{}));
  }
});

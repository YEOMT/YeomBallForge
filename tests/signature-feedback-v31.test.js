import test from 'node:test';
import assert from 'node:assert/strict';
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {signatureStyle,signatureSignal,noticeFor,bestNotice,signatureSound} from '../public/signature-feedback.js';
import {feedbackFor} from '../public/combat-feedback.js';
import {SOUND_RECIPES} from '../public/game-audio.js';

const fx=(patch={})=>{
  const e={abilityId:'v3:mace:15:b',type:'hit',sourceClassId:'mace',sourceId:'p',targetId:'q',
    phase:'impact',at:100,damage:15,initialMaxHp:220,impactStrength:.8,strike:1,...patch};
  e.signal=signatureSignal(e);e.notice=noticeFor(e);
  return e;
};
test('v3.11 feedback covers 1050 selections and 100 awakenings without conflating level and lane',()=>{
  const signals=new Set(),steps=new Set();
  for(const pick of [...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS]){
    const style=signatureStyle(pick.id);
    assert.equal(style.job,pick.classId);
    assert.equal(style.side,pick.direction);
    assert.equal(style.level,pick.level);
    assert.ok(SOUND_RECIPES[style.sound]);
    if(pick.level!==16){
      assert.ok(style.contactLabel&&/[가-힣]/.test(style.contactLabel));
      steps.add(style.job+'-'+style.contactLabel);
    }
    if([9,15,20].includes(pick.level)){
      assert.ok(style.move&&/[가-힣]/.test(style.move));
      signals.add(style.job+'-'+style.move);
    }
  }
  assert.equal(signals.size,450);
  assert.equal(steps.size,1050);
  assert.equal(SIGNATURE_DOMAINS.length,100);
  assert.equal(signatureStyle('v3:mace:domain:c'),undefined);
  assert.equal(signatureStyle('v3:unknown:20:a'),undefined);
});
test('cushions, harvesting, recovery and charge only describe authenticated non-damage steps',()=>{
  const linked=fx({type:'signature',kind:'augment',phase:'link',chain:3,damage:0});
  assert.equal(linked.notice.text,'쌍철퇴 소용돌이 · 3단 연계');
  assert.equal(feedbackFor(linked).shake,0);
  assert.equal(fx({type:'signature-cue',kind:'double-cue',phase:'resolve',count:2,damage:0}).notice.text,'더블 히트 ×2');
  const warm=fx({type:'signature-warning',kind:'transcend',phase:'setup',damage:0});
  assert.equal(signatureSound(warm),'windup');
  assert.equal(warm.notice,undefined);
  assert.equal(feedbackFor(warm).stopMs,0);
  const tick=fx({type:'signature-cue',kind:'cushion',phase:'link',count:3,damage:0});
  assert.equal(tick.notice.text,'쿠션 ×3');
  assert.equal(feedbackFor(tick).shake,0);
  assert.equal(signatureSound(tick),'ricochet');
  const pickup=fx({type:'signature-cue',kind:'harvest',phase:'resolve',count:2,damage:0});
  assert.equal(pickup.notice.text,'수확 ×2');
  const armor=fx({type:'signature-cue',kind:'reassembly',phase:'resolve',damage:0});
  assert.equal(signatureSound(armor),'relock');
  assert.equal(signatureSound(fx({...armor,phase:'setup'})),undefined);
  assert.equal(fx({damage:0}).signal,undefined);
  assert.equal(fx({type:'block',damage:0,blocked:8}).notice.text,'방어 8');
});
test('one root uses first contact then a single heavier decisive hit. Intermediate contacts produce no shake or banner',()=>{
  const hits=Array.from({length:6},(_,i)=>fx({abilityId:'v3:seed:20:b',sourceClassId:'seed',rootAttackId:'r',
    strike:i+1,decisive:i===5,at:100+i*20,damage:12}));
  const [first,,,,,last]=hits.map(feedbackFor);
  assert.ok(first.stopMs>=25&&first.stopMs<=45);
  assert.ok(last.stopMs>=45&&last.stopMs<=65);
  assert.equal(hits.filter(h=>h.notice).length,2);
  assert.equal(hits.filter(h=>signatureSound(h)).length,2);
  for(const hit of hits.slice(1,-1)){
    const f=feedbackFor(hit);
    assert.equal(f.stopMs+f.shake+f.slowMs,0);
    assert.equal(signatureSound(hit),undefined);
  }
  assert.equal(signatureSound(hits[0]),'blossom');
  assert.equal(signatureSound(hits[5]),'coda');
  assert.equal(bestNotice(hits,'p',190),hits[0].notice);
  assert.equal(bestNotice(hits,'p',220),hits.at(-1).notice);
  assert.equal(bestNotice(hits,'q',220),null);
  assert.equal(bestNotice(hits,'p',880),null);
});

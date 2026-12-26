import test from 'node:test';
import assert from 'node:assert/strict';
import {attackName,summarizeEvents,eventSummary,matchMoment} from '../packages/sim/replay.js';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_AUGMENTS,SIGNATURE_DOMAINS} from '../packages/content/signature-v3.js';
import {signatureStyle} from '../public/signature-feedback.js';

const builds=[{id:'p',...signaturePreset('mace',19,'a')},{id:'q',...signaturePreset('blade',19,'a')}];
const strike={type:'hit',sourceId:'p',targetId:'q',kind:'signature',damage:1.04,abilityId:'v3:mace:9:a',reasonTags:['direct']};
const hit=(id,extra={})=>({...strike,tick:id,eventId:'hit-'+id,...extra});

test('saved skill labels match all 1134 build choices and 108 awakenings',()=>{
  assert.equal(SIGNATURE_AUGMENTS.length,1134);
  assert.equal(SIGNATURE_DOMAINS.length,108);
  for(const card of [...SIGNATURE_AUGMENTS,...SIGNATURE_DOMAINS]){
    const dir=card.id.split(':').at(-1),domain=card.level===16;
    const owner={id:'p',...signaturePreset(card.classId,19,dir,domain?dir:'a')};
    const e=domain?{sourceId:'p',domainId:card.id}:{sourceId:'p',abilityId:card.id};
    const name=domain?card.name:signatureStyle(card.id).contactLabel;
    assert(name);
    if(card.classId==='sig_pure_basic'){
      assert.equal(name,card.name);
      assert.notEqual(attackName({sourceId:'p',kind:'body'},[owner]),name,card.id);
    }else assert.equal(attackName(e,[owner]),name,card.id);
  }
});

test('locked source, target, ability, domain, wall, unique event IDs and rounding',()=>{
  const a=hit(1);
  const events=[a,{...a},hit(2),hit(3,{abilityId:'v3:mace:15:a'}),hit(4,{targetId:'r'}),
    hit(5,{abilityId:null,domainId:'v3:mace:domain:a'}),
    hit(6,{damage:0}),hit(7,{abilityId:null,kind:'wallslam',damage:8.2}),
    hit(8,{sourceId:'q',targetId:'p',abilityId:'v3:blade:9:a',damage:16}),
    hit(9,{sourceId:'q',targetId:'p',abilityId:'v3:blade:9:a',damage:2}),
    {type:'block',sourceId:'p',blocked:4.1,eventId:'block-1'}];
  const report=summarizeEvents(events,'p',builds);
  assert.equal(report.directHits,6);
  assert.equal(report.damage,13.4);
  assert.equal(report.wallDamage,8.2);
  assert.equal(report.received,18);
  assert.equal(report.blocked,4.1);
  assert.equal(report.largestIncoming.eventId,'hit-8');
  assert.equal(report.largestIncoming.sourceId,'q');
  assert.equal(report.lastHit.eventId,'hit-7');
  assert.equal(summarizeEvents(events,'q',builds).lastHit.eventId,'hit-9');
  assert.equal(report.details.length,5);
  const move=report.details.find(row=>row.count===2);
  assert.deepEqual(move.eventIds,['hit-1','hit-2']);
  assert.equal(move.abilityId,a.abilityId);
  assert.equal(move.sourceId,'p');
  assert.equal(move.targetId,'q');
  assert.equal(eventSummary(move),'벽 파편 2회 · 피해 2.1');
  assert.equal(report.details[0].name,'벽 충돌');
  assert(report.details.some(row=>row.domainId==='v3:mace:domain:a'));
});

test('invalid owner and unavailable IDs do not fabricate the current job move',()=>{
  assert.equal(attackName(hit(1,{sourceId:'q'}),builds),'기타 피해');
  assert.equal(attackName(hit(2,{abilityId:'v3:mace:9:b'}),builds),'기타 피해');
  assert.equal(attackName(hit(3,{abilityId:'v3:mace:99:a',kind:'mace'}),builds),'철퇴 강타');
  assert.equal(attackName({kind:'unknown'}),'기타 피해');
  assert.equal(attackName({kind:'body'}),'몸체 충돌');
  assert.equal(attackName(hit(4,{kind:'crescent',abilityId:null,creatorId:'q',reflected:true}),builds),'초승달 검격 반사');
  assert.equal(attackName({kind:'__proto__'}),'기타 피해');
  assert.equal(attackName({type:'block',kind:'body'}),'유효 방어');
});

test('one line names a confirmed winner and the requested player’s own move only',()=>{
  const events=[hit(1),hit(2,{sourceId:'q',targetId:'p',abilityId:'v3:blade:15:a'})];
  const players=builds.map(({id})=>({id,hp:id==='p'?6:0,...summarizeEvents(events,id,builds)}));
  const m={winnerId:'p',participants:[{id:'p',name:'하늘'}],players,reasonCode:'ko',tieRule:'hp_ratio'};
  assert.deepEqual(matchMoment(m,'p'),{method:'KO',scene:'하늘 승리 · 남은 HP 6',attack:'벽 파편 1회 · 피해 1'});
  assert(matchMoment(m,'q').attack.startsWith(signatureStyle('v3:blade:15:a').contactLabel));
  const decision=matchMoment({...m,reasonCode:'decision_time'},'p');
  assert.equal(decision.method,'시간 판정');
  assert.match(decision.scene,/잔여 체력 비율/);
  assert.deepEqual(matchMoment({...m,status:'void'},'p'),{method:'무효',scene:'무효 경기 · 점수 변동 없음',attack:''});
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {signaturePreset} from '../packages/content/signature-build.js';
import {SIGNATURE_META} from '../packages/content/signature-v3.js';
import {SKILL_MULTIPLIERS} from '../packages/sim/arena.js';
import {claritySummary,matchMoment,resultLedger} from '../packages/sim/replay.js';
import {registerHooks} from 'node:module';

// Mirror the server's /packages mount while importing the unbuilt browser module.
const mount=new URL('../public/packages/',import.meta.url).href;
const hooks=registerHooks({resolve(specifier,ctx,next){
  if(specifier.startsWith('./packages/')&&new URL(specifier,ctx.parentURL).href.startsWith(mount)){
    return next(new URL('../'+specifier.slice(2),import.meta.url).href,ctx);
  }
  return next(specifier,ctx);
}});
const {clarityReport}=await import('../public/clarity-report.js');
hooks.deregister();

const read=file=>JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
const {roster,events:rows,matchId}=read('fixtures/clarity-v34.json');
const builds=roster.map(b=>({...signaturePreset(b.job,b.display-1,b.picks,b.area),id:b.id,name:'<'+b.id+'>'}));
const events=rows.map(([tick,seq,key,sourceId,targetId,abilityId,rootAttackId,damage])=>{
  const [type,kind]=key.split('/');
  return {matchId,tick,seq,type,kind,sourceId,targetId,abilityId,rootAttackId,damage};
});

test('BATTLE CLARITY · shared version contract and adopted skill multipliers',()=>{
  const r=read('../spec/rules.json');
  assert.deepEqual(SKILL_MULTIPLIERS,r.initialSkillMultipliers);
  for(const key of ['economyVersion','abilityRevision','rulesetId','combatVersion'])assert.equal(SIGNATURE_META[key],r[key]);
  for(const key of ['buildVersion','contentVersion'])assert.equal(SIGNATURE_META[key],r.version);
  assert.equal(read('../package.json').version,r.version);
  assert.equal(read('../package-lock.json').packages[''].version,r.version);
});

test('Result · actual roots, ten-based sum, replay duplicates, top contribution and four-second boundary',()=>{
  const block={tick:500,seq:221,sourceId:'l',targetId:'r',type:'block',kind:'signature-guard',blocked:3.1};
  const list=[...events,block];
  const record=resultLedger(builds);
  record.consume(list.slice(0,8));
  record.consume(list.slice(6));
  const report=record.finish(711);
  assert.deepEqual(report,claritySummary(list,builds,711));
  const right=report.top.filter(r=>r.sourceId==='r');
  assert.deepEqual(right[0],{sourceId:'r',name:'이중 수렴',hits:3,casts:1,damage:16.6});
  assert.equal(right[1].casts,0,'a hit does not invent a cast outside the sample');
  assert.equal(report.top.find(r=>r.sourceId==='l').casts,1);
  assert.deepEqual(report.recent.map(x=>x.tick),[471,474,480,482,500]);
  assert.deepEqual(report.recent.at(-1),{tick:500,sourceId:'r',targetId:'l',name:'방어',blocked:3.1});
  const match={clarity:report,players:builds,winnerId:'l',tieRule:'first_hit_tick',reasonCode:'decision_time'};
  const {scene,attack}=matchMoment(match,'r');
  assert.match(attack,/이중 수렴 · 시전 1회 · 3타 · 피해 16\.6/);
  assert.match(scene,/첫 유효 타격/);
  const html=clarityReport(match,'r');
  assert.doesNotMatch(html,/<r>|<l>/);
  assert.match(html,/&lt;r&gt; → &lt;l&gt;/);
  assert.match(html,/방어 3<\/b>/);
  assert.match(html,/이중 수렴 · 시전 1회 · 3타 · 피해 17</);
  assert.doesNotMatch(html,/방어 3\.1|피해 16\.6/);
  assert.equal(report.recent.at(-1).blocked,3.1);
  assert.equal(right[0].damage,16.6);
  assert.deepEqual(record.finish(741).recent,[]);
  assert.equal(clarityReport({status:'void'},'l'),'');
});

test('Result · a missed execution counts only as a cast, a cancelled one never scores',()=>{
  const cast=events.find(e=>e.type==='signature');
  const extra=[{...cast,seq:250,rootAttackId:'gap'},{...cast,seq:251,rootAttackId:'cancel',cancelled:true}];
  const move=claritySummary([...events,...extra],builds,482).top.find(x=>x.sourceId==='r');
  assert.equal(move.casts,2);
  assert.equal(move.hits,3);
  assert.equal(move.damage,16.6);
});

// Derive the S3 review and S5 tables from frozen aggregate files, without rerunning matches.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../docs/evidence-v3.9.3/balance/',import.meta.url));
const old='../../evidence-v3.9.2/balance/';
const read=name=>readFileSync(join(root,name),'utf8').trim().replaceAll('\r','');
const save=(name,text)=>writeFileSync(join(root,name),text+'\n');
const csv=(name,rows)=>save(name,[Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n'));
const matrix=name=>JSON.parse(read(name+'/matrix.json'));
function rows(name,file='summary'){
  const [header,...data]=read(name+'/'+file+'.csv').split('\n');
  const keys=header.split(',');
  return data.map(line=>Object.fromEntries(line.split(',').map((v,i)=>[keys[i],v!==''&&Number.isFinite(+v)?+v:v])));
}
const rates=name=>rows(name).filter(r=>r.group==='distinct');
const names={"crimson":"불꽃볼","frost":"얼음볼","bolt":"번개볼","mace":"철퇴볼","seed":"씨앗볼","blade":"달빛볼","portal":"차원볼","summoner":"소환볼","crystal":"수정볼","beam":"파동볼","cue_master":"당구볼","scrap_mech":"로봇볼","prism":"프리즘볼","gravity":"중력볼","hourglass":"모래시계볼","gomu_pirate":"고무해적볼","muhahan":"무하한볼","sig_brawler":"난투볼","sig_taichi":"태극볼","sig_rail":"레일볼","sig_one_punch":"일격볼","sig_balloon":"풍선볼","sig_warlord":"투신볼","sig_pure_basic":"기본볼","sig_golden_spin":"황금회전볼","sig_vampire":"흡혈볼"};
const pure='sig_pure_basic';
const contact=['sig_brawler','sig_one_punch','sig_taichi','sig_rail','sig_balloon','sig_warlord'];
const protectedIds=[pure,...contact.slice(0,4)];
const find=(list,id,level='all')=>list.find(r=>r.id===id&&r.level===level);
const group=(list,name,level='all')=>list.find(r=>r.group===name&&r.level===level);
const r2=x=>Number.isFinite(x)?+x.toFixed(2):'';
const pct=(n,d)=>r2(100*n/d);
const change=(b,a)=>r2(b-a);
const signed=x=>x>0?'+'+r2(x):r2(x);
const score=r=>r2(r.winPct);
const extreme=r=>r.winPct<35||r.winPct>65;
const target=r=>r.winPct>=40&&r.winPct<=60;
const name=r=>names[r.id]+' '+r.level+'('+score(r)+'%)';
const before=matrix(old+'final'),baseline=rates(old+'final'),post=rates('post-s3');
const {roster,levels}=before;
function comparable(a,b){
  for(const k of ['roster','levels','seeds','games','patterns','hidden'])assert.deepEqual(a[k],b[k],k);
}
comparable(before,matrix('post-s3'));
function changes(xs,ys){
  return roster.map(id=>[id,...[...levels,'all'].map(n=>{
    const rate=find(ys,id,n).winPct;
    return r2(rate)+'('+signed(rate-find(xs,id,n).winPct)+')';
  })].join(' ')).join('\n');
}
if(process.argv.includes('--pre')){
  console.log('post-S3 vs v3.9.2, Lv 3 9 16 20 22 all\n'+changes(baseline,post));
  console.log('priority review',post.filter(extreme).map(name).join(' '));
  console.log('contact6-legacy17',levels.map(n=>score(group(rows('post-s3','groups'),'contact6-legacy17',n))));
  process.exit(0);
}
const commands={
  'post-s3':'--prefix --priority',final:'--prefix --priority',holdout:'--new-builds --seeds 2 --start 592201',
  'seed-only':'--seeds 2 --start 592201','build-only':'--new-builds --seeds 2',
  growth:'--levels 18,19 --seeds 2 --start 692201',balanced:'--balanced --levels 20,22 --start 793301'
};
const suites=Object.keys(commands);
const setup=Object.fromEntries(suites.map(n=>[n,matrix(n)]));
for(const key of ['final','growth','holdout'])comparable(matrix(old+key),setup[key]);
for(const key of suites){
  const aggregate=group(rows(key,'groups'),'all');
  assert.equal(aggregate.games,setup[key].games*2,key);
  assert.equal(aggregate.bodyOnlyFailures+aggregate.acceptedEnemyKick+aggregate.motorHeadingDeltaByEnemy,0,key);
  assert.equal(aggregate.armorStarts,aggregate.armorEnds,key);
  assert.equal(aggregate.armorEventStarts,aggregate.armorEventEnds,key);
  assert.equal(aggregate.armorWithoutAction,0,key);
}
const m=setup.final,main=rates('final'),mixed=rates('holdout'),seed=rates('seed-only'),build=rates('build-only');
const prefix=rows('final','builds').filter(r=>r.group==='prefix'),growth=rates('growth');
const balanced=rows('balanced','builds').filter(r=>r.group==='combo');
const refMixed=rates(old+'holdout'),refGrowth=rates(old+'growth');
const groups=rows('final','groups'),all=group(groups,'all');
const classList=main.filter(r=>r.level==='all');
const high=main.filter(r=>[20,22].includes(r.level)&&protectedIds.includes(r.id));
const priority=main.filter(r=>r.level!=='all'&&extreme(r));
const misses=classList.filter(r=>!target(r));
const mixedMisses=mixed.filter(r=>r.level==='all'&&!target(r));
const independent=rows('holdout','groups');
const six=n=>score(group(groups,'contact6-legacy17',n));
assert.equal(balanced.length,26*2*6);
assert.ok(balanced.every(row=>row.games===50));
assert.ok(!all.acceptedEnemyKick&&!all.motorHeadingDeltaByEnemy&&!all.bodyOnlyFailures);
assert.ok(high.length===10&&high.filter(r=>r.id===pure).every(r=>r.armorTicks===r.ticks));
const results=main.map(r=>{
  const prev=find(baseline,r.id,r.level),pre=find(post,r.id,r.level);
  const h=find(mixed,r.id,r.level);
  assert.equal(prev.games,r.games);
  return {id:r.id,level:r.level,games:r.games,v392:prev.winPct,postS3:pre.winPct,v393:r.winPct,
    deltaS4:change(r.winPct,pre.winPct),delta:change(r.winPct,prev.winPct),lo95:r.lo95,hi95:r.hi95,
    holdout392:find(refMixed,r.id,r.level).winPct,holdout393:h.winPct,hGames:h.games,hLo95:h.lo95,hHi95:h.hi95};
});
csv('before-after.csv',results);
csv('growth-delta.csv',growth.map(r=>{
  const prev=find(refGrowth,r.id,r.level);
  return {id:r.id,level:r.level,games:r.games,v392:prev.winPct,v393:r.winPct,
    delta:change(r.winPct,prev.winPct),lo95:r.lo95,hi95:r.hi95};
}));
const grid=prefix.map(r=>{
  const {id,level,games}=r;
  const matches=[r,...[seed,build,mixed].map(a=>find(a,id,level))];
  assert.ok(matches.every(x=>x.games===100&&x.games===games));
  const [a,b,c,d]=matches.map(score);
  return {id,level,games,oldOld:a,newOld:b,oldNew:c,newNew:d,seedOld:change(b,a),seedNew:change(d,c),
    buildOld:change(c,a),buildNew:change(d,b),interaction:r2(d-b-c+a),
    ...Object.fromEntries(matches.flatMap((v,j)=>[['lo95_'+j,v.lo95],['hi95_'+j,v.hi95]]))};
});
assert.equal(grid.length,130);
csv('factorial.csv',grid);
const games=rows('final','matchups'),prior=rows(old+'final','matchups');
const matchups=games.flatMap((r,i)=>{
  const q=prior[i];
  for(const k of ['classA','classB','level','games'])assert.equal(r[k],q[k]);
  if(r.classA===r.classB)return [];
  const {classA:x,classB:y,level,games:n}=r;
  return ['A','B'].map(side=>{
    const a=side==='A',id=a?x:y,other=a?y:x;
    const win=a?r.A_winPct:100-r.A_winPct,prev=a?q.A_winPct:100-q.A_winPct;
    return {id,other,level,games:n,v392:prev,v393:win,delta:change(win,prev),
      lo95:r2(a?r.lo95:100-r.hi95),hi95:r2(a?r.hi95:100-r.lo95),ko:r.ko,
      forPerGame:r2(r['damage'+side]/n),againstPerGame:r2(r[a?'damageB':'damageA']/n),
      armorHits:r['incomingHitCount'+side],armorDamage:r['armorDamage'+side],rejectedEnemyKick:r['rejectedEnemyKick'+side],
      denied:r['deniedControl'+side],deniedGrab:r['deniedGrab'+side],deniedGravity:r['deniedGravity'+side],
      deniedSlow:r['deniedSlow'+side],deniedSpace:r['deniedSpace'+side],deniedFreeze:r['deniedFreeze'+side]};
  });
});
const pairs=matchups.filter(r=>contact.includes(r.id)&&!r.other.startsWith('sig_'));
const vs17=(level,field)=>r2(pairs.filter(r=>r.level===level).reduce((s,r)=>s+r[field],0)/102);
assert.ok(Math.abs(vs17(20,'v393')-six(20))<.02);
csv('opponents.csv',matchups);
const armor=high.map(r=>({
  id:r.id,level:r.level,games:r.games,armoredGames:r.armoredGames,armorStarts:r.armorStarts,armorEnds:r.armorEnds,eventStarts:r.armorEventStarts,eventEnds:r.armorEventEnds,unmatched:r.armorWithoutAction,expired:r.armorExpired,cutShort:r.armorCutShort,
  secPerGame:r.armorSec,pct:r.armorPct,peakTicks:r.peakArmorTicks,pathPerSec:r2(60*r.armorPathLength/r.armorTicks),
  armorWalls:r.armorWalls,cornerTicks:r.armorCornerTicks,contacts:r.armorCollisions,
  dual:r.armorDual,energyPerContact:r2(r.armorEnergy/r.armorCollisions),peakEnergy:r.peakEnergy,
  incomingHitCount:r.incomingHitCount,armorDamage:r.armorDamage,bodyDamage:r.armorBodyDamage,
  armorKillGames:r.armorKillGames,multiHitTicks:r.armorMultiTick,acceptedEnemyKick:r.acceptedEnemyKick,
  rejectedEnemyKick:r.rejectedEnemyKick,deniedControl:r.deniedControl,motorHeadingDeltaByEnemy:r.motorHeadingDeltaByEnemy,
  attempts:r.attempts,pays:r.pays,paidPct:r.actionHitPct,contactDamage:r.impactDamage,
  warnings:r.ultimateWarnings,casts:r.ultimates,paidCasts:r.ultimateHitCasts,miss:r.ultimateMiss,unspent:r.waits
}));
csv('armor.csv',armor);

const audit=matrix('audit1');
assert.equal(audit.matrixSHA256,matrix('audit4').matrixSHA256);
assert.equal(read('audit1/matchups.csv'),read('audit4/matchups.csv'));
assert.ok(rows('audit1','matchups').every(r=>r.timelineHash?.length===64));
const print=(heads,body)=>['|'+heads.join('|')+'|','|'+heads.map(()=>'---').join('|')+'|',
  ...body.map(row=>'|'+row.join('|')+'|')].join('\n');
const out=[];
const push=x=>out.push(x);
const total=suites.slice(1).reduce((s,k)=>s+setup[k].games,0);
const pureHi=high.filter(r=>r.id===pure);
const verdict=(ok)=>ok?'PASS':'FAIL';
const readable=n=>n.toLocaleString('en-US');
const deltas=(a,b)=>score(a)+' → '+score(b)+' ('+signed(b.winPct-a.winPct)+'%p)';
push('# S5 · 26종 서버 전투 검증');
push('주 표본은 이전과 동일한 351쌍 × 양쪽 배치 × 5레벨 × 8시드다. S3 후 '+readable(setup['post-s3'].games)+
  '전과 S4 후 '+readable(total)+'전을 구분했다. S4 후 표본 중 주 '+readable(m.games)+'전만 대표 승률에 사용했다. 동종 제외 직업당 레벨별 400전, 전체 2,000전이다. 대칭 대진에서 양쪽 승률 평균은 50%로 고정된다.');
const outstanding=misses.length||mixedMisses.length||!pureHi.every(target)||six(20)<40||six(22)<40;
push('## 판정'+(outstanding?' · NOT READY':''));
if(outstanding)push('검사 실행은 끝났지만 아래 목표 미달 항목이 남았다. 특정 경로가 항상 강하다고 판단하기 전 시드와 선택 경로를 교차 검증해야 한다.');
push('- **'+verdict(pureHi.every(target))+'** 기본볼 Lv.20·22의 40–60% 목표. '+pureHi.map(name).join(', ')+'.\n'+
  '- **'+verdict(!misses.length)+'** 직업 전체 40–60% 구간에 '+(26-misses.length)+'/26종. 구간 밖은 '+(misses.map(name).join(', ')||'없음')+'.\n'+
  '- **'+verdict(six(20)>=40&&six(22)>=40)+'** 충돌형 6종 대 기존 17종. '+[20,22].map(n=>'Lv.'+n+' '+vs17(n,'v392')+'% → '+six(n)+'%').join(', ')+'. 각 1,632전, 목표 40% 근처. 아래에서 4종만의 변화와 분리했다.\n'+
  '- 35% 미만/65% 초과 직업·레벨 '+priority.length+'건은 우선 조사 대상이다. '+(priority.map(name).join(', ')||'해당 없음')+'.');
push('독립 혼합 2시드에서는 직업당 500전 중 '+(26-mixedMisses.length)+'/26종이 40–60%에 들었다. 구간을 벗어난 직업의 v3.9.2 → v3.9.3 승률은 '+(mixedMisses.map(r=>names[r.id]+' '+deltas(find(refMixed,r.id),r)).join(', ')||'해당 없음')+'이다. 기본볼 Lv.20/22는 '+[20,22].map(n=>score(find(mixed,pure,n))).join(' / ')+'%, 충돌형 6종 대 기존 17종은 '+[20,22].map(n=>score(group(independent,'contact6-legacy17',n))).join(' / ')+'%다. 각 레벨에서 직업당 100전, 해당 교차 대전은 408전이다.');
push('## 동일 상대·시드·빌드 비교');
push('단위는 승률 %이고 괄호 안은 v3.9.2 대비 %p다. [직업 전체와 레벨별 원표](before-after.csv)에 S3 직후, S4 직후, 독립 표본까지 병기했다. [상대별 비교](opponents.csv)는 동종 제외 좌우 각 8전, [원본 대진](final/matchups.csv)은 동종 및 좌우 승 수를 포함한다. Wilson 95%는 개별 경기 독립을 가정한 참고 범위다. 같은 시드의 좌우 반전과 여러 조합의 반복 사용 때문에 차이의 유의성을 보장하지 않는다.');
push(print(['직업',...levels.map(n=>'Lv.'+n),'전체','95%','독립'],roster.map(id=>{
  const x=find(main,id);
  return [names[id],...[...levels,'all'].map(n=>{
    const v=find(main,id,n);
    return score(v)+' ('+signed(v.winPct-find(baseline,id,n).winPct)+')';
  }),r2(x.lo95)+'–'+r2(x.hi95),score(find(mixed,id))];
})));
push('### 집단별 승률');
const groupKeys={'normal':'일반','hidden':'히든','hidden-normal':'히든 대 일반','legacy17':'기존 17종','contact6':'충돌형 6종',
  'contact6-legacy17':'충돌형 대 기존','armor4-legacy17':'조건부 4종 대 기존','new3':'3.9.2 추가 3종'};
push(print(['표본',...levels,'전체','참여 수'],Object.entries(groupKeys).map(([key,title])=>[
  title,...[...levels,'all'].map(n=>score(group(groups,key,n))),readable(group(groups,key).games)])));
push('집단 내부 이종 대진은 양측을 모두 집계한다. ‘대’로 표시한 줄은 해당 집단끼리의 교차전만 포함한다. 충돌형은 난투·일격·태극·레일·풍선·투신, 조건부 아머는 앞의 네 종이다. 전체 집계 원표는 [groups.csv](final/groups.csv)에서 확인할 수 있다.');
const againstLegacy=(ids,n,source)=>{
  const battle=matchups.filter(r=>ids.includes(r.id)&&!r.other.startsWith('sig_')&&r.level===n);
  return r2(battle.reduce((s,r)=>s+r[source],0)/battle.length);
};
push(print(['기존 17종 상대','Lv.20 전','Lv.20 후','Lv.22 전','Lv.22 후'],
  [contact,contact.slice(0,4),...[...contact,pure].map(id=>[id])].map(ids=>[
    ids.length===1?names[ids[0]]:ids.length+'종',...[20,22].flatMap(n=>['v392','v393'].map(field=>againstLegacy(ids,n,field)))])));
push('위 표는 각 레벨에서 기존 17종을 상대하는 직업당 272전이다. [전체 상대별 원자료](opponents.csv)에는 각 직업의 25개 이종 상성과 주고받은 피해 평균도 포함했다.');
push('### 성장과 선택별 대조');
push('Lv.18·19는 이전과 같은 2시드, 직업당 각 100전이다. [성장 변화](growth-delta.csv)에 전체 26종을 기록했다. Lv.20·22는 별도 6시드에서 각성 A/B × 초월 A/B/C를 균등 분배했다. [세부 조합](balanced/builds.csv)의 combo는 각 직업·레벨·조합당 50전이다. 아래 A/B/C는 각성 두 종류를 합친 각 100전이다. 앞선 카드 경로도 달라지므로 초월 하나의 인과 효과로 해석하지 않는다.');
push(print(['직업','18 전후','19 전후','20 A/B/C','22 A/B/C'],roster.map(id=>[names[id],
  ...[18,19].map(n=>deltas(find(refGrowth,id,n),find(growth,id,n))),
  ...[20,22].map(n=>'abc'.split('').map(p=>balanced.filter(r=>r.id===id&&r.level===n&&r.pick.endsWith(p)).reduce((s,r)=>s+r.wins,0)).join(' / '))])));
push('### 기본·황금회전·흡혈의 경로 차이');
const new3=[pure,'sig_golden_spin','sig_vampire'];
const chosen=rows('balanced','builds').filter(r=>r.group==='ultimate'&&new3.includes(r.id));
assert.ok(chosen.length===18&&chosen.every(r=>r.games===100));
push(print(['직업','레벨','초월','승률 %','본체 피해/전','기술 피해/전','철구 적중 %','송곳니 적중 %','흡혈량/전'],
  chosen.map(r=>[names[r.id],r.level,r.pick.toUpperCase(),score(r),r2(r.bodyPerGame),r2(r.skillPerGame),
    r2(r.steelPct),r2(r.fangPct),r2(r.healedPerGame)])));
push('철구와 송곳니는 각각 발사와 예고를 분모로 하고 실제 양의 피해를 적중으로 센다. 흡혈은 해당 타격의 실피해에 한정된 회복량이다. 기본볼은 기술 피해가 없어야 한다.');
push('### 시드와 빌드의 분리');
push('기존 시드 390001–2와 새 시드 592201–2를 각각 기존 카드 2경로와 12종 순환 혼합 경로에 교차 배정했다. 직업·레벨·조건당 100전이다. [factorial.csv](factorial.csv)는 기존/기존, 새/기존, 기존/새, 새/새 순으로 네 승률과 신뢰구간, 조건별 변화 및 상호작용을 담는다. 기존/기존은 주 표본 첫 2시드를 재사용했다. 이 부분 표본의 초월은 A·B뿐이다. 따라서 빌드 영향은 경로와 C 노출까지 포함한다.');
const facets=grid.filter(r=>[pure,...contact,'sig_golden_spin','sig_vampire'].includes(r.id)&&r.level>=20);
push(print(['직업','레벨','기존×기존','새×기존','기존×새','새×새','시드 Δ 기존/새 경로','빌드 Δ 기존/새 시드'],
  facets.map(r=>[names[r.id],r.level,r.oldOld,r.newOld,r.oldNew,r.newNew,r.seedOld+' / '+r.seedNew,r.buildOld+' / '+r.buildNew])));
const largest=(a,b)=>[...grid].sort((x,y)=>Math.max(Math.abs(y[a]),Math.abs(y[b]))-Math.max(Math.abs(x[a]),Math.abs(x[b])))[0];
const effect=(a,b)=>{const r=largest(a,b);return names[r.id]+' Lv.'+r.level+'에서 '+signed(r[a])+' / '+signed(r[b])+'%p';};
push('최대 시드 편차는 '+effect('seedOld','seedNew')+', 최대 빌드 편차는 '+effect('buildOld','buildNew')+'다. 주 8시드와 독립 2시드의 차이만으로 계수를 정하지 않는다. 히든은 일반과 같은 상대 분포로 비교했다. 실제 수업 중의 출현 빈도는 반영하지 않았다.');
push('## 전투 품질');
push(print(['표본','경기','KO %','평균 초','중앙 초','첫 충돌 초','유효 충돌/전','KO 평균 초','1초 내 단독 KO','접촉 전 KO','최대 틱 이벤트'],suites.map(k=>{
  const v=setup[k],g=group(rows(k,'groups'),'all');
  return ['['+k+']('+k+'/matrix.json)',readable(v.games),r2(v.koPct),r2(v.meanSec),r2(v.medianSec),r2(g.firstSec),r2(g.contactsPerGame),r2(g.meanKOSec),v.earlyKO,v.preContactKO,v.maxEvents];
})));
push('주 표본 KO '+before.koPct+'% → '+m.koPct+'%, 평균 '+r2(before.meanSec)+'초 → '+r2(m.meanSec)+'초. 실제 접촉은 impact.last가 증가한 틱으로 집계했다. 첫 접촉 시간에서 무접촉 '+(all.noContact/2)+'전을 제외했다. 접촉 간격 8초 이상인 경기는 '+r2(all.gap8Pct)+'%다. 양측 합산 경기당 벽꿍은 '+r2(all.wallHits/m.games)+'회, 누적 회복량은 '+r2(all.totalHeal)+', 버닝 중 피해는 '+r2(all.burnDamage)+'다. [공격 종류별 피해](final/damage.csv)와 [직업별 합계](final/summary.csv)에 본체·기술 피해, KO·사망, 회복, 초월 예고·시전·유효 적중, 상태 피해 및 오브젝트 최고치를 기록했다.');

push('### 물리와 조건부 공격');
push(print(['직업','레벨','보호 초/전','보호 %','시작','피격','피해','적 킥 거절','양쪽 아머 접촉','벽','보호 중 사망'],
  armor.map(r=>[names[r.id],r.level,r2(r.secPerGame),r2(r.pct),r.armorStarts,r.incomingHitCount,r2(r.armorDamage),r.rejectedEnemyKick,r.dual,r.armorWalls,r.armorKillGames])));
push('동종을 포함한 주 표본에서 아머 중 적 킥 수용 '+all.acceptedEnemyKick+'건, 단독 보호 상태의 적 충돌에 의한 구동 방향 변화량 합계 '+all.motorHeadingDeltaByEnemy+' rad다. 게임 시작 시 이미 켜진 기본볼을 포함해 보호 시작과 종료를 공격 ID와 시각으로 대조했다. '+all.armorStarts+'건 시작, '+all.armorEnds+'건 종료, 중복·누락 0건이다. 조건부 방호 이벤트도 시작 '+all.armorEventStarts+'건과 종료 '+all.armorEventEnds+'건을 대조했다. 실제 기술 동작 ID와 연결되지 않은 방호는 '+all.armorWithoutAction+'건이다. 양쪽 보호 대칭 충돌 '+all.armorDual/2+'건은 방향 유지 대상에서 제외했다. 보호 중 같은 틱 다중 피격 '+all.armorMultiTick+'건, 모서리 2단위 이내 '+all.armorCornerTicks+'틱이다. [방호 관측](armor.csv)에는 레벨별 이동 거리/초, 본체 피해, 충돌 에너지, 최대 방호 틱, 유효 공격도 수록했다. 거절은 적의 이동 제어 시도마다 세므로 고유 공격 수보다 클 수 있다.');
push(print(['직업','레벨','조건 시도','실적중','실적중 %','예고','초월 시전','시전 중 적중','직접 피해 없는 시전','경기 끝 미사용'],
  armor.filter(r=>r.id!==pure).map(r=>[names[r.id],r.level,r.attempts,r.pays,r2(r.paidPct),r.warnings,r.casts,r.paidCasts,r.miss,r.unspent])));
push('조건 시도는 난투 연타 시작, 일격 직격, 태극 반환, 레일 실제 발사의 고유 공격 ID 수다. 해당 직접 공격으로 1회 이상 양의 피해가 발생하면 실적중이다. 초월은 시전 간격마다 Lv.20 abilityId가 명시된 양의 피해를 한 번 집계했다. 직접 피해 태그가 없는 강화나 회복 전용 효과, 종료 직전 후속타가 끊긴 경우를 자동으로 결함으로 분류하지 않는다. 기본볼의 능동 스킬·영역·기술 피해 위반은 '+all.bodyOnlyFailures+'건이다.');
const control=matchups.filter(r=>r.id===pure&&r.level>=20&&['frost','gravity','muhahan','hourglass','sig_warlord'].includes(r.other));
push(print(['상대','레벨','아머 피격','적 피해','넉백 거절','기타 제어 차단','잡기 거절'],control.map(r=>[
  names[r.other],r.level,r.armorHits,r2(r.armorDamage),r.rejectedEnemyKick,r.denied,r.deniedGrab])));
push('전체 방호 중 둔화 '+all.deniedSlow+'건, 중력 '+all.deniedGravity+'건, 공간 '+all.deniedSpace+'건, 잡기 '+all.deniedGrab+'건, 시간정지 '+all.deniedFreeze+'건의 거부가 관측됐다. 모래시계볼의 잔상 공격을 시간정지로 간주하지 않았다. 대전표의 제어 차단은 경직과 반동 거절도 포함한다. 해당 계열의 모든 행동이 제어 태그를 갖는 것은 아니다. [상대별 표](opponents.csv)에 실제 피해와 제어 종류를 분리했다. 권위 엔진의 매 틱에서 체력 범위·유한 좌표·전장 경계·이벤트 상한·2,400틱 초과를 검사했다. 완료 표본에서 위반 0건이다.');
if(outstanding){
  const weak=contact.map(id=>find(main,id,20)).sort((a,b)=>a.winPct-b.winPct).slice(0,3);
  push('### 미달 항목의 후속 검증');
  push('Lv.20 충돌형 중 상대 승률이 낮은 세 직업은 '+weak.map(name).join(', ')+'다. 후속 실험에서는 상대별 최초 접촉 전 피격과 기술 성립 후 남은 체력을 분리하고, 동일한 카드에서 시드만 늘려 재검증한다. 태극은 저장 후 두 번째 접촉 기회, 레일은 발사 후 실제 충각, 일격은 정면 조건과 첫 벽 몫으로 각각 분리한다. 기존 17종은 위 조사 대상 구간에서만 실제 발동 및 피해를 다시 대조한다. 독립 표본에서 확인한 흡혈의 회복형·공격형 편차와 소환의 실제 소환수 접촉·기술 소진 차이도 같은 상대·시드에서 경로만 바꿔 분리해야 한다.');
}
push('### 재현과 한계');
push('워커 수 1과 4에서 각각 '+audit.games+'전의 좌우 반전 표본을 동일 조건으로 재실행했다. [1워커](audit1/matchups.csv)와 [4워커](audit4/matchups.csv)의 순서별 이벤트·방호 기록·최종 결과·위치·HP 해시 및 대진표가 모두 동일했다. 종합 SHA-256은 '+audit.matrixSHA256+'이다. 전 경기의 로그를 저장한 결과로 확대 해석하지 않는다.');
push('S3 종료본 a3c542c에서 post-s3를 실행하고 S4 종료본 189910e에서 나머지를 실행한다. 측정기는 S5 버전을 사용한다. 각 디렉터리의 matrix.json에 전체 시드 목록, 빌드 패턴, 직업 순서, 측정 시간과 버전을 기록했다. patterns의 순번을 0부터 매겨 기존 빌드와 균등 표본의 각성은 짝수 B·홀수 A, 혼합 빌드는 반대로 배정했다. 상대 직업은 세 칸 뒤 패턴이며 좌우 전환 시 선택을 유지한다. 혼합·균등 표본은 쌍의 순번을 1부터 더해 순환한다.');
const cmd=(key,flags,workers)=>'node tools/roster-matrix-v393.mjs --workers '+workers+' --out docs/evidence-v3.9.3/balance/'+key+' '+flags;
const options='--seeds 1 --audit --only sig_pure_basic,sig_brawler,sig_one_punch,sig_taichi,sig_rail --against crimson,sig_vampire,sig_rail,sig_taichi,sig_warlord';
push(['~~~sh',...suites.map(k=>cmd(k,commands[k],setup[k].workers)),cmd('audit1',options,1),cmd('audit4',options,4),
  'node tools/roster-report-v393.mjs','~~~'].join('\n'));
save('README.md',out.join('\n\n'));
console.log(out.find(line=>line.startsWith('- **')));
console.log('S4 vs post-S3, Lv 3 9 16 20 22 all\n'+changes(post,main));

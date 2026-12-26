// node tools/report322.mjs [path to balance322 output]
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {SIGNATURE_CYCLES,SIGNATURE_ELEMENT_NAMES,signatureElement,signatureBonus} from '../packages/content/signature-elements.js';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
const root=process.argv[2]??'docs/evidence-v3.22.0/balance';
function read(name){
  const [cols,...rows]=readFileSync(root+'/'+name,'utf8').trim().split(/\r?\n/).map(s=>s.split(','));
  return rows.map(values=>{
    assert.equal(values.length,cols.length);
    return Object.fromEntries(cols.map((k,i)=>[k,values[i]!==''&&Number.isFinite(Number(values[i]))?Number(values[i]):values[i]]));
  });
}
function csv(name,rows){
  const keys=Object.keys(rows[0]);
  writeFileSync(root+'/'+name,[keys.join(','),...rows.map(row=>keys.map(k=>row[k]).join(','))].join('\n')+'\n');
}
const rows=read('results.csv');
const solo=rows.filter(r=>!r.c),duo=rows.filter(r=>r.c),goals=read('golden.csv');
assert.equal(solo.length,202*4*12);
assert.equal(duo.length,720);
assert.equal(goals.length,196);
const group=(list,f)=>Object.entries(Object.groupBy(list,f));
for(const games of [solo,duo,goals])for(const [,p]of group(games,r=>r.seed)){
  assert.equal(p.length,2);
  assert.deepEqual(p.map(x=>x.flip),[0,1]);
  for(const key of ['lane','a','b','c','d','level','cohort','black_white'])assert.equal(p[0][key],p[1][key]);
}
const element=signatureElement;
const name=id=>SIGNATURE_ELEMENT_NAMES[element(id)];
const line=id=>SIGNATURE_CYCLES.findIndex(x=>x.includes(element(id)))+1;
const fixed=x=>Number(x.toFixed(2));
const pct=(x,y)=>fixed(x*100/y);
const count=(r,fn)=>r.reduce((a,b)=>a+Number(fn(b)),0);
const med=r=>{
  r.sort((a,b)=>a-b);
  return fixed((r[(r.length-1)>>1]+r[r.length>>1])/120);
};
function summarize(list,attrs){
  const n=list.length,got=count(list,r=>r.on_win),was=count(list,r=>r.off_win);
  const gain=count(list,r=>r.on_win&&!r.off_win),loss=count(list,r=>r.off_win&&!r.on_win);
  const stats={...attrs,n,offWins:was,onWins:got,offPct:pct(was,n),onPct:pct(got,n),pp:pct(got-was,n),
    changed:gain+loss,changedPct:pct(gain+loss,n),gain,loss};
  for(const v of ['off','on']){
    const numeric=field=>count(list,r=>r[v+'_'+field]);
    const reason=why=>count(list,r=>r[v+'_reason']===why);
    const gotGoalOut=count(list,r=>r[v+'_out']>0);
    Object.assign(stats,{
      [v+'MeanSec']:fixed(numeric('tick')/(60*n)),
      [v+'MedianSec']:med(list.map(r=>r[v+'_tick'])),
      [v+'Ko']:reason('ko'),[v+'DoubleKo']:reason('decision_double_ko'),
      [v+'Time']:reason('decision_time'),[v+'GoldenWins']:reason('golden_goal'),
      [v+'GoldenPct']:pct(reason('golden_goal'),n),
      [v+'GoldenOutGames']:gotGoalOut,[v+'GoldenOutPct']:pct(gotGoalOut,n),
      [v+'Outs']:numeric('out'),[v+'1v2']:count(list,r=>r[v+'_short']>0),
      [v+'Comebacks']:numeric('comeback'),
      [v+'SkillSharePct']:!list[0].c?pct(numeric('skill'),numeric('body')+numeric('skill')):'',
      [v+'SkillHitsPerGame']:!list[0].c?fixed(numeric('skillHits')/n):''
    });
    assert.equal(reason('ko')+reason('decision_double_ko')+reason('decision_time')+reason('golden_goal'),n);
  }
  return stats;
}
const active=solo.filter(r=>r.cohort!=='excluded');
const excluded=solo.filter(r=>r.cohort==='excluded');
assert.equal(active.length,159*48);
assert.equal(excluded.length,43*48);
for(const r of solo)assert.equal(signatureBonus(element(r.a),element(r.b)),r.cohort==='excluded'?1:1.06);
for(const r of [...excluded,...goals,...duo.filter(r=>r.cohort==='neutral')]){
  for(const k of Object.keys(r).filter(k=>k.startsWith('on_')))assert.equal(r[k],r['off_'+k.slice(3)]);
}
const all=(list,label)=>summarize(list,{cohort:label});
function by(list,fn,extra){return group(list,fn).map(([key,r])=>summarize(r,extra(key,r[0])))}
const span=(ls,tag)=>[
  all(ls,tag),
  ...by(ls,r=>r.level,k=>({cohort:tag+'-'+k}))
];
const main=span(active,'live');
const duos=[all(duo,'duo'),...by(duo,r=>r.cohort,k=>({cohort:k})),
  all(duo.filter(r=>r.black_white),'bw'),all(duo.filter(r=>!r.black_white),'class')];
const group1=active.filter(r=>line(r.a)===1),group2=active.filter(r=>line(r.a)===2);
assert.equal(group1.length,79*48);assert.equal(group2.length,80*48);
const cycles=[...span(group1,'cycle1'),...span(group2,'cycle2')];
const cup=all(goals,'golden');
const add=all(solo.filter(r=>r.cohort==='added'),'added');
const control=all(excluded,'excluded');
const unchanged=all(solo.filter(r=>r.cohort==='kept'),'kept');
csv('summary.csv',[...main,...cycles,unchanged,add,control,cup,...duos]);
const display=(key,row)=>({attacker:key,element:name(row.a),target:name(row.b)});
const arms=by(active,r=>element(r.a),display);
const jobs=by(active,r=>r.a,display);
const levels=by(active,r=>r.level+'-'+element(r.a),display);
csv('by-element.csv',[...arms,...levels]);csv('by-class.csv',jobs);
const maps=by(solo,r=>r.a+'+'+r.b,(_,x)=>({cohort:x.cohort,attacker:x.a,defender:x.b}));
assert.equal(maps.length,202);
csv('by-pair.csv',maps);
assert.equal(jobs.length,40);
const sorted=jobs.slice().sort((a,b)=>a.offSkillSharePct-b.offSkillSharePct);
const shares=['하위','중하위','중상위','상위'].map((k,i)=>{
  const group=sorted.slice(10*i,10*i+10);
  const ids=new Set(group.map(r=>r.attacker));
  return summarize(active.filter(r=>ids.has(r.a)),{cohort:k});
});
csv('skill-share.csv',shares);
const attackClasses=jobs.filter(j=>j.onPct>60).sort((a,b)=>b.onPct-a.onPct);
const extremes=arms.slice().sort((a,b)=>a.onPct-b.onPct);
const low=extremes.at(0),high=extremes.at(-1);
const topPct=levels.slice().sort((a,b)=>b.onPct-a.onPct)[0];
const draw=by(duo,r=>r.seed,(seed,x)=>({seed,tag:x.cohort,bw:x.black_white,a:x.a,b:x.b,c:x.c,d:x.d}));
assert.equal(draw.length,360);
csv('duo-lineups.csv',draw);
const flips=count(draw,r=>r.changed!==0);
const full=count(draw,r=>r.changed===2);
function table(header,data){
  return [header,header.map(()=> '---'),...data].map(r=>'| '+r.join(' | ')+' |').join('\n');
}
function totals(data){
  return table(['범위','조건당 경기','무보정 승률','적용 승률','차이(%p)','변동','패→승','승→패','시간 중앙값(초)'],
    data.map(r=>[r.cohort,r.n,r.offPct+'%',r.onPct+'%',r.pp,r.changed,r.gain,r.loss,r.offMedianSec+' → '+r.onMedianSec]));
}
function detail(data){
  return table(['공격 → 방어','표본','무보정 승률','적용 승률','차이(%p)','무보정 기술 피해 비중','적용 기술 피해 비중'],
    data.map(r=>[r.element+' → '+r.target,r.n,r.offPct+'%',r.onPct+'%',r.pp,r.offSkillSharePct+'%',r.onSkillSharePct+'%']));
}
const labels={duo:'전체',sweep:'두 적 모두에게 유리',one:'한 관계만 유리',offset:'양 팀의 유리한 관계 수가 같음',neutral:'전원 무속성',twins:'아군 동일 공',varied:'혼합',bw:'개인반 흑백전',class:'듀오반'};
const duotable=table(['범위','조건당 경기','변동','변동률','1대2 진입','3골 탈락 경기','시간 중앙값(초)'],
  duos.map(r=>[labels[r.cohort],r.n,r.changed,r.changedPct+'%',r.off1v2+' → '+r.on1v2,
    r.offGoldenOutGames+' → '+r.onGoldenOutGames,r.offMedianSec+' → '+r.onMedianSec]));
const total=main[0],d=duos[0];
console.table([...main,...cycles,...duos,...arms,cup].map(({cohort,element,n,onPct,offPct,pp,onSkillSharePct,onMedianSec,onGoldenWins,onGoldenOutGames})=>({cohort:cohort??element,n,onPct,offPct,pp,onSkillSharePct,onMedianSec,onGoldenWins,onGoldenOutGames})));
const report=`# v3.22.0 속성 보정 대전 기록

[조건별 집계](summary.csv) · [속성별](by-element.csv) · [공격 공별](by-class.csv) · [개인 대진별](by-pair.csv) · [듀오 대진별](duo-lineups.csv) · [원시 로그](results.csv) · [3골 대조군](golden.csv)

## 판정 비교

개인전에서 화살표를 내보내는 쪽이 ${total.offWins}/${total.n}승에서 ${total.onWins}/${total.n}승으로 바뀌었다. 유리한 쪽 평균 승률은 ${total.onPct}%로 53~58% 관찰 목표${total.onPct>=53&&total.onPct<=58?' 안이다':' 밖이다'}. 이는 대진별 가중치를 같게 한 실험이며 교실에서의 승률을 예측하지 않는다. 아래 표에서 live는 최종 배정의 유효 상성 전체, 숫자는 표시 레벨이다.

${totals(main)}

${totals([cycles[0],cycles[5],unchanged,add,control])}

- cycle1은 불로 시작하는 79쌍, cycle2는 빛으로 시작하는 80쌍이다. 좌우를 바꿔도 같은 공을 승률의 기준으로 삼았다.
- 초기 제안의 194쌍에서 151쌍을 유지했다(kept). 슬롯·고무해적·탄성·재판을 무속성으로, 레일을 기계로 확정하면서 기존 43쌍은 상성이 사라졌다(excluded). 이 중립 대조군 ${control.n}경기에서는 승자·틱·종료 사유·공격 측 실피해 분해값이 두 조건에서 모두 같았다. 여기서는 원안에서 유리했을 공을 기준으로 승률을 적었고 전체 유효 상성 승률에서 제외했다.
- 시공 4종 → 레일, 레일 → 바람 4종을 추가했다(added). 유지 151쌍에 더한 159쌍만 유효 상성 집계에 쓴다. 원안의 194쌍과 새 8쌍을 합쳐 조건당 202×4레벨×6시드×2자리 = 9,696경기다.
- 유효 상성의 적용 후 결과는 KO ${total.onKo}, 동시 KO ${total.onDoubleKo}, 시간 판정 ${total.onTime}, 3골 ${total.onGoldenWins}건이다. 무속성인 골든볼은 유효 상성이 없어 별도로 Lv.20에서 상대 49종과 2개 시드, 좌우 반전으로 대조했다. 3골 승리는 각각 ${cup.offGoldenWins}/${cup.n}와 ${cup.onGoldenWins}/${cup.n}(${cup.onGoldenPct}%)이고 보정 전후 승자가 ${cup.changed}경기에서 바뀌었다.

## 속성별 차이

${detail(arms)}

기술 비중은 화살표를 내보내는 공의 최종 적 HP 차감량에서 기술분을 합계 기준으로 나눈 값이다. 몸통과 기술이 섞인 한 타격은 요청 피해 중 추가 직격분의 비율로 배분했다. 몸통 이외 피해에는 설치물·지속 피해·벽 후속 피해도 들어갈 수 있다. 이 추정치는 공의 전투 양상을 구별하는 진단값이다. 실제 전투와 정산 코드는 바꾸지 않았다.

최고·최저 두 그룹은 ${high.element}→${high.target}(${high.n}경기, ${high.offPct} → ${high.onPct}%)와 ${low.element}→${low.target}(${low.n}경기, ${low.offPct} → ${low.onPct}%)다. 둘의 차이는 무보정에서 ${fixed(high.offPct-low.offPct)}%p, 적용 후 ${fixed(high.onPct-low.onPct)}%p다. 레벨과 관계까지 나누면 최고치는 Lv.${topPct.attacker.split('-')[0]} ${topPct.element}→${topPct.target}(${topPct.n}경기, ${topPct.offPct} → ${topPct.onPct}%)였다. 우열이 이미 있는 대진과 보정으로 벌어진 차이를 구분해서 봐야 한다.

### 공별·기술별 검토

유리한 대진의 적용 후 승률이 60%를 넘은 공은 ${attackClasses.length}종이다. 아래 표는 유리한 상대만 포함하며, 공 전체의 평균 승률이 아니다. 타수는 실제 HP를 줄인 타격 중 기술 성분이 섞인 것을 세었다.

${table(['공','상대 속성','경기','무보정 승률','적용 승률','차이(%p)','기술 피해 비중(%)','경기당 기술 타수'],
attackClasses.map(j=>[SIGNATURE_CLASSES[j.attacker].n[0],j.target,j.n,j.offPct+'%',j.onPct+'%',j.pp,j.offSkillSharePct+' → '+j.onSkillSharePct,j.offSkillHitsPerGame+' → '+j.onSkillHitsPerGame]))}

무보정 기술 피해 비중이 낮은 공부터 10종씩 나눴다. [각 구간](skill-share.csv)은 공당 유리한 상대 수에 따라 경기 수가 다르다. 승률 변화의 차이는 조합·발동 기회·체력 임계값 등도 함께 반영한다.

${table(['기술 비중 순위','경기','무보정 기술 비중','적용 기술 비중','무보정 승률','적용 승률','차이(%p)'],
shares.map(s=>[s.cohort,s.n,s.offSkillSharePct+'%',s.onSkillSharePct+'%',s.offPct+'%',s.onPct+'%',s.pp]))}

## 듀오

${duotable}

- 360개 서로 다른 대진에서 좌우를 한 번씩 바꾸고, 같은 자리와 빌드끼리 비교한 ${d.n}건 중 ${d.changed}건(${d.changedPct}%)에서 승리한 팀이 달라졌다. 대진 단위로는 ${flips}/360개(${pct(flips,360)}%)에서 한 자리 이상 바뀌었고 ${full}개는 양쪽 자리에서 모두 바뀌었다.
- 먼저 나열한 여섯 상황 그룹은 각 60대진이며 겹치지 않는다. 두 적 모두에게 유리는 첫 팀 두 공이 모두 적 두 공을 상대로 +6%를 받고 한 관계만 유리는 첫 팀의 한 공이 한 대상에게만 +6%를 받는다. 상쇄는 양 팀의 유리한 관계 수가 같다는 뜻이다. 일반 듀오반과 개인반 흑백 결선(duoParty=false) 행은 동일 경기들의 별도 분류다.
- 첫 한 명이 탈락해 실제로 1대2가 된 경기를 셌다. 이 중 혼자서 역전한 경기는 ${d.offComebacks} → ${d.onComebacks}건이다. 듀오에서 3골은 상대 공 하나를 탈락시킨다. 3골 탈락이 한 번이라도 있던 경기 비율은 ${d.offGoldenOutPct}% → ${d.onGoldenOutPct}%였다. 듀오의 최종 승패는 게임이 정한 팀 결과를 사용했다.

## 재현 방법

Node 24.24.0으로 저장소 루트에서 실행한다. 자동 테스트의 일부가 아닌 별도 장기 검사다.

\`\`\`sh
node tools/balance322.mjs docs/evidence-v3.22.0/balance 9
node tools/balance322.mjs docs/evidence-v3.22.0/balance 2 golden
node tools/report322.mjs docs/evidence-v3.22.0/balance
\`\`\`

- 원시 로그 한 줄이 같은 조건의 실제 전투 두 번을 나타낸다. off는 Node 로더로 시그니처 속성 배율만 1로 되돌리는 실험, on은 제품의 실제 판정이다. 다른 능력·체력·종료 기준은 동일하다. 승률 차이의 단위는 %p다. 두 조건 합산 21,224경기이며 준비 실행은 제외했다.
- a,b가 개인전 공격·방어 기준 공이다. 듀오는 a,b가 첫 팀, c,d가 둘째 팀이다. flip=1이면 두 편의 자리를 서로 바꾼다. win=1은 a 소속의 승리다. lane은 첫 번째 공의 증강 패턴 번호이며 각 다음 공은 한 패턴씩 순환한다. 개인전은 각 대진에서 여섯 패턴을 모두 검사한다. tick은 60분의 1초다. 종료는 최대 2,400틱, 승패는 랭킹 판정이다.
- 각 시드의 좌우 두 경기는 서로 독립 표본이 아니다. 유효 상성 대진당 한 레벨에서 단 12경기이므로 개별 공이나 한 상성의 승률에 맞춰 능력치를 바꾸지 않았다.
`;
writeFileSync(root+'/README.md',report);

// Rebuild after the six matrix commands in docs/evidence-v3.9.2/balance/README.md.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';

const root=process.argv[2]??'docs/evidence-v3.9.2/balance';
const prior=new URL('../docs/evidence-v3.9.1/balance/final/matchups.csv',import.meta.url);
const pure='sig_pure_basic',gold='sig_golden_spin',vamp='sig_vampire';
const added=[pure,gold,vamp],ids=Object.keys(SIGNATURE_CLASSES);
const name=id=>SIGNATURE_CLASSES[id]?.n[0]??id;
const fixed=n=>n===''?'—':n.toFixed(2);
const fmt=n=>n.toLocaleString('en-US');
const pc=r=>fixed(100*r.wins/r.games);
const ratio=r=>fmt(r.wins)+'/'+fmt(r.games)+' ('+pc(r)+'%)';
const sum=(arr,k)=>arr.reduce((n,r)=>n+r[k],0);
const read=f=>readFileSync(f,'utf8').trim();
function csv(f){
  const [header,...lines]=read(f).split(/\r?\n/),keys=header.split(',');
  return lines.map(line=>{
    const parts=line.split(',');
    assert.equal(parts.length,keys.length);
    return Object.fromEntries(parts.map((v,i)=>[keys[i],v!==''&&Number.isFinite(+v)?+v:v]));
  });
}
function suite(dir){
  const get=f=>join(root,dir,f);
  const m=JSON.parse(read(get('matrix.json')));
  const rows=csv(get('summary.csv')),groups=csv(get('groups.csv')),pairs=csv(get('matchups.csv'));
  const getOne=(xs,predicate)=>{
    const found=xs.filter(predicate);
    assert.equal(found.length,1);return found[0];
  };
  const group=(g,l='all')=>getOne(groups,r=>r.group===g&&r.level===l);
  const data=(id,l='all',g='distinct')=>getOne(rows,r=>r.group===g&&r.id===id&&r.level===l);
  assert.equal(m.version.abilityRevision,11);
  assert.equal(m.version.combatVersion,'3.9.2');
  assert.deepEqual([...m.roster].sort(),[...ids].sort());
  assert.equal(m.games,351*2*m.levels.length*m.seeds.length);
  assert.equal(m.games,sum(pairs,'games'));
  assert.equal(m.ko,sum(pairs,'ko'));
  assert.equal(m.noContact,sum(pairs,'noContact'));
  assert.equal(m.gap8,sum(pairs,'gap8'));
  assert.equal(m.ticks*2,group('all').ticks);
  assert.equal(m.games,group('all').wins);
  assert.equal(group('all').bodyOnlyFailures,0);
  const keys=new Set();
  for(const p of pairs){
    const k=[p.classA,p.classB,p.level].join(',');
    assert.ok(!keys.has(k));keys.add(k);
    const n=p.A_wins_left+p.A_wins_right;
    assert.ok(n>=0&&n<=p.games&&Math.abs(100*n/p.games-p.A_winPct)<.0001);
    assert.equal(p.games,m.seeds.length*2);
  }
  const expected={old:506,new:6,mirror:52,cross:69,'normal-hidden':160,'pure-23':23,'gold-25':25,'vamp-25':25,distinct:650,all:702};
  for(const l of [...m.levels,'all']){
    for(const [key,n] of Object.entries(expected)){
      const r=group(key,l);
      assert.equal(r.games,n*2*m.seeds.length*(l==='all'?m.levels.length:1));
      if(['old','new','mirror','distinct','all'].includes(key))assert.equal(r.games,2*r.wins);
    }
    for(const id of ids){
      let wins=0,games=0;
      for(const row of pairs){
        if((l!=='all'&&l!==row.level)||row.classA===row.classB)continue;
        if(id!==row.classA&&id!==row.classB)continue;
        const n=row.A_wins_left+row.A_wins_right;
        wins+=id===row.classA?n:row.games-n;games+=row.games;
      }
      assert.equal(data(id,l).wins,wins);
      assert.equal(data(id,l).games,games);
    }
  }
  const g=data(gold),v=data(vamp),p=data(pure);
  assert.ok(p.body>0&&p.skill===0&&p.ultimates===0&&p.ultimateWarnings===0);
  assert.ok(g.throws>g.steelHits&&g.steelHits>0&&g.spinBodyDamage>0);
  assert.ok(v.warnings>v.fangHits&&v.fangHits>0&&v.heals>0&&v.healing>0&&v.heals<=v.fangHits);
  assert.ok(group('all').maxObjects<=6&&group('all').maxFields<=3&&m.maxEvents<=1024);
  return {dir,m,rows,groups,pairs,data,group};
}
const main=suite('final'),hold=suite('holdout'),growth=suite('growth');
const mixed=JSON.parse(read(join(root,'growth-mixed','matrix.json')));
assert.equal(mixed.version.combatVersion,'3.9.2');
assert.deepEqual(mixed.only,added);
assert.deepEqual(mixed.levels,growth.m.levels);
assert.deepEqual(mixed.patterns,hold.m.patterns);
assert.equal(mixed.games,600);
const probe=csv(join(root,'growth-mixed','summary.csv')).filter(r=>r.group==='distinct'&&added.includes(r.id)&&r.level!=='all');
assert.equal(probe.length,6);
for(const row of probe)assert.equal(row.games,100);
function targeted(dir,size){
  const metadata=JSON.parse(read(join(root,dir,'matrix.json')));
  assert.deepEqual(metadata.only,added);
  assert.equal(metadata.games,75*2*5*size);
  assert.equal(metadata.version.combatVersion,'3.9.2');
  assert.deepEqual(metadata.levels,main.m.levels);
  assert.deepEqual(metadata.patterns,hold.m.patterns);
  const rows=csv(join(root,dir,'summary.csv')).filter(r=>r.group==='distinct'&&added.includes(r.id));
  assert.equal(rows.length,18);
  for(const row of rows)assert.equal(row.games,25*2*size*(row.level==='all'?5:1));
  const data=(id,l='all')=>rows.find(r=>r.id===id&&r.level===l);
  return {dir,m:metadata,rows,data};
}
const cross=targeted('crosscheck',6),extended=targeted('holdout-extended',8);
const base=csv(prior);
assert.deepEqual(main.m.levels,[3,9,16,20,22]);
assert.deepEqual(hold.m.levels,main.m.levels);
assert.deepEqual(growth.m.levels,[18,19]);
assert.equal(main.m.games,28080);
assert.ok(hold.m.holdout);
assert.equal(hold.m.games,7020);
assert.equal(growth.m.games,2808);
const runSeeds=[...extended.m.seeds,...cross.m.seeds,...mixed.seeds,...growth.m.seeds,...main.m.seeds,...hold.m.seeds];
assert.equal(new Set(runSeeds).size,runSeeds.length);
const runs=[main.m,hold.m,growth.m,mixed,cross.m,extended.m];
assert.ok(hold.m.patterns.every(k=>!main.m.patterns.includes(k)));
const readPair=p=>[p.classA,p.classB,p.level,p.A_wins_left,p.A_wins_right];
assert.deepEqual(
  main.pairs.filter(p=>!added.includes(p.classA)&&!added.includes(p.classB)).map(readPair),
  base.filter(p=>p.classA!=='sig_bomb'&&p.classB!=='sig_bomb').map(readPair)
);
function priorRecord(id){
  const r={wins:0,games:0};
  for(const p of base){
    if(p.classA===p.classB||(id!==p.classA&&id!==p.classB))continue;
    if(id!=='sig_bomb'&&(p.classA==='sig_bomb'||p.classB==='sig_bomb'))continue;
    const w=p.A_wins_left+p.A_wins_right;
    r.wins+=id===p.classA?w:p.games-w;r.games+=p.games;
  }
  return r;
}
for(const id of main.m.roster.slice(0,23)){
  const r=main.data(id,'all','old'),before=priorRecord(id);
  assert.equal(before.wins,r.wins);assert.equal(before.games,r.games);
}
function table(header,values){
  const row=items=>'| '+items.join(' | ')+' |';
  return [row(header),row(header.map((_,i)=>i?'---:':'---')),...values.map(row)].join('\n');
}
function sheet(file,rows){
  const head=Object.keys(rows[0]);
  writeFileSync(join(root,file),[head.join(','),...rows.map(r=>head.map(k=>r[k]).join(','))].join('\n')+'\n');
}
const groups=['cross','normal-hidden','pure-23','gold-25','vamp-25'];
const all=[main,growth,hold];
const levels=t=>t===growth?t.m.levels:['all',...t.m.levels];
const entries=all.flatMap(t=>levels(t).map(l=>({t,l,label:({final:'주',growth:'추가',holdout:'독립'})[t.dir]+' '+(l==='all'?'전체':l)})));
const pool=(t,k,l)=>t.rows.filter(r=>r.group===k&&r.level===l);
const range=(t,k,l)=>{
  const rows=pool(t,k,l).sort((a,b)=>a.winPct-b.winPct);
  const label=r=>name(r.id)+' '+pc(r);
  return label(rows[0])+'–'+label(rows.at(-1));
};
const checks=added.map(id=>[
  name(id),
  ...[main,hold].flatMap(t=>{
    const r=t.data(id),p=r.winPct;
    const issues=[];
    if(p<40||p>60)issues.push('전체');
    for(const l of [20,22])if(t.data(id,l).winPct<35)issues.push('Lv.'+l);
    return [pc(r),pc(t.data(id,20)),pc(t.data(id,22)),issues.length?'미달 '+issues.join('·'):'통과'];
  })
]);
const validation=[main,hold,cross,extended];
const sampleName=t=>({final:'주 8',holdout:'독립 2',crosscheck:'교차 6','holdout-extended':'확장 8'})[t.dir];
const tailsBySample=validation.flatMap(t=>added.map(id=>{
  const r=t.data(id);
  return [sampleName(t),name(id),ratio(r),...t.m.levels.map(l=>pc(t.data(id,l))),fixed(r.firstSec),
    fixed(r.steelPct),fixed(r.fangPct),fixed(r.healedPerGame)];
}));
const extremes=[],opponents=[];
for(const id of added)for(const other of ids){
  if(id===other)continue;
  const score=(t,l)=>{
    const p=t.pairs.find(p=>p.level===l&&[p.classA,p.classB].includes(id)&&[p.classA,p.classB].includes(other));
    const w=p.A_wins_left+p.A_wins_right;
    const attack=id===p.classA?p.damageA:p.damageB,defend=id===p.classA?p.damageB:p.damageA;
    return {wins:id===p.classA?w:p.games-w,games:p.games,attack,defend,gap8:p.gap8,noContact:p.noContact};
  };
  const summarize=t=>{
    const rows=t.m.levels.map(l=>score(t,l)),games=sum(rows,'games');
    return {games,wins:sum(rows,'wins'),paid:+(sum(rows,'attack')/games).toFixed(2),
      taken:+(sum(rows,'defend')/games).toFixed(2),gap8:sum(rows,'gap8'),noContact:sum(rows,'noContact')};
  };
  const a=summarize(main),b=summarize(hold);
  opponents.push({id,opponent:other,...a,holdWins:b.wins,holdGames:b.games,holdPaid:b.paid,holdTaken:b.taken});
  for(const l of main.m.levels){
    const a=score(main,l),b=score(hold,l);
    if(!a.wins||a.wins===a.games)extremes.push({id,opponent:other,level:l,wins:a.wins,games:a.games,holdWins:b.wins,holdGames:b.games});
  }
}
if(extremes.length)sheet('extremes.csv',extremes);
sheet('opponents.csv',opponents);
const repeated=extremes.filter(r=>r.wins*r.holdGames===r.games*r.holdWins);
const tails=added.flatMap(id=>{
  const rivals=opponents.filter(r=>r.id===id).sort((a,b)=>a.wins-b.wins);
  return [rivals[0],rivals.at(-1)].map(r=>[
    name(id),name(r.opponent),ratio(r),ratio({wins:r.holdWins,games:r.holdGames}),
    fixed(r.paid),fixed(r.taken),r.noContact,r.gap8
  ]);
});
const diagnostic=entries.flatMap(({t,l})=>added.map(id=>({sample:t.dir,...t.data(id,l)})));
sheet('skills.csv',diagnostic);
const count=t=>[t.dir,fmt(t.m.games),fixed(t.m.meanSec),fixed(t.m.medianSec),fixed(t.m.koPct),
  fixed(t.group('all').firstSec),t.m.noContact,fixed(t.group('all').gap8Pct),fixed(t.group('all').hpLeftPct)];
const arch=priorRecord('sig_bomb');
const mainIDs=main.m.roster;
const oldest=mainIDs.slice(0,23);
const md=`# G5 · 26종 대진과 성장 구간

서버 엔진에서 총 ${fmt(sum(runs,'games'))}경기를 실행했다. 여섯 표본의 시드는 서로 겹치지 않는다. 주·독립·성장·추가 재검사는 모수가 달라 승률을 각각 제시한다. 각 신규 공의 주 판정은 동종을 제외한 25종 상대 승률 40–60%, Lv.20·22 각각 35% 이상이다. 독립 표본도 따로 판정한다. 이 표는 승률 목표에 한정되며 출시 판정은 [통합 보고서](../README.md)를 따른다.

${table(['직업','주 전체 %','20','22','주 판정','독립 전체 %','20','22','독립 판정'],checks)}

- 주 표본은 무순서 351쌍 × 양쪽 배치 × Lv.3·9·16·20·22 × 8시드다. 기존 8개 선택 패턴과 시드 ${main.m.seeds.join(', ')}를 썼다. 상대는 선택 순서를 세 칸 밀었다. 배치만 바꿀 때 빌드는 유지했다.
- 독립 표본 시드는 ${hold.m.seeds.join(', ')} 두 개다. 선택 순서를 대진별로 옮기고 다른 혼합 패턴 12개와 각성 방향을 적용했다. 같은 시드가 주·독립 표본에 중복되지 않는다. 추가 Lv.18·19 시드로 ${growth.m.seeds.join(', ')} 두 개를 썼다. 이 두 레벨은 별도 표본으로 두고 전체 승률에 합산하지 않았다.
- [주 대진](final/matchups.csv) · [독립 대진](holdout/matchups.csv) · [추가 대진](growth/matchups.csv). 각 행은 양쪽 배치의 승수와 표본 수, Wilson 95% 구간을 담는다. 같은 시드를 여러 상대와 배치에 쓰므로 구간은 표본 크기를 가늠하는 참고치다.
- 신규 공 기준 개별 레벨 상성 중 한쪽이 전승한 행은 ${extremes.length}건이다. ${extremes.length?'[상성별 독립 대조](extremes.csv)에서 후속 실험 대상을 볼 수 있다.':''} 주 표본의 개별 대진·레벨당 16경기로 고정 상성이라고 단정하지 않는다.

## 독립 검증에서 드러난 차이

독립 2시드에서 흡혈볼이 69%로 목표를 초과해 신규 3종이 포함된 75쌍만 다시 실험했다. [교차 6시드](crosscheck/summary.csv)(${cross.m.seeds.join(', ')})에서 4,500경기, [확장 8시드](holdout-extended/summary.csv)(${extended.m.seeds.join(', ')})에서 6,000경기를 실행했다. 두 재검사는 독립 표본과 같은 혼합 선택 규칙을 썼다. 표본을 합쳐 최초 실패를 상쇄하지 않았다.

${table(['표본·시드 수','직업','승수/표본','Lv.3 %','9 %','16 %','20 %','22 %','첫 접촉 초','철구 적중 %','송곳니 적중 %','회복/경기'],tailsBySample)}

- **기본볼은 고레벨 목표 미달로 출시 보류.** 주 표본 Lv.16→20에서 경기 시간이 ${fixed(main.data(pure,16).meanSec)}→${fixed(main.data(pure,20).meanSec)}초로 짧아졌다. 몸통 피해는 타격당 ${fixed(main.data(pure,16).body/main.data(pure,16).bodyHits)}→${fixed(main.data(pure,20).body/main.data(pure,20).bodyHits)}점으로 늘었다. 경기당 유효 타격은 ${fixed(main.data(pure,16).bodyHits/main.data(pure,16).games)}→${fixed(main.data(pure,20).bodyHits/main.data(pure,20).games)}회로 줄어 실피해 합계가 ${fixed(main.data(pure,16).bodyPerGame)}→${fixed(main.data(pure,20).bodyPerGame)}점으로 감소했다. [기본 체급 상한과 후보 비교](../G2.md)와 [동일 조건의 질량·속도 재검사](pure-envelope.json)를 참조한다. 다른 공격을 추가하거나 반경·상한을 바꾸지 않았다.
- 황금회전볼은 주·독립·교차·확장 표본에서 전체 및 고레벨 목표를 만족했다. 주 표본 Lv.20·22의 승률은 60%를 넘으므로 레벨별 강세는 별도로 볼 필요가 있다.
- 흡혈볼은 독립 2시드에서 첫 접촉이 빨랐고 송곳니가 더 자주 적중했다. 주·교차·확장은 전체 40–60%에 들었으나 최초 독립 상한 초과와 시드 민감도는 남는다. 선택 패턴과 초반 위치가 함께 변해 단일 원인으로 확정할 수 없다.

## 집단별 승률

교차는 앞에 쓴 집단 기준이다. 내부 대진은 양쪽의 합산 승률이 항상 50%이므로 직업별 최저와 최고를 표시한다. 기본 대 23종에는 새 희귀 2종이 들어가지 않는다. 전체 열은 별도로 표시한 동종 포함 표 이외에는 모두 동종을 제외한다.

${table(['표본·Lv.','기존끼리 %','신규끼리 %','신규 대 기존 %','일반 대 히든 %','기본 대 23 %','황금 대 25 %','흡혈 대 25 %'],entries.map(({t,l,label})=>[label,range(t,'old',l),range(t,'new',l),...groups.map(g=>pc(t.group(g,l)))]))}

### 각성 이후와 초월 직전

추가 표본은 시드가 두 개라 대진표에서 뒤에 있는 신규 공이 기존 23종과 싸울 때 선택이 abc와 bca에 집중된다. [혼합 선택 재검사](growth-mixed/summary.csv)는 신규 3종과 연결된 75쌍만 추려 시드 ${mixed.seeds.join(', ')}와 별도 혼합 패턴 12개로 600경기를 더 돌렸다. 아래는 동종을 뺀 레벨별 100경기씩이다. 선택과 시드가 함께 달라지므로 개별 카드의 인과 효과로 해석하지 않는다.

${table(['직업','Lv.','추가 %','혼합 %','추가 몸통/경기','혼합 몸통/경기','추가 기술/경기','혼합 기술/경기','추가 회복/경기','혼합 회복/경기'],probe.map(r=>{
  const a=growth.data(r.id,r.level);
  return [name(r.id),r.level,pc(a),pc(r),...['bodyPerGame','skillPerGame','healedPerGame'].flatMap(k=>[fixed(a[k]),fixed(r[k])])];
}))}

### 직업별 비교

v3.9.1의 [기존 원시 대진](../../evidence-v3.9.1/balance/final/matchups.csv)에서 퇴역한 폭탄과 동종을 제외하고 기존 23종끼리 다시 집계했다. 동종까지 포함한 기존 276쌍 × 5레벨의 좌우별 승수 1,380행이 이번 [주 표본](final/matchups.csv)과 일치한다. 별도 해시 대조는 [기존 23종 회귀](parity-final.json)를 참조한다. v3.9.1 폭탄이 당시 다른 23종을 상대로 거둔 성적은 ${ratio(arch)}였다. 신규 기본볼의 같은 상대 성적은 ${ratio(main.group('pure-23'))}다. 여기에는 지난 버전 신규 6종과의 경기까지 포함되므로 v3.9.1에서 17종만 대상으로 한 교차 수치와 분모가 다르다.

${table(['직업','구 23 내부 %','현 23 내부 %','다른 집단 %','주 전체 승수/표본','독립 전체 승수/표본','동종 포함 출전 %'],mainIDs.map(id=>[name(id),oldest.includes(id)?pc(priorRecord(id)):'—',oldest.includes(id)?pc(main.data(id,'all','old')):'—',pc(main.data(id,'all','cross')),ratio(main.data(id)),ratio(hold.data(id)),pc(main.data(id,'all','all'))]))}

### 상성이 큰 대진

신규 공별로 동종을 제외하고 주 표본 5개 레벨에서 승률이 가장 낮은 상대와 높은 상대를 한 종씩 뽑았다. [상대별 결과](opponents.csv)는 동률을 포함한 75개 조합과 독립 표본의 같은 상대를 보여준다. 레벨 단위로 주·독립 모두 전승 또는 모두 전패한 경우는 ${repeated.length}건이다. 이 수치는 신규 공 입장에서 셌으므로 신규끼리의 대진은 양쪽에 들어간다.

${table(['신규','상대','주 승수/표본','독립 승수/표본','준 피해/경기','받은 피해/경기','무접촉','8초 공백'],tails)}

피해와 접촉은 주 표본 기준이다. 피해는 회복을 빼지 않은 실피해 합계로, 상대 최대 체력에 따라 같은 승리라도 달라진다. 무접촉은 몸통 충돌이 없었던 경기 수다. 8초 공백과 중복될 수 있다.

## 신규 3종의 주력 동작

[직업별·레벨별 지표](skills.csv)는 동종을 제외한다. 각 행에 원시 건수, 실제 종결 HP 비율, 몸통·기술 피해량, 접촉 및 비접촉, 초월 횟수, 영역 체류, 회복량을 함께 실었다. 피해는 서버 hit 사건의 표시 단위 합이며 차단된 0 피해는 유효 적중에 넣지 않았다.

${table(['표본·Lv.','기본 몸통 피해/경기','기본 기술 적중','황금 적중/투척','적중 %','철구 피해/경기','반사','적중당 충격','회전 몸통','황금 초월'],entries.map(({t,l,label})=>{
  const p=t.data(pure,l),g=t.data(gold,l);
  return [label,fixed(p.bodyPerGame),p.skillHits,g.steelHits+'/'+g.throws,fixed(g.steelPct),fixed(g.steelDamage/g.games),g.ricochets,fixed(g.steelImpulsePerHit),g.spinBodyHits,g.ultimates];
}))}

- 기본볼은 실제 몸통 피해만 있었다. 공격 기술·투사체·장판·영역·시전 경고·회복·고유 피해 ID가 발견되면 검사가 중단된다.
- 황금은 철구 개별 발사 기준이다. 두 발이 같은 공격 ID를 쓰더라도 각 궤적을 한 번씩 센다. 적중당 충격은 서버가 보고한 양의 피해 타격의 실제 밀림 성분 평균이며 접선 회전각과 구별한다. 회전 몸통 및 여운은 분리한다. 주 표본의 여운은 ${fmt(main.data(gold).spinEchoHits)}건이다.

${table(['표본·Lv.','송곳니 적중/예고','적중 %','송곳니 피해/경기','회복 건수','미회복 유효타','회복/경기','최대 누적 회복 %','흡혈 초월'],entries.map(({t,l,label})=>{
  const v=t.data(vamp,l);
  return [label,v.fangHits+'/'+v.warnings,fixed(v.fangPct),fixed(v.fangDamage/v.games),v.heals,v.unhealedHits,fixed(v.healedPerGame),fixed(v.maxMatchLeechPct),v.ultimates];
}))}

송곳니는 사거리 안에서 예고가 확정된 시점부터 기회로 센다. 흡혈은 실제 피해를 낸 공격 ID를 확인한 뒤 지급 사건의 회복량만 집계한다. 완전 차단이나 헛공격은 미회복 유효타에 포함하지 않는다. 최대 누적 회복 비율은 한 경기에서의 총 지급액을 최대 체력으로 나눈 값이다.

## 경기 시간과 부하

${table(['표본','경기 수','평균 초','중앙 초','KO %','첫 접촉 초','무접촉 경기','8초 공백 %','남은 HP %'],all.map(count))}

첫 접촉은 몸통이 한 번 이상 닿은 경기의 평균이다. 8초 공백에는 경기 시작부터 첫 접촉까지와 마지막 접촉부터 종료까지도 들어간다. 남은 HP는 출전한 두 공의 종료 시 HP 비율을 각각 평균했다.

${table(['표본','틱','틱 평균 µs','틱 p95 상한 µs','최대 사건/틱','투사체/필드 최대','워커','RSS MiB','힙 MiB','소요 초'],all.map(t=>{
  const m=t.m,r=t.group('all');
  return [t.dir,fmt(m.ticks),fixed(m.meanTickUs),m.p95TickUsUpper,m.maxEvents,r.maxObjects+'/'+r.maxFields,m.workers,fixed(m.peakRssMiB),fixed(m.maxWorkerHeapMiB),fixed(m.elapsedSeconds)];
}))}

사건 초과, 비정상 좌표·HP, 발사 수를 넘는 철구 적중, 송곳니의 중복 직격·회복, 신규 주력 공격의 원인 없는 적중이 발견되면 실행기가 중단된다. 투사체·필드는 각 틱 종료 시 소유자별 수치다. 틱 시간에는 계측용 집계를 넣지 않았다. RSS는 로컬 프로세스, 힙은 개별 워커 표본의 최댓값이다. 다른 로컬 검증과 동시에 실행해 처리 시간은 시스템 부하의 영향을 받았다. 수업 전송 부하나 운영 서버 성능으로 해석하지 않는다.

[주 표본 전체 지표](final/summary.csv) · [추가](growth/summary.csv) · [독립](holdout/summary.csv) · [주 표본의 공격 종류별 실피해](final/damage.csv). 각 폴더의 groups.csv에서 old·new·mirror·all·distinct는 양쪽 출전 횟수 기준이고, cross는 신규, normal-hidden은 일반, pure-23·gold-25·vamp-25는 해당 공만 센다.

## 재현

질량·속도 후보 실험은 제품 계수와 별도의 대조군을 포함하므로 위 6개 표본의 경기 수에서 제외한다.

\`\`\`sh
node tools/roster-matrix-v392.mjs --workers ${main.m.workers} --out docs/evidence-v3.9.2/balance/final --verify-old
node tools/roster-matrix-v392.mjs --workers ${hold.m.workers} --holdout --seeds ${hold.m.seeds.length} --start ${hold.m.seeds[0]} --out docs/evidence-v3.9.2/balance/holdout
node tools/roster-matrix-v392.mjs --workers ${growth.m.workers} --levels 18,19 --seeds ${growth.m.seeds.length} --start ${growth.m.seeds[0]} --out docs/evidence-v3.9.2/balance/growth
node tools/roster-matrix-v392.mjs --workers 1 --levels 18,19 --seeds 2 --start 792201 --holdout --only sig_pure_basic,sig_golden_spin,sig_vampire --out docs/evidence-v3.9.2/balance/growth-mixed
node tools/roster-matrix-v392.mjs --workers 4 --seeds 6 --start 892201 --holdout --only sig_pure_basic,sig_golden_spin,sig_vampire --out docs/evidence-v3.9.2/balance/crosscheck
node tools/roster-matrix-v392.mjs --workers 4 --seeds 8 --start 592211 --holdout --only sig_pure_basic,sig_golden_spin,sig_vampire --out docs/evidence-v3.9.2/balance/holdout-extended
node tools/roster-envelope-v392.mjs
node tools/roster-report-v392.mjs
\`\`\`
`;
assert.ok(!/undefined|NaN|Infinity/.test(md));
writeFileSync(join(root,'README.md'),md);
console.log(checks);

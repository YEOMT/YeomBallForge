// Summarise the paired arena records. This tool never writes game inputs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gzipSync,gunzipSync} from 'node:zlib';
import {SIGNATURE_CLASSES as C} from '../packages/content/signature-v3.js';
import {six311} from '../packages/content/signature-new311.js';

const source=process.argv[2],out='docs/evidence-v3.11.0/balance';
fs.mkdirSync(out,{recursive:true});
const save=(file,v)=>fs.writeFileSync(out+'/'+file,v);
const fresh=six311.map(r=>r.id);
const round=x=>+x.toFixed(2);
const number=x=>x.toFixed(2);
const levels=[10,16,20,23];
const group=(rows,key)=>{
  const bins=new Map();
  for(const row of rows){
    const k=key(row);
    if(!bins.has(k))bins.set(k,[]);
    bins.get(k).push(row);
  }
  return bins;
};
function load(mode,count){
  const file=mode+'.csv.gz';
  if(source){
    const csv=fs.readFileSync(source+'/'+mode+'.csv');
    save(file,gzipSync(csv,{level:9}));
    save(mode+'.json',fs.readFileSync(source+'/'+mode+'.json'));
  }
  const [header,...lines]=gunzipSync(fs.readFileSync(out+'/'+file)).toString().trim().split(/\r?\n/);
  const keys=header.split(',');
  assert.equal(lines.length,count*2);
  const rows=lines.map(line=>{
    const values=line.split(',');
    const r=Object.fromEntries(keys.map((key,i)=>[key, [0,1,5,6,7].includes(i)?values[i]:+values[i]]));
    r.mode=mode;
    assert.ok(C[r.class]&&C[r.opponent]&&levels.includes(r.level)&&r.tick<=2400&&r.class!==r.opponent);
    return r;
  });
  for(const mirror of group(rows,r=>[r.seed,r.level,...[r.class,r.opponent].sort()].join('/')).values()){
    assert.equal(mirror.length,4);
    for(const player of mirror){
      const other=mirror.find(x=>x.class!==player.class&&x.seat!==player.seat);
      assert.equal(player.win+other.win,1);
      assert.equal(player.enemyHp,other.hp);
      player.taken=other.hits;
    }
  }
  return rows;
}
// Both the Wilson interval per duel and a cluster SE (one new class and one
// opponent per seed, with both seat assignments) are exposed for comparison.
function metrics(rows){
  const n=rows.length,sum=fn=>rows.reduce((s,r)=>s+fn(r),0);
  const wins=sum(r=>r.win),p=wins/n,z=1.96,z2=z*z,den=1+z2/n;
  const center=(p+z2/(2*n))/den;
  const margin=z*Math.sqrt((p*(1-p)+z2/(4*n))/n)/den;
  const pairs=group(rows,r=>[r.mode,r.seed,r.level,r.opponent].join('/'));
  let variance=0;
  for(const g of pairs.values()){
    assert.equal(g.length,2);
    variance+=((g[0].win+g[1].win)/2-p)**2;
  }
  const delta=z*Math.sqrt(variance/Math.max(1,pairs.size*(pairs.size-1)));
  const ko=sum(r=>r.ko);
  return {matches:n,wins,winPct:round(100*p),low95:round(100*(center-margin)),high95:round(100*(center+margin)),
    pairedLow:round(100*Math.max(0,p-delta)),pairedHigh:round(100*Math.min(1,p+delta)),
    koPct:round(100*ko/n),koSeconds:ko?round(sum(r=>r.ko*r.tick)/(60*ko)):'',seconds:round(sum(r=>r.tick)/(60*n)),
    hitPerGame:round(sum(r=>r.hits)/n),takenPerGame:round(sum(r=>r.taken)/n),
    nonbodyPerGame:round(sum(r=>r.nonbodyHits)/n),nonbodyDamage:round(sum(r=>r.nonbodyDamage)/n),
    casts:sum(r=>r.casts),contacts:sum(r=>r.contacts),noContact:sum(r=>+(r.contacts===0)),
    noNonbodyHit:sum(r=>+(r.nonbodyHits===0)),noCast20:sum(r=>+(r.level>=20&&!r.casts))};
}
const main=load('main',10944),hold=load('holdout',38304),control=load('control',6156),extra=load('hidden',14544);
const vs=(rows,id,hidden=false)=>rows.filter(r=>r.class===id&&!!C[r.opponent].hidden===hidden);
const byLevel=rows=>[metrics(rows),...levels.map(l=>metrics(rows.filter(r=>r.level===l)))];
const files={};
function tab(file,header,cols,rows){
  const m=metrics(rows);
  if(!files[file])files[file]=[[...header,...Object.keys(m)].join(',')];
  files[file].push([...cols,...Object.values(m)].join(','));
  return m;
}
const summary={},all=[...hold,...extra];
const matches=[],details=[];
for(const id of fresh){
  const candidate=summary[id]={};
  for(const h of [false,true]){
    const pool=h?'hidden':'normal';
    const sample=vs(h?all:hold,id,h);
    const measures=byLevel(sample);
    assert.ok(measures.slice(1).every(r=>r.matches>=1000));
    candidate[pool]=measures;
    const score=measures[0],range=C[id].hidden?[56,64]:[47,53];
    const flag=h?'secondary':score.winPct>=range[0]&&score.winPct<=range[1]?'PASS':'NOT BALANCED';
    if(!h)candidate.gate=flag;
    matches.push('| '+[C[id].n[0],h?'히든':'일반',score.matches, ...measures.slice(1).map(m=>number(m.winPct)),
      '**'+number(score.winPct)+'**',score.low95+'–'+score.high95,score.pairedLow+'–'+score.pairedHigh,flag].join(' | ')+' |');
    for(const [k,g] of group(sample,r=>r.level).entries()){
      tab('cohorts',['class','pool','level'],[id,pool,k],g);
      for(const [key,build] of group(g,r=>[r.build,r.awakening,r.bulk].join(',')).entries())
        tab('builds',['class','pool','level','build','area','bulk'],[id,pool,key],build);
      if(k===23){
        const bins=group(g,r=>[r.awakening,r.build.at(-1),r.bulk].join(''));
        assert.equal(bins.size,18);
        for(const [key,build] of bins)tab('crosses',['class','pool','areaUltBulk'],[id,pool,key],build);
      }
    }
    const opps=[];
    for(const [enemy,g] of group(sample,r=>r.opponent)){
      const m=tab('opponents',['class','pool','opponent'],[id,pool,enemy],g);
      for(const [k,part] of group(g,r=>r.level))tab('opponentLevels',['class','pool','opponent','level'],[id,pool,enemy,k],part);
      opps.push([C[enemy].n[0],m.winPct,enemy]);
    }
    const extreme=opps.sort((a,b)=>a[1]-b[1]).filter(r=>r[1]>=80||r[1]<=20);
    candidate[pool+'Extremes']=extreme;
    details.push('| '+[C[id].n[0],h?'히든':'일반',score.hitPerGame,score.takenPerGame,score.noContact,score.noNonbodyHit,score.noCast20,score.koPct,score.koSeconds,extreme.map(([name,p])=>name+' '+p).join(', ')||'—'].join(' | ')+' |');
  }
  for(const [mode,rows] of [['main',main],['control',control]])candidate[mode]=byLevel(vs(rows,id));
}
for(const [name,lines] of Object.entries(files))save(name+'.csv',lines.join('\n')+'\n');
save('summary.json',JSON.stringify(summary,null,2)+'\n');
const matrix=['| 신규 직업 | 상대 | 경기 | Lv.10 | Lv.16 | Lv.20 | Lv.23 | 전체 % | Wilson 95% | 쌍 95% | 기준 |','|---|---|---:|---:|---:|---:|---:|---:|---|---|---|',...matches];
const contact=['| 직업 | 상대 | 적중/경기 | 피격/경기 | 무접촉 | 비몸통 0회 | 초월 0회 | KO % | KO 초 | 극단 상성 % |','|---|---|---:|---:|---:|---:|---:|---:|---:|---|',...details];
const cross=['| 직업 | main | control | holdout | 철벽 | 강타 | 균형 | 낮은 조합 | 높은 조합 |','|---|---:|---:|---:|---:|---:|---:|---|---|'];
for(const id of fresh){
  const lv=vs(hold,id).filter(r=>r.level===23);
  const table=Array.from(group(lv,r=>r.awakening+r.build.at(-1)+r.bulk),([k,rows])=>[k,metrics(rows).winPct,rows.length]).sort((a,b)=>a[1]-b[1]);
  const extreme=([k,p,n])=>k.toUpperCase()+' '+p+' ('+n+')';
  const s=summary[id];
  cross.push('| '+[C[id].n[0],s.main[0].winPct,s.control[0].winPct,s.normal[0].winPct,
    ...[...'abc'].map(v=>metrics(lv.filter(r=>r.bulk===v)).winPct),extreme(table[0]),extreme(table.at(-1))].join(' | ')+' |');
}
save('results.md',['# 실측 대진표','',
'각 열은 상대 집단을 분리한 승률(%)이다. 신규 일반은 자신을 뺀 일반 19종, 신규 히든은 일반 20종이 주 검증 대상이다. 히든 대 히든 47–53%는 별도의 보조 목표다. 표의 95% 구간은 경기별 Wilson과 두 자리를 한 쌍으로 묶은 평균의 정규 근사다. 동일한 상대·빌드를 반복하므로 모든 교실에서의 재현 범위를 의미하지 않는다.','',
...matrix,'','## 실제 접촉과 극단적 상성','',
'무접촉은 유효 몸통 접촉 기록이 없는 경기 수다. 비몸통 0회는 몸통 외 유효 피해가 없었던 경기 수이며 기술 미시전과는 다르다. 초월 0회는 Lv.20 이상에서 초월 사용 이벤트가 없는 경기 수다. KO 초는 KO로 끝난 경기만의 평균이다. 상성은 20% 이하 및 80% 이상을 전부 표시한다.','',
...contact,'','## 일반 상대 시드 교차와 Lv.23 세부 조합','',
'main은 Lv.23에, control은 Lv.20과 Lv.23에 더 큰 비중을 둔다. 주 지표인 holdout은 네 레벨의 표본 수가 같다. 오른쪽 다섯 열은 holdout의 Lv.23이며 세 글자는 각성·초월·체급 순서다. 괄호는 표본 수다. 18가지 중 가장 높은 값과 낮은 값은 선택 편향과 동반 증강의 영향을 받는다.','',
...cross,'','[레벨](cohorts.csv) · [상대](opponents.csv) · [상대와 레벨](opponentLevels.csv) · [일반 증강 경로 포함](builds.csv) · [체급 교차](crosses.csv) · [수치 원본](summary.json)',''].join('\n'));
console.log(matrix.join('\n'));

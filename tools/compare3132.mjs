import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {SIGNATURE_CLASSES as classes} from '../packages/content/signature-v3.js';
import assert from 'node:assert/strict';
const dir='docs/evidence-v3.13.2/',ids=Object.keys(classes);
const fmt=n=>Number(n.toFixed(3));
const pct=(n,m)=>m?(100*n/m).toFixed(1):'—';
const p=(rows,f=.5)=>rows.sort((a,b)=>a-b)[Math.floor(f*rows.length)];
const stages=['before','after','independent'],sets={},perf=[],tables=[],details=[];
const extras=['trialCore','trialAlt'];
let original,identical=0,sameTime=0;
const fields='hp contactCount opportunities releases paid body skill wall dot reflect blocked healing capLoss punch speed distance samples reached slam combo rail launched full ram fullRam apex precise phi charges six guard saved fusion fusionHits summoned summonHits infinity'.split(' ');
for(const name of [...stages,...extras]){
  const file=(stages.includes(name)?dir:'artifacts/v3132/')+name;
  if(!existsSync(file+'.csv')&&!stages.includes(name))continue;
  const games=readFileSync(file+'.csv','utf8').trim().split('\n').slice(1).map(x=>x.split(',').map(Number));
  if(name==='before')original=games;
  const [schema,...metrics]=gunzipSync(readFileSync(file+'.metrics.csv.gz')).toString().trim().split('\n');
  assert.equal(games.length,15120);assert.equal(metrics.length,15120);
  const indices=schema.split(','),times=[],sizes=[];
  const data=sets[name]=new Map();
  const get=(z,g)=>{
    const key=z+':'+g;
    if(!data.has(key))data.set(key,{z,g,time:[],wins:0,n:0,long:0,complete:0,longComplete:0,...Object.fromEntries(fields.map(k=>[k,0]))});
    return data.get(key);
  };
  const mapping=['x','y'].map(side=>fields.map(k=>indices.indexOf(side+'_'+k)));
  for(const [j,[level,x,y,i,seed,r,w,ticks]] of games.entries()){
    const row=metrics[j].split(',').map(Number);
    if(name==='after'){
      assert.deepEqual([level,x,y,i,seed,r],original[j].slice(0,6));
      identical+=Number(w===original[j][6]);sameTime+=Number(ticks===original[j][7]);
    }
    assert.ok(w===x||w===y);
    times.push(row[2]);sizes.push(row[3]);
    for(const side of [0,1]){
      const z=side?y:x,vs=side?x:y,build=row[side];
      const groups=['all','L'+level,'L'+level+'-'+build,'vs-'+ids[vs]];
      if(stages.includes(name))groups.push('L'+level+'-vs-'+ids[vs]);
      for(const key of groups){
        const d=get(z,key);
        d.n++;d.wins+=Number(z===w);d.time.push(ticks);
        for(let i=0;i<fields.length;i++)d[fields[i]]+=row[mapping[side][i]]||0;
        const done=Number(row[mapping[side][fields.indexOf('phi')]]>0);
        d.complete+=done;d.long+=Number(ticks>=600);d.longComplete+=Number(ticks>=600)*done;
      }
    }
  }
  if(!stages.includes(name))continue;
  perf.push([name,p(times),p(times,.95),p(sizes),p(sizes,.95)]);
  for(const d of data.values()){
    const out=[name,ids[d.z],d.g,d.n,d.wins,pct(d.wins,d.n),fmt(p(d.time)/60)];
    if(d.g.includes('vs-'))tables.push(out);else details.push([...out,...fields.map(k=>fmt(d[k]))]);
  }
}
function write(file,rows){writeFileSync(dir+file,rows.map(v=>v.join(',')).join('\n')+'\n')}
const header=['run','classId','group','games','wins','percent','medianSeconds'];
write('matchups.csv',[header,...tables]);write('by-build.csv',[[...header,...fields],...details]);
const rates=[['id','name','rarity','classId',...Object.keys(sets).flatMap(k=>['all','L16','L20'].map(g=>k+'-'+g))]];
const results=[];
function row(name,z,key='all'){return sets[name].get(z+':'+key)}
for(const [z,id] of ids.entries()){
  const c=classes[id],rare=c.hidden?'히든':'일반';
  const wins=Object.keys(sets).flatMap(k=>['all','L16','L20'].map(g=>{const d=row(k,z,g);return pct(d.wins,d.n)}));
  rates.push([z,c.n[0],rare,id,...wins]);
  results.push([c.n[0],rare,...wins.slice(0,9)]);
}
if(!extras.every(n=>sets[n]))write('rates.csv',rates);else write('candidate-rates.csv',rates);
function table(header,rows){return [header,header.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n')+'\n'}
function mean(k,hidden,group){
  const a=ids.map((id,z)=>classes[id].hidden===hidden?row(k,z,group):null).filter(Boolean);
  return pct(a.reduce((s,d)=>s+d.wins,0),a.reduce((s,d)=>s+d.n,0));
}
const avgs=[false,true].map(h=>[h?'히든 14':'일반 22','평균',...stages.flatMap(k=>['all','L16','L20'].map(g=>mean(k,h,g)))]);
const matrix=table(['볼','등급','기존 %','16','20','변경 %','16','20','독립 %','16','20'],[...avgs,...results]);
const report=['# 전투 실측','',
'각 묶음은 36종의 630개 조합 × 2개 레벨 × 6개 빌드 × 좌우 교대로 15,120경기다. 직업당 레벨별 420경기, 합계 840경기다. 좌우 교대 결과는 서로 관련되어 있고 개별 대진 표본은 작다. 작은 차이만으로 우열을 단정하지 않는다.','',
'변경 전 서버의 경기 결과가 제공된 기준선과 15,120행 모두 일치했다. 동일 대진에서 승자가 바뀐 경기는 '+(15120-identical)+'건, 종료 틱이 달라진 경기는 '+(15120-sameTime)+'건이다. 각 구간의 숫자는 승률(%)이다. 독립 묶음은 1780000부터 별도 시드와 상대 빌드를 함께 변경했다.','',matrix,
'## 예외 구간','',
...stages.slice(1).map((s,i)=>(i?'독립':'동일')+' 시드에서 40% 미만 또는 65% 초과인 구간은 '+results.flatMap(r=>r.slice(5+3*i,8+3*i).flatMap((v,k)=>+v<40||+v>65?[r[0]+' '+['전체','Lv.16','Lv.20'][k]+' '+v+'%']:[])).join(', ')+'.\n'),
'## 실제 작동량','',
table(['묶음','일격 명중','직후 속력¹','12틱 순변위¹','벽 도달 %','벽 후속타','난투 전타','레일 완주 / 발사','충각','진자 5° / 중심'],stages.map(k=>{
  const a=row(k,21),b=row(k,17),c=row(k,19),d=row(k,30);
  return [k,a.punch,fmt(a.speed/a.punch),fmt(a.distance/a.samples),pct(a.reached,a.punch),a.slam,b.combo,(k==='before'?'미계측':c.full)+' / '+c.launched,c.ram,d.precise+' / '+d.apex]
})),
'¹ 실제 지급된 일격 직후 구동과 잔여 충격의 합벡터 크기(엔진 단위/초, 다음 틱 제한 전)와 12틱 뒤 본체 중심 사이 거리다. 12틱 전에 경기가 끝난 경우 거리에만 제외했다. 51틱 내 첫 외벽 도달과 같은 공격의 벽 피해 정산을 별도로 센다.','',
table(['묶음','장방형 완성 경기','10초 이상 경기 중 완성','완성 횟수','소비 타수','더블 식스'],stages.map(k=>{
  const p=row(k,24);return [k,p.complete+'/840 ('+pct(p.complete,840)+'%)',p.longComplete+'/'+p.long+' ('+pct(p.longComplete,p.long)+'%)',p.phi,p.charges,row(k,28).six]
})),
table(['Lv.16 경기당','쌍영 HP','대리 횟수','대리 흡수량','합체 시간 %','합체 몸통 횟수','무하한 차단','소환탄 명중 / 발사'],stages.map(k=>{
  const d=row(k,32,'L16'),s=row(k,7,'L16');
  return [k,...[d.hp,d.guard,d.saved].map(n=>fmt(n/420)),pct(d.fusion,d.time.reduce((a,b)=>a+b,0)),fmt(d.fusionHits/420),fmt(row(k,16,'L16').infinity/420),s.summonHits+' / '+s.summoned]
})),
'## 처리 시간 및 전송량 지표','',
table(['묶음','경기 ms 중앙','경기 ms P95','스냅샷 B 중앙','스냅샷 B P95'],perf),
'Node 로컬 6개 워커의 경기별 경과 시간이다. 측정 중 이벤트 집계와 직렬화가 포함되며 다른 검증의 CPU 부하가 달라질 수 있다. 크기는 120틱마다 및 종료 때 arenaSnapshot의 UTF-8 JSON 바이트를 경기별 평균한 값이다. 실제 네트워크 프레임 검사는 ws 폴더에 분리했다.','',
'## 원자료 해석','',
'경기 CSV의 x, y는 candidate-rates.csv 순번이다. 동일한 순서의 metrics.csv.gz는 양측을 x_, y_로 구분한다. by-build.csv는 전체, 레벨, 레벨별 빌드 합계다. 빌드 0~5는 abcabc, bcabca, cabcab, aaaaaa, bbbbbb, cccccc 순서다. 각성은 ab, 초월은 abc를 순환한다. matchups.csv는 상대별·레벨별 실측이다.','',
'contactCount는 몸통이 포함된 접촉, opportunities는 방어 전 피해 요청, releases는 기술·탄·필드 발동 이벤트, paid는 양수 HP 차감 건수다. 서로 다른 모집단이므로 단순 비율을 기술 적중률로 해석하지 않는다. body와 skill은 실제 직접 피해를 분리한 값이며 wall, dot, reflect는 별도다. blocked는 방어량, healing은 회복 사건, capLoss는 접촉형의 수식 적용 전 및 구형 기술의 수식 적용 후 공유 한도에서 제거한 양이다. 과잉 처치 피해와 방어는 capLoss에 포함하지 않는다. guard와 saved는 쌍영 분신만 집계한다.'];
writeFileSync(dir+'BALANCE.md',report.join('\n')+'\n');
console.log(avgs,perf,report.filter(x=>x.includes('미만 또는')));

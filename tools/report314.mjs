// Derive the review tables from the complete trial ledgers, never from a picked seed.
import {readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES as C} from '../packages/content/signature-v3.js';
const ids=Object.keys(C),jobs=ids.map((_,i)=>i),name=i=>C[ids[i]].n[0],rare=i=>C[ids[i]].hidden;
const root='docs/evidence-v3.14.0/';
const read=f=>(f.endsWith('.gz')?gunzipSync(readFileSync(root+f)).toString():readFileSync(root+f,'utf8')).trim().split(/\r?\n/);
const rows=f=>read(f).slice(1).map(r=>r.split(',').map(Number));
const out=(file,lines)=>writeFileSync(root+file,lines.join('\n')+'\n');
const pct=(w,n)=>n?(w*100/n).toFixed(2):'-',sum=a=>a.reduce((s,k)=>s+k,0);
const p=(a,k)=>a.sort((x,y)=>x-y)[Math.floor(k*a.length)];
const md=(head,body)=>['| '+head.join(' | ')+' |','|'+head.map(()=>'---').join('|')+'|',...body.map(r=>'| '+r.join(' | ')+' |')].join('\n');
const round=k=>+k.toFixed(3);
const roll=new Map(),cells=new Map(),targets=[],live=[],data=[],trials=[];
const key=(tag,x,l='all',attr='all',val='all')=>[tag,x,l,attr,val].join(',');
function log(tag,x,y,l,v,t,build,side,bulk,blank){
  const fields=[['all','all'],['grade',rare(y)?'hidden':'normal'],['vs',y],['build',build],['side',side]];
  if(l===23)fields.push(['bulk','abc'[bulk]]);
  for(const lvl of [l,'all'])for(const [by,z] of fields){
    const id=key(tag,x,lvl,by,z);
    let r=cells.get(id);
    if(!r){r={tag,x,lvl,by,z,n:0,w:0,t:0,b:0};cells.set(id,r)}
    r.n++;r.w+=v;r.t+=t;r.b+=blank||0;
  }
}
function rate(...args){
  const r=cells.get(key(...args));return r?pct(r.w,r.n):'-';
}
function ingest(tag,file,stat=false){
  const raw=rows(file+'.csv');
  let header,metrics;
  if(stat){
    assert.equal(raw.length,18720);
    const [h,...m]=read(file+'.metrics.csv.gz');
    header=h.split(',').filter(k=>k.startsWith('x_')).map(k=>k.slice(2));
    metrics=m.map(r=>r.split(',').map(Number));assert.equal(m.length,raw.length);
  }
  const full=raw.length>3600;
  const times=[];
  for(const [k,[level,x,y,i,seed,side,w,t]] of raw.entries()){
    assert.ok((w===x||w===y)&&t>0&&t<=2400);times.push(t);
    for(const [n,z] of [x,y].entries()){
      const enemy=n?x:y,build=stat?metrics[k][n]:-1;
      log(tag,z,enemy,level,+(z===w),t,build,side^n);
      if(!stat)continue;
      const id=[tag,z,level].join(',');
      if(!roll.has(id))roll.set(id,{n:0,ticks:0,...Object.fromEntries(header.map(f=>[f,0]))});
      const totals=roll.get(id);totals.n++;totals.ticks+=t;
      for(const [j,f] of header.entries()){
        const count=metrics[k][4+j+header.length*n];
        assert.ok(Number.isFinite(count),f);totals[f]+=count;
      }
    }
  }
  if(full){
    const m=metrics??rows(file+'.metrics.csv.gz');
    const v=m.map(r=>r[2]),sz=m.map(r=>r[3]);
    live.push([tag,raw.length,...[.5,.95].flatMap(k=>[round(p(times,k)/60),p(v,k),p(sz,k)])]);
  }else for(const l of [...new Set(raw.map(r=>r[0]))].sort((a,b)=>a-b))
    trials.push([tag,l,...jobs.slice(36).map(x=>rate(tag,x,l))]);
}
for(const tag of ['trial','trialAlt','trialB','trialEarly','trialC'])ingest(tag,tag);
for(const tag of ['same','independent']){
  ingest(tag+'-old','../evidence-v3.13.2/'+(tag==='same'?'after':tag));
  ingest(tag,tag,true);
}
for(const level of [2,10,16,20,23]){
  const expected=level===2?32:128;
  for(const tag of level<16?['earlyD','target']:['target']){
    const raw=rows(tag+'-'+level+'.csv.gz');
    const unique=new Set();
    for(const [l,x,y,i,seed,side,w,t,b1,b2,k1,k2,h1,h2] of raw){
      assert.ok(l===level&&i<expected&&(w===0||w===1)&&t>0&&t<=2400);
      unique.add([x,y,i,side].join(','));
      log(tag,x,y,l,+(w===0),t,b1,side,k1,h1);
      if(y>=36)log(tag,y,x,l,+(w===1),t,b2,side^1,k2,h2);
    }
    assert.equal(unique.size,154*expected*2);
    if(tag==='earlyD')trials.push([tag,level,...jobs.slice(36).map(x=>rate(tag,x,level))]);
    else for(const x of jobs.slice(36)){
      const a=cells.get(key(tag,x,level)),mirror=cells.get(key(tag,x,level,'vs',x));
      const splits=['normal','hidden'].map(g=>{
        const d=cells.get(key(tag,x,level,'grade',g)),m=(g==='hidden')===rare(x)?mirror:{w:0,n:0};
        return pct(d.w-m.w,d.n-m.n);
      });
      targets.push([name(x),level,pct(a.w-mirror.w,a.n-mirror.n),...splits,
        ...'abc'.split('').map(k=>rate(tag,x,level,'bulk',k)),x===39?pct(a.b,a.n):'-']);
    }
  }
}
const csv=['sample,class_index,level,dimension,value,appearances,wins,win_pct,mean_seconds,paint_blank_pct'];
const risks=[csv[0]];
for(const [id,r] of cells){
  const {tag,x,z,lvl,by,n,w,t,b}=r,ratio=w/n;
  const line=[id,n,w,pct(w,n),round(t/n/60),x===39&&tag==='target'?pct(b,n):''].join(',');
  if(!['target','same','independent'].includes(tag))continue;
  csv.push(line);
  if(lvl!=='all'&&(by==='vs'&&(ratio<.30||ratio>.75)||by==='all'&&(ratio<.4||ratio>.65)))risks.push(line);
}
out('splits.csv',csv);out('flags.csv',risks);
let stats=['sample,class_index,level,'+Object.keys([...roll.values()][0]).join(',')];
const details=[];
for(const [id,m] of roll){
  stats.push(id+','+Object.values(m).map(round).join(','));
  const [sample,x,level]=id.split(',');
  if(x<36)continue;
  const values=x==='36'?['급소 / 정밀 / 실패 연속합 / 초월',pct(m.touch,m.touch+m.miss),pct(m.precise,m.touch),m.missStreak,m.spent]:
    x==='37'?['우화 / 파손 / 날개 0·1·2장 / 스침 취소 / 스침 피해',pct(m.hatch,m.cocoon),m.broken,[m.uses0,m.uses1,m.uses2].join('·'),pct(m.cancel,m.enter),round(m.cut/m.n)]:
    x==='38'?['주먹 / 별 / 자동 / 맞물림 소비 / 평균 감면 / 공격폼',pct(m.guardF,m.seenF),pct(m.guardS,m.seenS),m.auto,pct(m.wave,m.pair),round(m.block/m.n),pct(m.attackTicks,m.ticks)]:
    ['설치 / 완전 / 일반 / 복제 / 재인쇄 / 무파열',m.installed,m.perfect,m.burst-m.perfect,m.replica,m.repeat,pct(m.blank,m.n)];
  details.push([sample,name(x),level,values[0],values.slice(1).join(' / ')]);
}
out('mechanics.csv',stats);
const rates=['same','independent'].map(tag=>[tag,...[false,true].map(h=>{
  const group=jobs.filter(i=>rare(i)===h).map(x=>cells.get(key(tag,x)));
  return pct(sum(group.map(r=>r.w)),sum(group.map(r=>r.n)));
})]);
const before=jobs.map(i=>[i,name(i),rare(i)?'히든':'일반',...['same','independent'].flatMap(k=>
  [rate(k+'-old',i),rate(k,i),rate(k,i,'all','grade','normal'),rate(k,i,'all','grade','hidden')])]);
const pairs=[];
for(const x of jobs.slice(36))for(const y of jobs){
  if(x===y)continue;
  const levels=[2,10,16,20,23].map(l=>+rate('target',x,l,'vs',y));
  if(levels.some(r=>r<30||r>75))pairs.push([name(x),name(y),...levels]);
}
out('BALANCE.md',[
  '# 40종 전투 실측','',
  '승률과 무파열은 % 단위다. 이전 36종은 기존 35명과의 결과, 현재는 39명과의 결과다. 두 묶음 각각 기존 15,120경기의 승자·틱·사건 해시 일치를 검사했다. 기존 직업의 변화는 상대 풀 확장에 따른 차이다.','',
  md(['묶음','일반 평균','히든 평균'],rates),'',
  md(['번호','직업','등급','동일 전','동일 후','vs 일반','vs 히든','독립 전','독립 후','vs 일반','vs 히든'],before),'',
  '## 신규 154쌍 추가 표적 검사','',
  'Lv.2 방향당 32시드, 그 외 128시드다. 각 레벨의 전체·상대 등급 승률은 자기 거울전을 제외했다. 체급과 무파열은 거울전 양측을 포함한다. - 기호는 해당 없음이다.','',
  md(['직업','Lv','전체','vs 일반','vs 히든','철벽','강타','균형','무파열'],targets),'',
  '### 표적 검사에서 한 레벨이라도 30 미만 또는 75 초과인 대진','',
  md(['신규','상대','2','10','16','20','23'],pairs),'',
  '레벨별 전 상대 40 미만 또는 65 초과, 개별 30 미만 또는 75 초과는 [flags.csv](flags.csv)에 보존했다. 전체 행렬의 개별 레벨 대진은 단 12전이므로 추가 표적 검사를 함께 읽어야 한다.','',
  '## 후보별 실측','',
  '각 후보는 기존 36종과 신규 간 대진 및 신규끼리의 대진 전체를 양방향으로 실행했다. trial과 trialAlt는 원안의 동일·독립 시드다. B와 C는 Lv.16·20 후보, Early는 C의 저레벨, earlyD는 첫 표적 재조정이다.','',
  md(['실험','Lv',...jobs.slice(36).map(name)],trials),'',
  '## 발동과 방어','',
  '묶음·직업·레벨별 468회 출전이다. 급소는 전체 접촉 판정 중 성공 비율, 정밀은 성공 중 비율, 실패 연속합은 성공 직전까지 누적한 실패 수다. 우화 성공은 고치 수 대비, 취소는 방문 진입 대비다. 스침 피해와 감면은 출전당 평균이다. 주먹과 별 방어는 해당 성분을 가진 피격 대비 성공률이고 혼합타는 두 분모에 포함된다. 맞물림은 획득 대비 사용, 공격폼은 총 틱 대비다. 그 밖의 건수는 합계다.','',
  md(['묶음','직업','Lv','지표','실측'],details),'',
  '## 측정 비용','',
  '경기 길이는 시뮬레이션 초, 계산은 워커 경과 ms, 스냅샷은 매 120틱과 종료 시점의 경기별 평균 JSON 바이트다. 이전 보고서 수치는 실행 환경이 달라 성능 회귀 판단에 단독 사용하지 않는다. 현재 전체 행렬은 다른 검사와 동시에 실행했고 기존 36종의 사건 해시 검산도 포함했다.','',
  md(['묶음','경기','초 P50','ms P50','B P50','초 P95','ms P95','B P95'],live),'',
  '[splits.csv](splits.csv)에 등급·레벨·상대·좌우·빌드·체급별 분모와 승수를, [mechanics.csv](mechanics.csv)에 피격 기회와 발동, 실제 지급 피해·흡수·회복·한도 소실 및 특수 행동 합계를 남겼다. 샘플별 원본은 이 폴더의 csv 및 csv.gz 파일이다.'
]);
console.log(rates,targets,risks.length-1,pairs.length);

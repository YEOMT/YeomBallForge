import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';

const root='docs/evidence-v3.9.4/balance/';
const prior='docs/evidence-v3.9.3/balance/';
const name=id=>SIGNATURE_CLASSES[id].n[0];
const csv=(path)=>{
  const [head,...rows]=readFileSync(path,'utf8').trim().split(/\r?\n/).map(row=>row.split(','));
  return rows.map(row=>Object.fromEntries(head.map((key,i)=>[key,row[i]])));
};
const file=(dir,tag,n)=>csv(dir+tag+'/'+n+'.csv');
const json=(dir,tag)=>JSON.parse(readFileSync(dir+tag+'/matrix.json'));
const pair=(v,w)=>v===w?v:v+' → '+w;
const ratio=(a,b)=>b?(100*a/b).toFixed(2):'—';
const dual=(a,b,key)=>pair(a[key],b[key]);
const tags=['final','holdout','balanced'];
const title={final:'주 표본',holdout:'독립 시드와 혼합 빌드',balanced:'초월 A·B·C와 각성 양쪽'};
const evidence=[],numbers=[],extremes=[];
for(const tag of tags){
  const meta=json(root,tag),base=json(prior,tag);
  assert.equal(meta.version.abilityRevision,13);
  for(const k of ['seeds','patterns','levels','roster','games','balanced','fresh'])assert.deepEqual(meta[k],base[k],tag+' '+k);
  assert.equal(meta.games,351*2*meta.levels.length*meta.seeds.length);
  const headings=['직업',...meta.levels.map(n=>'Lv.'+n),'전체'];
  const teams=dir=>file(dir,tag,'groups').filter(r=>r.group==='contact6-legacy17');
  const oldTeams=teams(prior),newTeams=teams(root);
  const select=(dir,id)=>file(dir,tag,'summary').filter(r=>r.group==='distinct'&&r.id===id);
  const matchups=file(root,tag,'matchups');
  const issues=[],lines=[],aggregate=[];
  const groups=[...meta.levels.map(String),'all'];
  for(const id of meta.roster){
    const current=select(root,id),old=select(prior,id);
    const row=[name(id)];
    for(const lv of groups){
      const a=old.find(r=>r.level===lv),b=current.find(r=>r.level===lv);
      assert.equal(b.games,a.games);
      const p=+b.winPct;
      const delta=dual(a,b,'winPct');
      row.push(p<35||p>65?'**'+delta+'**':delta);
      const met={sample:tag,id,level:lv,games:b.games};
      for(const k of ['winPct','koPct','hpLeftPct','meanSec','firstSec','gap8Pct','contactsPerGame',
        'skillPerGame','bodyPerGame','castHitPct','actionHitPct','railLaunches','railRams','wallHits']){
        met['before_'+k]=a[k];met['after_'+k]=b[k];
      }
      numbers.push(met);
      if(lv==='all')aggregate.push(p);
      if(p>=35&&p<=65)continue;
      const opponents=matchups.filter(m=>m.classA!==m.classB&&(lv==='all'||lv===m.level)&&(m.classA===id||m.classB===id))
        .map(m=>m.classA===id?[m.classB,+m.A_winPct]:[m.classA,100-m.A_winPct]).sort((x,y)=>x[1]-y[1]);
      const means=[...new Set(opponents.map(([id])=>id))].map(op=>{
        const scores=opponents.filter(r=>r[0]===op);
        return [op,scores.reduce((total,r)=>total+r[1],0)/scores.length];
      }).sort((a,b)=>a[1]-b[1]);
      const tail=p<35?means.slice(0,2):means.slice(-2);
      const hits=b.castHitPct||b.actionHitPct||'—';
      const item=[name(id),lv,b.games,delta,b.contactsPerGame,b.skillPerGame,hits,b.hpLeftPct,
        tail.map(([op,v])=>name(op)+' '+Number(v.toFixed(2))).join(' / ')];
      issues.push('|'+item.join('|')+'|');
      extremes.push([tag,id,lv,p]);
    }
    lines.push('|'+row.join('|')+'|');
  }
  const contact=groups.map(l=>dual(oldTeams.find(r=>r.level===l),newTeams.find(r=>r.level===l),'winPct'));
  const outside=aggregate.filter(x=>x<40||x>60).length;
  const rail=select(root,'sig_rail').find(v=>v.level==='20');
  evidence.push('## '+title[tag],'',
    meta.games.toLocaleString('en-US')+'전 · KO '+pair(String(base.koPct),String(meta.koPct))+'% · 평균 '+pair(String(base.meanSec),String(meta.meanSec))+'초 · 전체 40~60% 안에 '+(26-outside)+'/26종. 각 레벨의 직업당 경기 수는 '+(50*meta.seeds.length)+'전이다.',
    '레일 Lv.20 실제 충각 '+rail.railRams+'/'+rail.railLaunches+' ('+ratio(+rail.railRams,+rail.railLaunches)+'%).',
    '', '|'+headings.join('|')+'|','|---|'+'---:|'.repeat(headings.length-1),...lines,'|충돌형 6종 대 기존 17종|'+contact.join('|')+'|','',
    '[실행값]('+tag+'/matrix.json) · [대진]('+tag+'/matchups.csv) · [경로별]('+tag+'/builds.csv) · [피해]('+tag+'/damage.csv) · [통계]('+tag+'/summary.csv)','');
  if(issues.length)evidence.push('### 35% 미만 또는 65% 초과 구간','',
    '|직업|Lv.|경기|승률|접촉/전|스킬 피해/전|초월 또는 접촉기 적중률|잔존 HP%|해당 방향의 극단 상대 및 승률|',
    '|---|---|---:|---:|---:|---:|---:|---:|---|',...issues,'');
  console.log(tag,meta.games,meta.koPct,meta.meanSec,contact.join(' / '),issues.length);
}
writeFileSync(root+'comparison.csv',[Object.keys(numbers[0]),...numbers.map(r=>Object.values(r))].map(row=>row.join(',')).join('\n')+'\n');
writeFileSync(root+'tables.md',['# 전후 대진표','',
  '값은 v3.9.3 → v3.9.4 승률(%)이다. 같은 값은 한 번만 표기한다. 미러전을 포함해 경기 수, KO와 시간을 세고, 직업 승률에서는 미러전을 제외한다. 전체는 해당 표의 레벨만 합산한다. 초월 발동 분모가 없으면 충돌 기술의 시도당 성공률을 사용하고 둘 다 없으면 —로 표시한다. 소수 대진은 원인 탐색용이며 승률 강제 조정에는 쓰지 않는다.',
  '',...evidence].join('\n').trimEnd()+'\n');
console.log('outliers',JSON.stringify(extremes));

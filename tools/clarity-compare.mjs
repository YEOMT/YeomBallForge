// Compare only matched trials within a runtime. Side swaps share a draw.
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES as classes,SIGNATURE_AUGMENTS} from '../packages/content/signature-v3.js';

const input='artifacts/v34-results/',out='docs/evidence-v3.4/';
mkdirSync(out,{recursive:true});
const ids=Object.keys(classes),normal=id=>!classes[id].hidden;
const sum=a=>a.reduce((s,x)=>s+x,0);
const ratio=(w,n)=>n?(100*w/n).toFixed(1):'—';
const avg=a=>a.length?(sum(a)/a.length).toFixed(2):'—';
const csv=path=>readFileSync(path,'utf8').trim().split(/\r?\n/).map(s=>s.split(','));
const stages=['base232','size240','six','seven','twin','aux','final','fresh','pre20','trans','up','upset'];
const data={},sides={},rows={},hashes=[],summary=[];
const percent=(a,test)=>ratio(a.filter(test).length,a.length);
const pathFor=stage=>input+(stage==='aux'?'orbit':stage);
for(const stage of stages){
 if(!existsSync(pathFor(stage)+'.json'))continue;
 const {info,results}=JSON.parse(readFileSync(pathFor(stage)+'.json'));
 const rowsIn=csv(pathFor(stage)+'.csv').slice(1);
 rows[stage]=rowsIn;
 assert.equal(rowsIn.length,results.length);
 if(info.mode==='fixed')for(const [i,r] of rowsIn.entries())assert.deepEqual(r.slice(0,11),rows.base232[i].slice(0,11));
 if(stage==='fresh'){
   const seeds=new Set(rows.final.map(r=>r[6]));
   assert.ok(rowsIn.every(r=>!seeds.has(r[6])));
 }
 data[stage]=results;
 const n=results.length;
 sides[stage]=results.flatMap((r,i)=>['p','q'].map((id,k)=>({...r.stat[id],win:r.side===id,rep:+rowsIn[i][4],op:r.stat[k?'p':'q']})));
 const l9=results.filter(r=>r.stat.p.level===9);
 hashes.push(info);
 summary.push([stage,n,percent(results,r=>r.ko),avg(results.map(r=>r.ticks/60)),percent(l9,r=>r.gap>=180),percent(results,r=>r.side==='p')]);
}
const table=(h,body)=>[h,h.map(()=>':---'),...body].map(r=>'| '+r.join(' | ')+' |').join('\n');
const files=Object.keys(data);
const versus=(stage,id,all=false)=>sides[stage].filter(x=>x.job===id&&(all||normal(x.op.job)));
const rate=xs=>percent(xs,x=>x.win);
const names=id=>({crimson:'불꽃',frost:'얼음',bolt:'번개',mace:'철퇴',seed:'씨앗',blade:'달빛',portal:'차원',summoner:'소환',
 crystal:'수정',beam:'파동',cue_master:'당구',scrap_mech:'로봇',prism:'프리즘',gravity:'중력',hourglass:'모래시계',
 gomu_pirate:'고무해적',muhahan:'무하한'})[id];
console.table(summary);
const stagesByClass=ids.map(id=>[id,...files.map(stage=>rate(versus(stage,id,['trans','pre20'].includes(stage))))]);
console.log(stagesByClass.map(x=>x.join(' ')).join('\n'));
if(!data.fresh)process.exit();
const trial='artifacts/v34-spec/data/combat/validation-trials.csv';
let compare='';
if(existsSync(trial)){
 const reference=csv(trial).slice(1);
 assert.equal(reference.length,4352);
 const matches=['size240','six','seven'].map((label,k)=>{
   let winner=0,all=0;
   for(const [i,r] of rows[label].entries()){
     const expected=reference[i];
     assert.deepEqual([r[0],...r.slice(2,7)],expected.slice(0,6));
     winner+=Number(expected[6+3*k]===r[11]);
     all+=Number(expected.slice(6+3*k,9+3*k).join()===r.slice(11,14).join());
   }
   return [label,winner,all,4352-all];
 });
 compare=table(['첨부 4,352전','승자 일치','승자·KO·틱 일치','다름'],matches);
}
const combined=[...sides.final,...sides.fresh];
const winTable=ids.map(id=>[names(id),...['base232','size240','six','seven','twin','aux','final','fresh'].map(s=>rate(versus(s,id))),
 ...['pre20','trans'].map(s=>sides[s]?rate(versus(s,id,true)):'—')]);
const all=[...combined,...sides.trans??[]];
const unresolved={};
for(const x of all)for(const [k,n] of Object.entries(x.unknown||{})){
 const label=x.job+' '+k;
 unresolved[label]=(unresolved[label]||0)+n;
}
const byMove=SIGNATURE_AUGMENTS.map(({id,classId,level,direction})=>{
 const selected=all.filter(x=>x.job===classId&&x.picks[level]===direction);
 const available=selected.filter(x=>level!==18||x.opened);
 const total=f=>sum(available.map(x=>f(x)||0));
 const fired=available.filter(x=>x.fired[id]).length;
 const metric=key=>total(x=>x[key]?.[id]);
 return [id,selected.length,selected.length-available.length,available.length,fired,available.length-fired,
   ratio(available.length-fired,available.length),metric('fired'),total(x=>x.attacks[id]?.n),total(x=>x.attacks[id]?.sum).toFixed(1),
   metric('absorb').toFixed(1),metric('heal').toFixed(1),metric('movement').toFixed(1),metric('chains'),metric('groups')];
});
const dump=(path,rows)=>writeFileSync(out+path,rows.map(r=>r.join(',')).join('\n')+'\n');
dump('activation.csv',[['id','selected','noOpportunity','eligible','firedGames','missedGames','missPct','activations','hits','damage','absorbed','heal','motion','links','repeatRootHits'],...byMove]);
dump('matches.csv',[['id','opponent','level','games','wins','winPct','topDamageKey','topDamageSum'],...ids.flatMap(id=>ids.filter(o=>o!==id).flatMap(o=>[9,15,16,19].map(level=>{
 const a=combined.filter(x=>x.job===id&&x.op.job===o&&x.level===level),totals={};
 for(const x of a)for(const [key,v] of Object.entries(x.attacks))totals[key]=(totals[key]||0)+v.sum;
 const [key,dmg]=Object.entries(totals).sort((a,b)=>b[1]-a[1])[0]||['',0];
 return [id,o,level,a.length,a.filter(x=>x.win).length,rate(a),key,dmg.toFixed(1)];
})))]);
const missed=byMove.filter(r=>r[3]>0).sort((a,b)=>b[6]-a[6]);
const sample=combined.filter(x=>normal(x.op.job));
const outliers=[];
for(const id of ids){
 const d=sample.filter(x=>x.job===id),p=+rate(d);
 const [low,high]=normal(id)?[40,60]:[55,65];
 const fresh=versus('fresh',id),fixed=versus('final',id);
 if([d,fresh,fixed].every(a=>+rate(a)>=low&&+rate(a)<=high))continue;
 const opponents=ids.filter(o=>normal(o)&&o!==id).map(o=>[names(o),rate(d.filter(x=>x.op.job===o))]).sort((a,b)=>a[1]-b[1]);
 const dmg={};
 for(const x of d)for(const [key,v] of Object.entries(x.attacks))if(!['body','wallslam'].includes(key))dmg[key]=(dmg[key]||0)+v.sum;
 outliers.push([names(id),d.length,p,...[9,15,16,19].map(l=>rate(d.filter(x=>x.level===l))),opponents[0].join(' '),opponents.at(-1).join(' '),
  Object.entries(dmg).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([k,v])=>k+' '+(v/d.length).toFixed(1)).join(' / ')]);
}
const split=['final','fresh'].flatMap(s=>[0,2].map(start=>{
 const sample=versus(s,'portal').filter(x=>x.rep>=start&&x.rep<start+2);
 const n=sum(sample.map(x=>x.gate));
 const hits=sum(sample.map(x=>x.after));
 return [s+' '+start+'–'+(start+1),sample.length,rate(sample),n,hits,ratio(hits,n)];
}));
const summons=['a','b','c'].map(k=>{
 const a=combined.filter(x=>x.job==='summoner'&&x.picks[15]===k);
 return [k,a.length,rate(a),sum(a.map(x=>x.fired['v3:summoner:15:'+k]||0)),sum(a.map(x=>x.unmarked||0)),sum(a.map(x=>x.unmarkedDamage||0)).toFixed(1)];
});
const beam=combined.filter(x=>x.job==='beam');
const fire=combined.filter(x=>x.job==='crimson');
const crystal=combined.filter(x=>x.job==='crystal'&&!x.op.reflectable);
assert.ok(crystal.length>0&&crystal.length<combined.filter(x=>x.job==='crystal').length);
const direct=x=>sum(Object.entries(x.attacks).filter(([k])=>!['body','wallslam'].includes(k)).map(([,o])=>o.sum))-(x.reflectDamage||0);
const mace=['test55','auxMace','twin','aux','final','fresh'].map(label=>{
 const games=JSON.parse(readFileSync(pathFor(label)+'.json')).results;
 const picks=games.flatMap(r=>Object.values(r.stat)).filter(x=>x.job==='mace'&&x.picks[15]==='b');
 const misses=picks.filter(x=>!x.fired['v3:mace:15:b']).length;
 return [label,picks.length,misses,ratio(misses,picks.length)];
});
const missing=byMove.filter(r=>!r[4]);
writeFileSync(out+'digests.json',JSON.stringify(hashes,null,2)+'\n');
writeFileSync(out+'trials.csv.gz',gzipSync(['stage,'+csv(input+'base232.csv')[0].join(','),...files.flatMap(s=>rows[s].map(r=>s+','+r.join(',')))].join('\n')+'\n'));
const section=[
 '# 반복 전투 비교',
 '모든 비율은 % 단위다. 동일한 대진의 좌우 2회는 한 시드의 대응 관측이다. 귀무가설 검정이나 독립 추출 2건으로 계산하지 않았다. fixed 4,352전은 Lv.9·15·16·19별 136대진 × 혼합 빌드 4개 × 좌우 2회다. fresh는 같은 조건에 겹치지 않는 시드를 쓴다. 20 동급은 1,088전, 레벨 차이는 동직업 포함 289대진 × 좌우 2회다. 다른 레벨 대전의 p는 앞 숫자 레벨이다.',
 'base232는 0f65db4 원본, size240은 크기만, six는 여섯 직업, seven은 로봇 포함 C안이다. twin은 55틱만, aux는 보조 철구 궤도 보정까지 적용했다. final과 fresh는 두 히든의 동작 변경을 포함한다. pre20은 초월 보완 전, trans는 보완 후, up은 20 대 19, upset은 15 대 19다.',
 table(['단계','경기','KO','평균 초','Lv.9 180틱 이상 공백','p 승률'],summary),
 '무피해 공백에는 전투 시작과 끝을 포함한다. 실제 양수 피해가 기준이다. 매 경기 한 명의 승자, 최대 2,400틱, 이벤트 예산 미초과를 단언한다. [원시 대진 CSV](trials.csv.gz)와 [타격·종료 해시](digests.json)를 보관했다.',
 compare,
 '## 직업별 승률',
 '기본 열은 일반 상대만 집계했다. 일반 직업별 352전, 히든 직업별 384전이다. 20 열은 나머지 16종 전체와 직업당 128전이다.',
 table(['직업','232','240','6종','C','55틱','보조','최종','신규','20 전','20 후'],winTable),
 '### 한 표본이라도 점검 구간을 벗어난 직업',
 '최종과 신규를 합친 값이다. 기술은 몸체·벽을 제외하고 경기당 평균 기여도가 높은 실제 ID 두 개를 표시한다. [레벨·상대별 원자료](matches.csv)는 두 표본을 합쳐 각 조합당 16전이다.',
 table(['직업','표본','종합','9','15','16','19','최저','최고','기술과 피해'],outliers),
 '## 발동 분석',
 '확정된 상대 피해 중 포괄명으로 해석된 사건 '+sum(Object.values(unresolved))+'건. '+Object.keys(unresolved).join(', '),
 '두 혼합 표본과 보완 후 20 동급을 합산했다. [357개 선택지](activation.csv)에서 noOpportunity는 Lv.18을 고르고도 영역이 열리지 않은 경기다. 나머지는 선택 보유를 기회로 세고 조건 미달과 경기 내 미시전을 missedGames로 분리했다. hits는 양수 피해 타수, absorbed는 보호층별 실제 소진, heal은 실제 회복, motion은 이동 거리·속도 변화·제어의 로그 합이므로 피해와 비교하지 않는다. links는 연계 신호, repeatRootHits는 동일 기술·원본에서 첫 타를 제외한 후속 타수다. 다단 공격도 포함하므로 중복 판정 오류를 뜻하지 않는다.',
 '유효 기회 중 전체 미발동 '+missing.length+'종. '+missing.map(r=>r[0]).join(', '),
 table(['미발동률 상위','유효','미발동','비율'],missed.slice(0,12).map(r=>[r[0],r[3],r[5],r[6]])),
 '### 철퇴 Lv.15 B',
 '앞 두 줄은 동일 32경기에 B를 고정한 대조 실험이다. 뒤는 임의 혼합에서 B를 고른 경우만 남겼다.',
 table(['조건','선택','미발동','비율'],mace),
 '### 차원 출구',
 '일반 상대 중 출구 공격 exit·breach·aftergate·reentry가 실제 생성된 원본만 분모다. 이동, 입구 덫, 단순 전이, 경고를 제외했다. 같은 원본의 첫 양수 피해가 생성 후 15틱 이내이면 성공이다.',
 table(['표본·반복','경기','승률','출구','15틱 적중','비율'],split),
 '### 소환 Lv.15',
 '두 혼합 표본에서 해당 선택을 보유한 경기 전체다. 표식은 발동 시점에 활성 scent가 있는지로 확인했다.',
 table(['방향','선택','승률','발동','B 무표식','무표식 피해'],summons),
 '파동 '+beam.length+'경기 중 기본 발사 동일 루트의 추가 적중 '+sum(beam.map(x=>x.groups.beam||0))+'타, 증강과 영역을 포함한 동일 원본·기술의 추가 적중 '+sum(beam.map(x=>sum(Object.entries(x.groups).filter(([k])=>k.startsWith('v3:beam:')||k==='beam').map(([,n])=>n))))+'타. 불꽃의 첫 벽 충전부터 소비까지를 한 기회로 센 '+sum(fire.map(x=>x.charges||0))+'회 중 불길 타격 '+sum(fire.map(x=>x.chargedHits||0))+'회. 수정은 상대의 반사 가능 탄환이 관측되지 않은 '+crystal.length+'경기에서 반사·몸체·벽을 제외한 평균 기술 피해 '+avg(crystal.map(direct))+'였다.'
];
writeFileSync(out+'balance.md',section.map(s=>s.trimEnd()).join('\n\n')+'\n');
console.log({mace,split,summons,missing:missing.length});

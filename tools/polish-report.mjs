// Usage and seed selection in docs/evidence-v3.4.1/README.md
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {SIGNATURE_CLASSES,SIGNATURE_HIDDEN_CLASSES as hidden} from '../packages/content/signature-v3.js';
const out='docs/evidence-v3.4.1/',dir='artifacts/v341/';
mkdirSync(out,{recursive:true});
const jobs=Object.keys(SIGNATURE_CLASSES), stages=['before','after'];
const sum=(a,fn)=>a.reduce((s,x)=>s+Number(fn(x)),0);
const pct=(n,d)=>d?(100*n/d).toFixed(1):'-';
const rate=a=>pct(sum(a,x=>x.win),a.length);
const files={},trials=['stage,lv,lv2,a,b,rep,swap,seed,p,q,d,e,winner,ko,ticks,gap,first,hits,body,wall,events'];
function read(label){
 if(files[label])return files[label];
 const {results:rows,info}=JSON.parse(readFileSync(dir+label+'.json'));
 const csv=readFileSync(dir+label+'.csv','utf8').trim().split(/\r?\n/).slice(1);
 assert.equal(rows.length,csv.length);
 const keys=csv.map(r=>r.split(',').slice(0,11).join(','));
 if(label.startsWith('before')||label.startsWith('after')){
   trials.push(...csv.map(r=>label+','+r));
   assert.equal(rows.length,info.mode.startsWith('20')?1088:4352);
   assert.equal(info.combatVersion,label.startsWith('before')?'3.4.0':'3.4.1');
 }
 if(!label.startsWith('before')){
   const old=read('before'+info.mode);
   const mask=new Set(keys);
   assert.deepEqual(keys,old.keys.filter(k=>mask.has(k)));
 }
 const actors=rows.flatMap(r=>['p','q'].map(id=>{
   const b=r.stat[id],opp=r.stat[id==='p'?'q':'p'].job;
   return {...b,opp,win:r.side===id,ticks:r.ticks,ko:r.ko};
 }));
 return files[label]={actors,keys,rows,info};
}
function save(name,rows){writeFileSync(out+name,rows.join('\n')+'\n');}
const md=['# 동일 대진 전후 비교','',
 '좌우를 바꾼 두 판은 같은 시드의 대응 관측이다. 승률은 %, 피해는 상대 HP가 실제로 감소한 양이다. 별도 표기가 없으면 전후는 v3.4.0과 PR 코드다.','',
 '## 번개볼 · 일반 11종 상대','',
 '| 조건 | 전체 704 | Lv.9 | Lv.15 | Lv.16 | Lv.19 | Lv.15 돌진 시전 | 양수 타격 |','|---|---:|---:|---:|---:|---:|---:|---:|'];
const detail=['stage,level,job,ability,matches,casts,hits,extraHitsSameRoot,matchesWithoutDamage,damageHP'];
function record(label,arr,k){
 const casts=sum(arr,a=>a.fired[k]||0),hits=sum(arr,a=>a.attacks[k]?.n||0);
 const repeat=sum(arr,a=>a.groups[k]||0),hp=sum(arr,a=>a.attacks[k]?.sum||0);
 detail.push([label,arr[0]?.level,arr[0]?.job,k,arr.length,casts,hits,repeat,sum(arr,a=>!a.attacks[k]),hp.toFixed(1)].join(','));
 return {casts,hits,repeat,hp};
}
const ordinary=stage=>['fixed','fresh'].flatMap(mode=>read(stage+(!stages.includes(stage)&&mode==='fixed'?'':mode)).actors);
for(const [stage,title] of Object.entries({before:'1.00',bolt108:'1.08',bolt110:'1.10',bolt112:'1.12',lead:'1.08 + 3틱 선행',after:'PR 통합'})){
 const set=ordinary(stage).filter(a=>a.job==='bolt'&&!hidden.includes(a.opp));
 assert.equal(set.length,704);
 const cells=[title,rate(set)];
 let dash;
 for(const lv of [9,15,16,19]){
   const part=set.filter(a=>a.level===lv);
   assert.equal(part.length,176);
   cells.push(rate(part));
   const d=record(stage,part,'dash');
   if(lv===15)dash=d;
   for(const key of ['6:c','15:a','15:b','15:c']){
     const [l,pick]=key.split(':');
     if(lv>=Number(l))record(stage,part.filter(a=>a.picks[l]===pick),'v3:bolt:'+key);
   }
 }
 md.push('| '+[...cells,dash.casts,dash.hits].join(' | ')+' |');
}
md.push('','[돌진·6C·15ABC 및 초월의 시전과 실제 피해](attacks.csv)에서 시전과 피해를 분리했다. 다단 히트 수는 적중한 시전 수와 다르다.','',
 '## 직업별 전후 승률','',
 '일반 열은 일반 상대만, 초월 열은 동직업을 제외한 전체 상대다. 각 초월 열은 직업당 128전이다. hold는 후보 선택에 쓰지 않은 추가 시드다.','',
 '| 직업 | 일반 | Lv.20 고정 | Lv.20 비교 | Lv.20 hold |','|---|---:|---:|---:|---:|');
const modes=['20','20fresh','20hold'];
const sets=stages.map(s=>[ordinary(s),...modes.map(m=>read(s+m).actors)]);
const allSeeds=new Set();
for(const m of ['fixed','fresh',...modes]){
 const keys=read('before'+m).keys;
 const seeds=new Set(keys.map(key=>key.split(',')[6]));
 assert.equal(seeds.size,keys.length/2);
 for(const seed of seeds){assert.ok(!allSeeds.has(seed));allSeeds.add(seed);}
}
const levels=['stage,job,level,opponents,matches,wins,winPct'];
for(const job of jobs){
 const line=[job];
 for(let i=0;i<4;i++){
   line.push(sets.map((set,j)=>{
     const group=set[i].filter(a=>a.job===job&&(i||!hidden.includes(a.opp)));
     for(const lv of i?[20]:[9,15,16,19]){
       const x=group.filter(a=>a.level===lv);
       levels.push([stages[j]+(modes[i-1]||''),job,lv,i?'all':'normal',x.length,sum(x,a=>a.win),rate(x)].join(','));
     }
     return rate(group);
   }).join(' → '));
 }
 md.push('| '+line.join(' | ')+' |');
}
save('levels.csv',levels);
const abc=['stage,job,dir,games,wins,winPct,casts,noCast,positiveHits,extraHitsSameRoot,noDamage,damagePerCast,ko,meanSeconds'];
const waves=['stage,ability,wave,positiveHits,damageHP'];
md.push('','## 기술 한 개씩 바꾼 시험','',
 '두 시드 묶음의 해당 방향만 합산했다. 이 단계에서 다른 직업과 번개 계수는 기준 버전을 유지했다.','',
 '| 후보 | 경기 | 승수 | 시전당 피해 |','|---|---:|---:|---:|');
for(const [label,job,d] of [['maceA','mace','a'],['maceC','mace','c'],['swarm','summoner','b'],['giant','summoner','c'],['sun','crimson','a'],['flight','crimson','c']]){
 const data=['before',label].map(s=>modes.slice(0,2).flatMap(m=>read(s+m).actors).filter(a=>a.job===job&&a.picks[20]===d));
 assert.equal(data[0].length,data[1].length);
 const id='v3:'+job+':20:'+d;
 const row=data.map((g,i)=>record(i?label:label+'-baseline',g,id));
 md.push('| '+[label,data[0].length,data.map(g=>sum(g,a=>a.win)).join(' → '),row.map(x=>(x.hp/x.casts).toFixed(1)).join(' → ')].join(' | ')+' |');
}
md.push('','## 종료 및 초월 시전 누락','',
 '| 조건 | 경기 | KO | 평균 초 | 3초 미만 | 초월 미시전 인원 |','|---|---:|---:|---:|---:|---:|');
for(const mode of ['fixed','fresh',...modes])for(const stage of stages){
 const name=stage+mode,{actors,rows}=read(name);
 let missing=0;
 if(modes.includes(mode))for(const j of jobs)for(const d of 'abc'){
   const arr=actors.filter(a=>a.job===j&&a.picks[20]===d),id='v3:'+j+':20:'+d;
   const x=record(name,arr,id),noCast=sum(arr,a=>!a.fired[id]);missing+=noCast;
   abc.push([name,j,d,arr.length,sum(arr,a=>a.win),rate(arr),x.casts,noCast,x.hits,x.repeat,
     sum(arr,a=>!a.attacks[id]),(x.hp/x.casts).toFixed(1),sum(arr,a=>a.ko),(sum(arr,a=>a.ticks)/60/arr.length).toFixed(2)].join(','));
   for(const k of new Set(arr.flatMap(a=>Object.keys(a.waves||{}))))
     waves.push([name,id,k,sum(arr,a=>a.waves?.[k]?.n||0),sum(arr,a=>a.waves?.[k]?.sum||0).toFixed(1)].join(','));
 }
 md.push('| '+[name,rows.length,sum(rows,r=>r.ko),(sum(rows,r=>r.ticks)/60/rows.length).toFixed(2),sum(rows,r=>r.ticks<180),modes.includes(mode)?missing:'—'].join(' | ')+' |');
}

md.push('','## 선택 후 미발동','',
 'v3.4 activation.csv와 같은 fixed + fresh + 20 표본이다. Lv.18 분모는 실제 개방, Lv.12 분모는 해당 카드 선택이다. 마지막 두 열은 Lv.18 자연 종료 또는 Lv.12의 다음 틱이 있는 실제 벽꿍만 따로 센다.','',
 '| 조건 | 선택 | 분모 | 미발동 | 미발동률 | 조건 충족 | 이 중 발동 |','|---|---:|---:|---:|---:|---:|---:|');
for(const id of ['v3:bolt:18:c','v3:mace:18:c','v3:mace:12:a','v3:prism:18:b','v3:mace:15:b']){
 const [,job,l,d]=id.split(':');
 for(const stage of stages){
   const all=[...ordinary(stage),...read(stage+'20').actors].filter(a=>a.level>=+l&&a.job===job&&a.picks[l]===d);
   const part=all.filter(a=>l!=='18'||a.opened);
   const eligible=part.filter(a=>l==='18'?a.close==='elapsed':l==='12'?a.slamTick<a.ticks:false);
   const misses=sum(part,a=>!a.fired[id]);
   md.push('| '+[stage+' '+id,all.length,part.length,misses,pct(misses,part.length),l==='15'?'—':eligible.length,l==='15'?'—':sum(eligible,a=>!!a.fired[id])].join(' | ')+' |');
 }
}
const matrix=['stage,job,opponent,games,wins,rate'];
for(const stage of stages)for(const j of hidden)for(const k of hidden)if(j!==k){
 for(const mode of ['normal','20','20fresh','20hold']){
   const group=(mode==='normal'?ordinary(stage):read(stage+mode).actors).filter(a=>a.job===j&&a.opp===k);
   matrix.push([stage+mode,j,k,group.length,sum(group,a=>a.win),rate(group)].join(','));
 }
}
save('hidden.csv',matrix);
save('attacks.csv',detail);
save('transcend.csv',abc);
save('waves.csv',waves);
save('balance.md',md);
writeFileSync(out+'trials.csv.gz',gzipSync(trials.join('\n')+'\n'));
writeFileSync(out+'digests.json',JSON.stringify(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,v.info.digest])),null,2)+'\n');
console.log(trials.length-1,'duels,',allSeeds.size,'seeds');

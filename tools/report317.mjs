// Usage: node tools/report317.mjs docs/evidence-v3.17.0/final artifacts/v317/run...
// Evaluation is read-only. Additional runs replace only matching fixtures (group, seed, side).
import {mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {strict as assert} from 'node:assert';
import {ids,fixtures,lanes,swap} from './fixtures317.mjs';
const [dir,...runs]=process.argv.slice(2);
mkdirSync(dir,{recursive:true});
const data=file=>readFileSync(new URL('../docs/evidence-v3.17.0/'+file,import.meta.url),'utf8').trim().split(/\r?\n/).slice(1).map(s=>s.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x=>x.replace(/^"|"$/g,'')));
const baseline=data('Baseline_v3.16.1_Duel_990.csv');
const ref=data('Ball_Matrix_45.csv');
const previous=ids.map(k=>ref.find(s=>s[2]===k));
const name=i=>previous[i][1];
const fmt=x=>{assert.ok(Number.isFinite(x));return Number(x.toFixed(2));};
const sum=(xs,f)=>xs.reduce((a,x)=>a+Number(f(x)||0),0);
const pct=(x,n)=>n?fmt(100*x/n):'';
const mean=(x,n)=>n?fmt(x/n):'';
const rate=xs=>pct(sum(xs,x=>x.win),xs.length);
const csv=(file,rows)=>writeFileSync(dir+'/'+file+'.csv','\ufeff'+rows.map(row=>row.map(v=>{
 const s=String(v??'');return /[",\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
}).join(',')).join('\n')+'\n');
const lines=[['묶음','공','ID','Lv','출전','승','승률 %','조건 지표','조건 경기','조건 횟수','발생률 %','승리 중 발생 %','발생 후 승률 %','미발생 경기','미발생 승률 %','열세 발동','열세 역전승','평균 발동 초','평균 잔여 HP %','잔여 시간 초','발동 뒤 유효타 경기','첫 후속타 초','이후 타수','경기 마지막 2초 발동','후속타 및 KO 마무리 동시 관측','기술 피해 비중 %','유효 기술타 경기 %','기술 유효타','기술 피해','총 실피해','평균 초','p95 초','시간 판정 %','동시 KO','3골승','총 골','득점 탈락','한쪽 30표본 미만','보호·최대운동량 틱 %','최대 순간 이벤트','스킬·생성 이벤트','조건 달성 뒤 승','미달성 승','검증 시드 기술 공개 경기 %','공개 루트','피해 연결 루트','동일 루트 연결 %']];
const actions=['화염 충돌','얼음 파동','돌진','벽꿍','개화','검기','출구 공격','그림자 협공','수정 파편','빔','3쿠션','기계 공격','백색광','붕괴','시간 잔향','연속 주먹 계열','공간 제어','연타 완주','반격','충각','몸통 타격','벽꿍','팽창','벽꿍','황금장방형','흡혈','폭발','같은 물결 귀환','주사위 발사','강한 벽 충격','최대 운동량','포자 독','합체','14종 완성','스코프 명중','최대 열기','연속 급소','만개','폼 전환','일치 인쇄','방전','정면돌파','정권','트리플 이상','득점'];
const paths=[['묶음','공','빌드 i','경기','승률 %','조건 발생 %','유효 기술타 경기 %','기술 피해 %','조건 달성 승률 %','미달성 승률 %','Lv','각성','초월','생존 초','조건 횟수','조건 경기 중 기술 유효타 동반 %']];
const all={}, byKind=[['묶음','공','종류','이벤트 또는 피해 원인','발생 경기','횟수 또는 실피해 합','실피해 비중 %','KO 전 마지막 타격','마지막 타격 비중 %']];
const paired=[['x','y','공 X','공 Y','기준 X승','패치 X승','차이 %p','Lv10 X승','Lv16 X승','Lv20 X승','Lv23 X승','기준 평균 초','패치 평균 초','KO','동시 KO 판정','시간 판정','세 골 승리','독립 X승']];
const pairs=new Map(),totals={};
const files=runs.flatMap(d=>readdirSync(d).filter(f=>f.endsWith('.json.gz')).map(f=>[d+'/'+f,f.replace(/-\d+\.json\.gz$/,'')]));
const groups=['duel','A','B','BW','new-duel','new-A','new-B','lanes'];
for(const g of groups){
 const matches=new Map();
 for(const [file,group] of files)if(g===group){
  for(const m of JSON.parse(gunzipSync(readFileSync(file)))){
   const key=m.seed+':'+m.flip;
   assert.equal(m.rows.filter(r=>r.win).length,m.rows.length/2,key);
   matches.set(key,m);
  }
 }
 if(!matches.size)continue;
 if(process.env.STRICT){
  const schedule=[...fixtures(g.replace('new-',''),g.startsWith('new-'))];
  assert.equal(matches.size,schedule.length*2,g);
  for(const job of schedule)for(const flip of [0,1]){
   const m=matches.get(job.seed+':'+flip);assert.ok(m,'missing '+g+' '+job.seed);
   assert.equal(m.L,job.L);
   assert.deepEqual(m.rows.map(r=>[r.i,r.idx]),flip?swap(job.p):job.p);
  }
 }
 const list=Array.from(matches.values()),rows=ids.map(()=>[]);
 for(const m of list){
  if(g==='duel'||g==='new-duel'){
   const [l,h]=m.rows[0].i<m.rows[1].i?m.rows:[m.rows[1],m.rows[0]],k=l.i+'-'+h.i;
   if(!pairs.has(k))pairs.set(k,{wins:0,other:0,n:0,otherN:0,L:{10:0,16:0,20:0,23:0},time:0});
   const p=pairs.get(k);
   if(g==='duel'){
    p.n++;p.wins+=l.win;p.L[m.L]+=l.win;p.time+=m.t;p[m.reason]=(p[m.reason]||0)+1;
   }else{p.otherN++;p.other+=l.win;}
  }
  for(const r of m.rows)rows[r.i].push({...r,L:m.L,t:m.t,end:m.reason,max:m.maxEvents});
 }
 const reasons={};for(const m of list)reasons[m.reason]=(reasons[m.reason]??0)+1;
 totals[g]={games:list.length,meanSeconds:fmt(sum(list,m=>m.t)/list.length/60),maxTickEvents:Math.max(...list.map(m=>m.maxEvents)),reasons};
 console.log(g,totals[g].games,totals[g].meanSeconds);
 all[g]=[];
 for(const [i,rs] of rows.entries()){
   if(!rs.length)continue;
   const kind=new Set(rs.flatMap(r=>Object.keys(r.kinds)));
   const cue=new Set(rs.flatMap(r=>Object.keys(r.cue)));
   const finish=sum(rs,r=>sum(Object.keys(r.cue),k=>k.startsWith('last-')?r.cue[k]:0));
   for(const k of [...kind].sort()){
    const amt=sum(rs,r=>r.kinds[k]),last=sum(rs,r=>r.cue['last-'+k]);
    byKind.push([g,name(i),'피해',k,rs.filter(r=>r.kinds[k]).length,fmt(amt),pct(amt,sum(rs,r=>r.damage)),last,pct(last,finish)]);
   }
   for(const k of [...cue].sort())if(!k.startsWith('last-'))byKind.push([g,name(i),'신호',k,rs.filter(r=>r.cue[k]).length,sum(rs,r=>r.cue[k]),'','','']);
   for(let j=0;j<6;j++)for(const level of (g.includes('duel')?[0,10,16,20,23]:g==='lanes'?[23]:[0])){
    const build=rs.filter(r=>r.idx===j&&(!level||r.L===level));
    if(build.length)paths.push([g,name(i),j,build.length,rate(build),pct(build.filter(r=>r.at).length,build.length),pct(build.filter(r=>r.land).length,build.length),pct(sum(build,r=>r.skill),sum(build,r=>r.damage)),rate(build.filter(r=>r.at)),rate(build.filter(r=>!r.at)),
      level||'전체',level>=16?'AB'[j%2]:'',level>=20?lanes[j][6].toUpperCase():'',
      mean(sum(build,r=>r.alive),60*build.length),sum(build,r=>r.count),
      pct(build.filter(r=>r.at&&r.land).length,build.filter(r=>r.at).length)]);
   }
   all[g][i]={};
   for(const L of [0,10,16,20,23]){
    const set=(L?rs.filter(r=>r.L===L):rs).sort((a,b)=>a.t-b.t),n=set.length;
    if(!n)continue;
    const yes=set.filter(r=>r.at),no=set.filter(r=>!r.at),w=sum(set,r=>r.win);
    const hits=yes.filter(r=>r.first),goals=set.filter(r=>r.win&&r.end==='golden_goal').length;
    const tim=set.filter(r=>r.end==='decision_time'),behind=yes.filter(r=>r.behind);
    const actionWins=i===44&&(g.includes('duel')||g==='lanes')?goals:sum(yes,r=>r.win);
    const post=yes.filter(r=>Object.keys(r.cue).some(k=>k.startsWith('last-'))&&r.first);
    const skill=pct(sum(set,r=>r.skill),sum(set,r=>r.damage));
    all[g][i][L]={n,w,rate:rate(set),event:pct(yes.length,n),yes:rate(yes),no:rate(no),skill,goals,timeout:pct(tim.length,n),
     few:Math.min(yes.length,no.length)<30,at12:set.filter(r=>r.pantry===12&&!r.left).length,at13:set.filter(r=>r.pantry===13&&!r.left).length,
     triggerWins:pct(actionWins,w),after:sum(yes,r=>r.after),outs:sum(set,r=>r.outs)};
    lines.push([g,name(i),ids[i],L||'전체',n,w,rate(set),actions[i],yes.length,sum(yes,r=>r.count),pct(yes.length,n),pct(actionWins,w),rate(yes),no.length,rate(no),behind.length,sum(behind,r=>r.win),
     mean(sum(yes,r=>r.at),60*yes.length),mean(sum(yes,r=>r.hp),yes.length),mean(sum(yes,r=>r.t-r.at),60*yes.length),hits.length,mean(sum(hits,r=>r.first-r.at),60*hits.length),sum(yes,r=>r.after),yes.filter(r=>r.t-r.at<120).length,post.length,skill,pct(set.filter(r=>r.land).length,n),sum(set,r=>r.land),fmt(sum(set,r=>r.skill)),fmt(sum(set,r=>r.damage)),mean(sum(set,r=>r.t),n*60),fmt(set[Math.ceil(n*.95)-1].t/60),pct(tim.length,n),set.filter(r=>r.end==='decision_double_ko').length,goals,sum(set,r=>r.goals),sum(set,r=>r.outs),Math.min(yes.length,no.length)<30?'주의':'',
     [20,30].includes(i)?pct(sum(set,r=>r.arm),sum(set,r=>r.alive)):'',Math.max(...set.map(r=>r.max)),sum(set,r=>r.opportunities),sum(yes,r=>r.win),sum(no,r=>r.win),...(!g.startsWith('new-')||i>=20&&i!==23?['','','','']:[pct(set.filter(r=>r.releases).length,n),sum(set,r=>r.releases),sum(set,r=>r.connected),pct(sum(set,r=>r.connected),sum(set,r=>r.releases))])]);
   }
 }
}
if(process.env.STRICT)assert.equal(Object.keys(all).length,groups.length);
if(all.duel){
 for(const [x,y,left,right,,,,wins,,,,,,,,time] of baseline){
   const p=pairs.get(x+'-'+y);
   if(!p)continue;
   if(process.env.STRICT){assert.equal(p.n,48);assert.equal(p.otherN,48);}
   paired.push([x,y,left,right,wins,p.wins,fmt(100*(p.wins/p.n-wins/48)),...Object.values(p.L),time,mean(p.time,p.n*60),p.ko??0,p.decision_double_ko??0,p.decision_time??0,p.golden_goal??0,p.otherN?p.other:'']);
 }
 csv('pairs',paired);
}
csv('classes',lines);
csv('builds',paths);
csv('sources',byKind);
writeFileSync(dir+'/overview.json',JSON.stringify({ids,totals,all},null,1)+'\n');
const csvRows=[['분류','공','1대1 전','후','%p','10','16','20','23','검증','듀오A 전','후','B 전','후','검증 A','검증 B','흑백','플랜 대리지표','발생 %','달성 승률','미달 승률','승리 중 달성 %','기술 피해 %','경고']];
for(const [i,id] of ids.entries()){
 const r=previous[i],duel=all.duel?.[i],ratio=g=>all[g]?.[i]?.[0]?.rate??'';
 const value=duel?.[0]||{},levels=[10,16,20,23].map(n=>duel?.[n]?.rate??'');
 const diff=duel?fmt(value.rate-r[4]):'';
 const alerts=[];
 if(duel&&Math.abs(diff)>=5)alerts.push('변화');
 if(duel&&(value.rate<40||value.rate>60))alerts.push('1대1');
 if(duel&&Math.max(...levels)-Math.min(...levels)>=15)alerts.push('레벨');
 if(all.A&&all.B&&(Math.max(ratio('A'),ratio('B'))<40||Math.min(ratio('A'),ratio('B'))>60))alerts.push('듀오');
 if(value.few)alerts.push('n<30');
 csvRows.push([r[0],r[1],r[4],value.rate,diff,...levels,ratio('new-duel'),r[9],ratio('A'),r[10],ratio('B'),ratio('new-A'),ratio('new-B'),ratio('BW'),actions[i],value.event,value.yes,value.no,value.triggerWins,value.skill,alerts.join(' ')]);
}
csv('changes',csvRows);
const table=csvRows.map(row=>'| '+row.map(x=>x??'').join(' | ')+' |');
table.splice(1,0,'|'+csvRows[0].map(()=>'---').join('|')+'|');
writeFileSync(dir+'/README.md','# 공별 승리 조건과 대전 결과\n\n승률과 피해 비중의 단위는 %다. 10·16·20·23은 현재 단계별 승률, 검증은 분리 시드다. 각 공의 조건은 대표 행동 발생을 기록한 관찰 지표다. 조건이 일찍 성립하기 전에 경기가 끝난 경우를 포함하므로 인과관계로 해석할 수 없다. 골든의 승리 중 달성은 3골 판정승만 센다. 빈칸은 분모가 0인 경우다.\n\n'+table.join('\n')+'\n');

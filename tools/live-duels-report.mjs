// Run from the candidate checkout after all four phases of tools/live-duels.mjs.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {SIGNATURE_META,SIGNATURE_CLASSES} from '../packages/content/signature-v3.js';
import {PROTOCOL_VERSION} from '../packages/protocol/index.js';
import {REPLAY_FRAME_ENCODING} from '../packages/replay/frame-codec.js';

const [base,input,out,dest='docs/evidence-v3.5.0']=process.argv.slice(2);
assert(base&&input&&out);
const read=f=>readFileSync(f,'utf8');
const file=f=>join(out,f);
const load=f=>JSON.parse(read(file(f+'.json')));
const sha=s=>createHash('sha256').update(s).digest('hex');
const sourceHash=path=>sha(read(path).replaceAll('\r',''));
const csv=f=>{
  const [header,...lines]=read(f).trim().split(/\r?\n/);
  const keys=header.split(',');
  return lines.map(s=>Object.fromEntries(s.split(',').map((v,i)=>[keys[i],v])));
};
const meta=load('checksums');
assert.equal(meta.version,process.version);
assert.equal(meta.platform,process.platform);
assert.equal(meta.arch,process.arch);
for(const [f,h] of Object.entries(meta.input))assert.equal(sha(read(join(input,f))),h);
const finishers='packages/sim/signature-finishers.js';
assert.equal(sourceHash(finishers),meta.engine.proposal);
assert.equal(sourceHash(join(base,finishers)),meta.engine.base);
const baseline='9c2e4e72735037c50aac03b5d60e672f6c0c9aef';
function sourceTree(root){
  const files=['packages/sim','packages/content','packages/replay'].flatMap(d=>
    readdirSync(join(root,d),{recursive:true}).filter(f=>f.endsWith('.js')).map(f=>d+'/'+f.replaceAll('\\','/'))).sort();
  const hash=createHash('sha256');
  for(const f of files)hash.update(f+'\n'+read(join(root,f)).replaceAll('\r','')+'\n');
  return hash.digest('hex');
}
const sources={base:sourceTree(base),proposal:sourceTree(file('proposal')),product:sourceTree('.')};
assert.equal(sources.base,'b2c80a0aef16597e89d566963863948714e47bc29548913be62eb9938eac175b');
assert.equal(sources.proposal,sources.product);
const protocol=Number(read(join(base,'packages/protocol/index.js')).match(/PROTOCOL_VERSION\s*=\s*(\d+)/)[1]);
const inputs=['lv','lv2','a','b','rep','swap','seed','p','q','d','e'];
const refs=csv(join(input,'matches.csv'));
const key=m=>[m.tag,m.seed,m.swap].join('/');
const native=new Map(csv(join(input,'node388.csv')).map(m=>[key(m),m]));
const jobIds=Object.keys(SIGNATURE_CLASSES);
const skills={crimson:'phoenix-flight',summoner:'giant'};
const names={crimson:'불꽃 C',summoner:'소환 C'};
const gridTags=['20','20fresh','20hold'];
const tags=[...gridTags,'extra'];
const versions=['base','proposal'];
const sameInputs=(m,n)=>inputs.every(k=>m[k]===n[k]);
const affected=(m,id)=>(m.a===id&&m.p.endsWith('c'))||(m.b===id&&m.q.endsWith('c'));
const targeted=m=>Object.keys(skills).some(id=>affected(m,id));
const hashes={},builds={};
function fetch(label,reference){
  const {info,results}=load(label);
  const frames=csv(file(label+'.csv'));
  assert.equal(frames.length,results.length);
  if(reference){
    assert.equal(reference.length,frames.length);
    assert.ok(reference.every((m,i)=>sameInputs(m,frames[i])),label+' schedule');
  }
  const {digest,label:reported,mode,...build}=info;
  assert.equal(label,reported);
  const variant=label.split('-')[0];
  if(variant==='proposal')assert.deepEqual(build,SIGNATURE_META);
  builds[variant]??=build;
  assert.deepEqual(build,builds[variant]);
  assert.equal(digest,sha(results.map(r=>r.digest).join('')));
  hashes[label]={n:frames.length,digest,inputs:sha(frames.map(m=>inputs.map(k=>m[k]).join(',')).join('\n'))};
  return {frames,results};
}
function pair(tag,reference){
  const x=fetch('base-'+tag,reference),y=fetch('proposal-'+tag,x.frames);
  return x.frames.map((m,i)=>({...m,tag,base:x.results[i],proposal:y.results[i]}));
}
const main=tags.flatMap(tag=>pair(tag,refs.filter(m=>m.tag===tag)));
assert.ok(main.every((m,i)=>key(m)===key(refs[i])));
assert.equal(main.length,4800);
const grid=main.filter(m=>m.tag!=='extra');
const extra=main.filter(m=>m.tag==='extra');
const control=grid.filter(m=>!targeted(m));
assert.equal(control.length,3004);
const focus=grid.filter(targeted);
const repeat=pair('repeat',refs);
const checkRepeated=(first,next)=>{
  for(const [i,m] of first.entries())for(const v of versions){
    const {replayBytes,...r}=next[i][v];
    assert.deepEqual(r,m[v],key(m)+' '+v);
  }
};
checkRepeated(main,repeat);
checkRepeated(focus,pair('focus',focus));
for(const [variant,id] of [['flight','crimson'],['giant','summoner']]){
  const subset=main.filter(m=>affected(m,id));
  const {results}=fetch(variant+'-isolated',subset);
  for(const [i,m] of subset.entries())m[id]=results[i];
}
const casts=s=>s.fired['v3:'+s.job+':20:'+s.picks[20]]||0;
const hits=s=>s.attacks['v3:'+s.job+':20:'+s.picks[20]]||{n:0,sum:0};
const count=(rows,test)=>rows.filter(test).length;
const sum=(rows,f)=>rows.reduce((a,m)=>a+f(m),0);
const rate=(n,d)=>(100*n/d).toFixed(2);
const pp=(a,b,n)=>(b>a?'+':'')+rate(b-a,n);
const newOnly=(rows,id)=>rows.filter(m=>m.tag==='extra'?m.a===id:affected(m,id));
const wins=(rows,v,id)=>count(rows,m=>m[v].winner===id);
const changed=(rows,v,id,won)=>count(rows,m=>(m.base.winner===id)===won&&(m[v].winner===id)!==won);
const unchanged=rows=>assert.ok(rows.every(m=>m.base.digest===m.proposal.digest&&m.base.side===m.proposal.side));
unchanged(control);
for(const m of control)assert.deepEqual(m.base,m.proposal);
const guards={};
function audit(rows,label){
  guards[label]={};
  for(const v of versions){
    const r=rows.map(m=>m[v]);
    const players=r.flatMap(d=>Object.values(d.stat)).filter(s=>s.level===20);
    const data=guards[label][v]={games:r.length,ko:sum(r,x=>x.ko),ticksMin:Math.min(...r.map(x=>x.ticks)),
      under3s:count(r,x=>x.ticks<180),selected:players.length,missed:count(players,s=>!casts(s)),
      positiveHits:sum(r,x=>x.ultimateHits),unwarned:sum(r,x=>x.unwarned),maxEvents:Math.max(...r.map(x=>x.events))};
    if(label==='20+extra'){
      const bytes=repeat.map(m=>m[v].replayBytes);
      data.maxRecordBytes=Math.max(...bytes);
      assert.ok(data.maxRecordBytes>0&&data.maxRecordBytes<=2097152);
      assert.ok(bytes.every(Number.isInteger));
    }
    assert.equal(data.under3s+data.missed+data.unwarned,0);
  }
}
audit(main,'20+extra');
const lower=[];
for(const tag of ['fixed','fresh']){
  const rows=pair(tag);
  audit(rows,tag);
  unchanged(rows);
  for(const lv of ['9','15','16','19']){
    const part=rows.filter(m=>m.lv===lv);
    assert.equal(part.length,1088);
    lower.push([tag,lv,part.length,sum(part,m=>m.base.hits),sum(part,m=>m.base.ko)]);
  }
}
const gaps=[];
for(const tag of ['20v19','15v19']){
  const rows=pair(tag);
  audit(rows,tag);
  unchanged(tag==='20v19'?rows.filter(m=>!skills[m.a]||!m.p.endsWith('c')):rows);
  const n=rows.length;
  const [b,p]=versions.map(v=>count(rows,m=>m[v].side==='p'));
  gaps.push([tag,n,b,rate(b,n)+'%',p,rate(p,n)+'%',pp(b,p,n),count(rows,m=>m.base.side!==m.proposal.side)]);
}
const headings=['set','class','choice','variant','games','wins','win_pct','win_to_loss','loss_to_win',
  'casts','positive_hits','damage','damage_per_cast','wave','wave_hits','wave_damage'];
const totals=[headings],byOpponent=[['class','opponent','swap','games','base_wins','isolated_wins','proposal_wins','win_to_loss','loss_to_win']];
const selected=[];
function summarize(set,rows,id,choice,v){
  const part=rows.filter(m=>(m.a===id?m.p:m.q).endsWith(choice));
  const n=part.length,w=wins(part,v,id);
  const s=part.map(m=>m[v].stat[m.a===id?'p':'q']);
  assert.ok(n&&s.every(x=>x.job===id&&x.picks[20]===choice));
  const wave=choice==='c'&&skills[id]||'';
  const direct=m=>m.waves?.['signature-'+wave]??{n:0,sum:0};
  const c=sum(s,casts),damage=sum(s,m=>hits(m).sum);
  const row=[set,id,choice.toUpperCase(),v,n,w,rate(w,n),changed(part,v,id,true),changed(part,v,id,false),
    c,sum(s,m=>hits(m).n),damage.toFixed(1),(damage/c).toFixed(2),wave,wave?sum(s,m=>direct(m).n):'',wave?sum(s,m=>direct(m).sum).toFixed(1):''];
  totals.push(row);
  if(wave&&['grid','extra'].includes(set)&&v!==id)selected.push([set,names[id],v,...row.slice(9,13),...row.slice(14)]);
}
for(const [set,sample] of [['grid',grid],...tags.map(tag=>[tag,main.filter(m=>m.tag===tag)])]){
  for(const id of set==='extra'?Object.keys(skills):jobIds){
    const rows=sample.filter(m=>set==='extra'?m.a===id:m.a===id||m.b===id);
    for(const choice of set==='extra'?'c':'abc'){
      for(const v of versions)summarize(set,rows,id,choice,v);
      if(skills[id]&&choice==='c')summarize(set,rows,id,choice,id);
    }
  }
}
const decisions=[];
for(const id of Object.keys(skills)){
  const goal=id==='crimson'?-1:1;
  for(const [label,rows] of [['extra',newOnly(extra,id)],['grid',newOnly(grid,id)],...gridTags.map(tag=>[tag,newOnly(grid.filter(m=>m.tag===tag),id)])]){
    const n=rows.length;
    const [before,alone,after]=['base',id,'proposal'].map(v=>wins(rows,v,id));
    const value=(w)=>w+' ('+rate(w,n)+'%)';
    decisions.push([names[id],label,n,value(before),value(alone),value(after),pp(before,after,n),
      changed(rows,'proposal',id,true),changed(rows,'proposal',id,false)]);
    for(const w of [alone,after]){
      if(label==='grid')assert.ok((w-before)*goal>0);
      if(label==='extra'){
        assert.equal(n,768);
        const delta=100*(w-before)*goal/n;
        assert.ok(delta>=1&&delta<=6);
      }
    }
  }
  for(const opponent of jobIds.filter(j=>j!==id))for(const swap of ['0','1']){
    const sample=extra.filter(m=>m.a===id&&m.b===opponent&&m.swap===swap);
    assert.equal(sample.length,24);
    byOpponent.push([id,opponent,swap,sample.length,...['base',id,'proposal'].map(v=>wins(sample,v,id)),
      changed(sample,'proposal',id,true),changed(sample,'proposal',id,false)]);
  }
}
const fields=['winner','ticks','reason','p_casts','q_casts'];
const measurements=m=>[m.winner,m.ticks,m.reason,casts(m.stat.p),casts(m.stat.q)].map(String);
const expected=(m,v)=>fields.map(k=>m[v+'_'+k]);
const compare=[['tag','seed','swap','reference','variant',...fields.map(k=>'expected_'+k),...fields.map(k=>'actual_'+k)]];
const differences=[];
const witness=[['tag',...inputs,...versions.flatMap(v=>fields.map(k=>v+'_'+k)),
  'base_record_bytes','proposal_record_bytes','crimson_only_winner','summoner_only_winner']];
for(const [i,m] of main.entries()){
  witness.push([m.tag,...inputs.map(k=>m[k]),...versions.flatMap(v=>measurements(m[v])),
    ...versions.map(v=>repeat[i][v].replayBytes),m.crimson?.winner??'',m.summoner?.winner??'']);
}
for(const [label,ref] of [['Node Linux',native],['V8',new Map(refs.map(m=>[key(m),m]))]]){
  for(const v of versions){
    let count=0,winners=0;
    for(const m of main){
      const row=ref.get(key(m));
      if(!row)continue;
      const want=expected(row,v),actual=measurements(m[v]);
      if(want.some((x,i)=>x!==actual[i])){
        compare.push([m.tag,m.seed,m.swap,label,v,...want,...actual]);
        count++;
        if(want[0]!==actual[0])winners++;
      }
    }
    differences.push([label,v,ref.size,count,winners,count?'FAIL':'PASS']);
  }
}
const scriptResults=[],checks=[];
for(const v of versions)for(const sample of ['differences','paired']){
  const r=JSON.parse(read(file(v+'-'+sample+'.log')).trim().split(/\r?\n/).find(line=>line.startsWith('{"node"')));
  assert.equal(r.n,sample==='paired'?388:8);
  assert.equal(r.side,v);
  assert.equal(r.node,process.version);
  scriptResults.push(r);
  checks.push([v,sample,r.n,r.errors,r.errors?'FAIL':'PASS']);
}
const summary=[];
for(const [label,sets] of Object.entries(guards))for(const [v,g] of Object.entries(sets))
  summary.push([label,v,g.games,g.ko,g.ticksMin,g.under3s,g.selected,g.missed,g.positiveHits,g.unwarned,g.maxEvents,g.maxRecordBytes??'—']);
const metadata={baseline,...meta,sources,builds,protocol:{base:protocol,proposal:PROTOCOL_VERSION},
  frameEncoding:REPLAY_FRAME_ENCODING,hashes,guards,verify:scriptResults};
const table=(head,rows)=>[head,head.map(()=>'---'),...rows].map(row=>'| '+row.join(' | ')+' |').join('\n');
const write=(f,s)=>writeFileSync(join(dest,f),s);
mkdirSync(dest,{recursive:true});
for(const [name,rows] of [['duels',totals],['balance-opponents',byOpponent],['balance-differences',compare],['balance-pairs',witness]])
  write(name+'.csv',rows.map(r=>r.join(',')).join('\n')+'\n');
write('balance-metadata.json',JSON.stringify(metadata,null,2)+'\n');
write('balance.md',`# CLASSROOM LIVE · Lv.20 초월 C 피해 검증

**두 후보를 모두 채택했다.** 불꽃볼 불새 돌격의 피해 인자는 27에서 25로, 소환볼 거대 그림자의 피해 인자는 64에서 68로 바꿨다. 기존 세 묶음의 합계와 별도 표본 모두 의도한 방향으로 움직였다. 단독안과 통합안 각각 별도 표본의 절대 변화가 1~6%p 범위인지 검사했다. 불꽃 C의 우세와 소환 C의 열세는 남아 있다. 수업 중 학생의 선택 빈도와 실전 승률은 이 실험으로 추정할 수 없다.

[기준 소스](https://github.com/YEOMT/YeomBallForge/commit/${baseline})와 후보를 격리해 Node ${meta.version} ${meta.platform} ${meta.arch} 환경에서 같은 모듈 로더로 실행했다. 서버의 signaturePreset, createArena, stepArena를 사용했다. 불새의 폭 인자 25, 세 차례 돌진과 이동, 거대 그림자의 선행 공격 3개와 추적, 양 기술의 경직·수명·밀치기, 다른 직업과 공통 피해 판정은 유지했다.

## 승패가 바뀐 경기

grid는 20, 20fresh, 20hold 세 묶음의 합계다. 각 행은 해당 직업이 C를 고른 경우만 센다. 두 C가 만난 기존 2경기는 각 직업에 한 번씩 포함한다. extra는 p로 지정한 직업만 센다. 단독은 해당 기술만 변경했고 통합은 두 기술을 함께 변경했다. 승패 전환과 증감은 기준과 통합을 같은 시드와 배치에서 짝지어 계산했다.

${table(['대상','묶음','경기','기준 승','단독 승','통합 승','증감 %p','승→패','패→승'],decisions)}

총 2,400개의 고유 시드에서 각 2회씩 배치를 뒤집었다. 두 경기는 독립 표본으로 취급하지 않는다. extra의 각 대상은 별도 384개 시드를 사용했다. 상대 16종마다 48경기씩 상대 초월 3방향, 양측 각성 4조합, 배치 2종을 각 2회 균등하게 포함했다. 단독 실험에서는 해당 기술이 어느 쪽에든 나온 행을 모두 다시 계산했다. 불새 단독 ${hashes['flight-isolated'].n}경기와 거대 그림자 단독 ${hashes['giant-isolated'].n}경기다.

- [직업 17종 × A/B/C별 경기, 승수, 승패 전환 및 공격 집계](duels.csv)에서 base는 기준, proposal은 통합, crimson과 summoner는 해당 직업의 단독안이다.
- [상대 직업과 위치별 extra 승수](balance-opponents.csv)로 24경기씩 비교할 수 있다.
- [4,800경기 입력과 실제 결과](balance-pairs.csv)에 방향, 각성, 좌우 교환, 종료 사유, 양쪽 시전 수와 단독안 승자를 기록했다. 단독안의 빈 값은 해당 기술이 등장하지 않은 경기다.

## 실제 피해

초월 발동 사건 한 번을 한 시전으로 센다. 타격과 피해는 초월 능력 ID로 기록된 양수 피해 사건이다. 여러 번 적중할 수 있어 타격 수와 시전 수는 다르다. 끝 두 열은 해당 공격 종류만 분리했다. 소환 C의 선행 fuse-shadow와 마지막 giant를 구분해야 한다. 수치 조정 비율이 실제 피해 변화율과 같지는 않다.

${table(['묶음','대상','버전','시전','타격','피해','시전당 피해','본타 타격','본타 피해'],selected)}

## 회귀와 기록 한도

기존 Lv.20에서 두 C가 모두 빠진 ${control.length}경기는 모든 집계와 결과 해시가 동일했다. 아래 고정·신규 시드의 모든 경기도 경기별 승자와 실제 피해 사건, 종료 해시가 일치했다. 해시는 양수 피해의 틱·공격자·피격자·종류·실제 피해를 사건 순서대로 넣고 승자 ID·종료 사유·종료 틱을 더한 SHA-256이다.

${table(['표본','레벨','경기','양수 피해 사건','KO'],lower)}

레벨 격차는 앞 레벨인 p의 승패로 비교했다. 같은 직업끼리 대결한 경우도 ID로 구분했다.

${table(['대진','경기','기준 승','기준 승률','통합 승','통합 승률','증감 %p','승자 변경'],gaps)}

초월 양수 피해마다 같은 공격 루트의 시전 예고와 동일 종류의 생성 예고가 있었고 적용 가능 틱을 지났는지 검사했다. 20+extra의 4,800경기는 각 버전에서 한 번 더 실행해 전투 결과와 공격 집계를 항목별로 재대조했다. 반복 때는 두 버전 모두 이 브랜치의 RankingSession으로 실제 프레임·사건 저장, 정산, 승자와 종료 틱 대조, 프레임 두 장을 포함한 2 MiB 한도를 검사했다. 작업량은 바이트 단위다. 다른 행에서는 기록 크기 측정 없이 전투 틱과 사건 한도만 검사했다.

${table(['표본','버전','경기','KO','최단 틱','3초 미만','초월 인원','미시전','초월 타격','예고 누락','최대 사건','최대 작업량'],summary)}

## 첨부 실험 대조

첨부 verify.mjs의 실행 결과다. differences는 첨부 Linux Node와 별도 실행 환경에서 상이했던 8개 입력을 Node의 측정값으로 다시 검사한다.

${table(['버전','검사','경기','불일치','결과'],checks)}

동일 입력 전체에서 승자, 종료 틱, 종료 사유, 양쪽 초월 시전 수를 별도로 대조했다. 두 기준표는 표본이 겹치므로 합산하지 않았다.

${table(['비교 원본','버전','경기','불일치','승자 차이','결과'],differences)}

변환한 V8 모듈의 참고값과 원본 모듈의 결과는 변경 전부터 일부 다르다. 예를 들어 20의 시드 2843089810, swap 1에서 기준과 후보 모두 참고값은 481틱, 원본 Node는 486틱에 종료됐다. [다른 경기의 원본 값과 측정값](balance-differences.csv)을 분리했다. 원인은 미확정이다. 동일 환경에서의 반복 일치로 모든 플랫폼의 일치를 보장할 수 없다. 다른 버전의 과거 리플레이는 새 피해로 재시뮬레이션하지 않는다.

## 재현

[입력·전투 파일·묶음별 SHA-256, 빌드, 프로토콜, 재생 포맷, 검증 결과](balance-metadata.json)를 남겼다. signature-v3 빌드 3.4.1에서 3.5.0, 능력 리비전 5에서 6, 프로토콜 ${protocol}에서 ${PROTOCOL_VERSION}, 재생은 ${REPLAY_FRAME_ENCODING}이다. 격리 후보의 sim·content·replay 모듈 55개는 줄바꿈을 LF로 통일하고 경로와 내용을 해시해 이 브랜치와 일치하는지 검사했다. 이 실험에서는 네트워크 패킷을 송수신하지 않았다.

저장소 루트에서 실행한다. BASE는 위 기준 커밋의 별도 소스 디렉터리, INPUT은 첨부 패키지의 balance 디렉터리, OUT은 전용 임시 디렉터리로 바꾼다. 첨부 verify.mjs를 검토한 후 verify 단계를 실행한다. 전체 회귀 또는 채택 조건 실패 시 보고서 생성은 중단된다.

\`\`\`sh
node tools/live-duels.mjs BASE INPUT OUT decide 4
node tools/live-duels.mjs BASE INPUT OUT regression 4
node tools/live-duels.mjs BASE INPUT OUT repeat 2
node tools/live-duels.mjs BASE INPUT OUT verify 1
node tools/live-duels-report.mjs BASE INPUT OUT
\`\`\`
`);
console.log(decisions,checks,differences);

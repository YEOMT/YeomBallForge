import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='docs/evidence-v3.4/';
const data=kind=>JSON.parse(readFileSync(dir+'sockets-'+kind+'.json')).runs;
const r=data('ranking'),t=data('tournament'),all=[...r,...t];
const peak=(rows,key)=>Math.max(...rows.map(x=>x[key]||0));
const sum=(rows,key)=>rows.reduce((n,x)=>n+(x[key]||0),0);
for(const rows of [r,t]){
 assert.equal(rows.length,9);
 for(const size of [20,25,30])assert.equal(new Set(rows.filter(x=>x.students===size).map(x=>x.round)).size,3);
 for(const a of rows){
   assert.equal(a.privacyIssues+a.unacknowledged+a.resultMismatches,0);
   assert.ok(a.watchSwitch&&a.liveResume&&a.rematchStudents===a.students);
   if(rows===r){
    assert.equal(a.concurrent,Math.floor(a.students/2));
    assert.equal(a.duplicateAssignments+a.voids.length,0);
    assert.equal(a.waiting,a.students%2);
    assert.equal(a.replays,a.concurrent);
    assert.ok(a.cleanupMs>0);
    if(a.students===25)assert.ok(a.lastSecondRequeue);
   }else assert.equal(a.completed,a.students-1);
 }
}
const late=r.filter(x=>x.cleanupMs>=45000);
const audit=existsSync(dir+'sockets-ranking-audit.json')&&data('ranking-audit')[0];
const perSize=[20,25,30].map(n=>n+'명 '+r.filter(x=>x.students===n).map(x=>x.queueAckP95Ms).join(' / ')+'ms').join(', ');
const keys=['queue','resume','replay','advance','chooseClass','enhance','answer','watch'];
const worst=key=>Math.max(...all.map(x=>x.byTypeP95[key]??0));
const header=['# 학급 규모 WebSocket 회귀 검사',
'로컬 Windows 루프백에서 합성 교사 1명과 학생 20·25·30명을 모드별 세 번씩 연결했다. 각 방은 독립 포트에 열고 종료했다. 브라우저·대전 실험과 전체 테스트는 중지했다. 운영 서버, 물리 단말 및 교실 무선망은 NOT RUN이다.',
'랭킹은 실제 시계로 전원 동시 대기, 교사 중계 2경기 선택, 선수 소켓 종료와 동일 ID 복귀, 수업 종료와 정산, 압축 리플레이 전수 수신 및 재경기를 진행했다. 홀수인 25명은 마지막 대기자가 취소하고 종료 직전 다시 신청했다. 짝수 학급은 동시 신청 후 관전과 복귀를 확인하자마자 종료했다. 45초 제한은 유지했다.',
'토너먼트는 기존 검사와 같이 중계 교체와 재접속을 확인한 뒤 전투 시계만 호출당 250ms로 앞당겼다. 제한된 동시 대진, 부전승, 탈락자 응원, 개인별 결과, 전체 순위와 재경기를 검사했다. 전체 경과 시간은 실제 수업 길이로 해석할 수 없다. 대기열·압축 원본 다시보기·종료 정리는 랭킹 경로에서 확인했다.',
'### 결과',
'랭킹 최초 신청 ACK p95는 '+perSize+'다. 최악 '+peak(r,'queueAckP95Ms')+'ms로 목표 1,000ms '+(peak(r,'queueAckP95Ms')<=1000?'이내였다.':'초과다.'),
'두 모드에서 '+sum(all,'commands')+'개 요청과 '+sum(all,'acks')+'개 응답을 대조했다. 같은 명령 ID 재전송 '+sum(all,'retries')+'건을 포함한다. 랭킹 '+sum(r,'concurrent')+'경기 및 리플레이 '+sum(r,'replays')+'개, 토너먼트 '+sum(t,'completed')+'경기를 확인했다. 관측한 누락, 중복 배정, 강화권 중복 차감, 결과 불일치, 정리 중 강제 무효, 타인 비공개 필드 노출은 각각 0건이다.',
'명령 유형별 가장 높은 회차 p95(ms)는 '+keys.map(k=>k+' '+worst(k)).join(', ')+'였다. queue 유형 전체 값에는 재전송도 포함한다. 경기를 기다린 시간은 ACK에 포함하지 않는다.',
'서버 정리 제한은 45초다. 종료 요청부터 전원 수신까지 45초 이상이었던 회차는 '+late.length+'개다. '+late.map(x=>x.students+'명 '+x.round+'회차 '+x.cleanupMs+'ms').join(', ')+'. 이 수치는 최종 표시·직렬화·전송과 클라이언트 처리를 포함한다. 서버 정산 시각을 따로 수집하지 않은 회차는 초과 지점을 특정할 수 없다.',
audit?'같은 '+audit.students+'명 조건에서 서버 시계와 전원 수신을 나눠 [추가 1회 측정](sockets-ranking-audit.json)했다. 경기 정산은 '+audit.lastSettlementMs+'ms, 서버 결과 확정은 '+audit.serverEndMs+'ms, 전원 수신은 '+audit.cleanupMs+'ms였다. 최초 지연이 해소됐다고 단정하지 않는다. 이 추가 측정은 위 18회 집계에서 제외했다.':'',
'### 회차별 측정',
'모든 시간은 ms 단위다. 첫 전장 p95는 랭킹 신청 시작 또는 토너먼트 잠금 직전부터 각 학생이 처음 자기 전장을 받을 때까지다. 토너먼트는 부전승과 다음 대진 대기를 포함한다. 정리는 교사 종료 요청부터 전원 결과 수신까지다. CPU 최고는 약 250ms 주기 표본이며 한 코어가 100%다. 서버와 테스트 클라이언트가 같은 Node 프로세스이므로 CPU와 RSS는 둘을 포함한다. 최대 상태 크기는 압축 전 학생 패킷 기준이다.',
'| 모드 | 회차 | 학생 | 동시 | 대기/부전 | 신청 p95 | 첫 전장 p95 | 정리 | CPU % | RSS MiB | 루프 p95 / 최대 | 최대 B |',
'|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|'];
const lines=all.map(x=>'| '+[x.concurrent?'랭킹':'토너먼트',x.round,x.students,x.concurrent??x.peak,x.waiting??x.byes,x.queueAckP95Ms??'–',x.firstViewP95Ms,x.cleanupMs??'–',x.peakCpuPct,x.peakRssMiB,x.eventLoopP95Ms+' / '+x.eventLoopMaxMs,x.maxSnapshotBytes].join(' | ')+' |');
const report=[...header.slice(0,-2),[...header.slice(-2),...lines].join('\n'),
 '재현은 다른 부하를 멈추고 `node tools/clarity-sockets.mjs --tournament`와 `node tools/clarity-sockets.mjs`를 순서대로 실행한 뒤 `node tools/clarity-network-report.mjs`를 실행한다. [토너먼트 원자료](sockets-tournament.json) · [랭킹 원자료](sockets-ranking.json) · [기존 실패 진단](regression.md)'];
writeFileSync(dir+'network.md',report.join('\n\n')+'\n');
console.log(perSize, sum(all,'commands'),sum(all,'acks'),peak(r,'cleanupMs'),peak(all,'peakRssMiB'),peak(all,'eventLoopP95Ms'));

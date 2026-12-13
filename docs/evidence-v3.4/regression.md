# 기존 5개 실패 진단

기준 커밋 0f65db4의 원본을 별도로 풀어 개별 실행했다. 같은 Windows 환경과 Node 24.24.0에서 59/59, 별도 동시성 5 실행도 59/59(10.55초)였다. 과거 실행 당시의 병행 작업과 CPU·메모리·무선망 기록은 없어 과거의 전체 실행 환경은 복원하지 못했다.

수신 시점을 하나씩 늦추는 [진단용 도구](../../tools/clarity-delay.mjs)로 다섯 오류의 증상을 각각 재현했다. 아래 지연은 실측된 통신 지연이 아니라 원인을 좁히기 위한 실험 입력이다. 서버의 난수·제한·응답과 기존 검사 시한을 바꾸지 않았다.

| 기준 파일 | 기준 개별 실행 | 지연 입력 | 관측 증상과 조사 결과 | v3.4 개별 실행 |
|---|---:|---|---|---:|
| classroom-v25 | 11/11 · 2.85초 | queue 응답 3,600ms | 31소켓 검사에서 ack timeout. 상대 배정을 기다리는 시간과 별도로 3,500ms의 TestPeer 시한이 있다. 학급별 첫 신청·중복 ACK·첫 전장 수신을 분리했다. | 11/11 |
| ranking | 13/13 · 4.47초 | resume 후 상태 3,200ms | 재접속 ACK 뒤 pendingForge 영수증을 기다리는 3초 상태 검사에서 state timeout. 기존 명령 ID로 금액을 재차감하지 않는지와 동일 경기 복귀를 확인했다. | 13/13 |
| server-replay-v22 | 7/7 · 3.29초 | replay 전달 3,600ms | 대형 압축본 수신이 시한을 넘기면 ack timeout. 동시 요청은 추가 압축 해제 전에 막고, 전송 뒤 강화 ACK와 재요청을 허용한다. 111개 실제 재생본의 사건·결과·해시를 대조했다. | 7/7 |
| session | 10/10 · 6.45초 | 교사 RESULTS 수신 700ms | 학생이 먼저 RESULTS에 도달하면 교사가 LOCKED인 채 rematch를 보내 서버가 정확히 거부했다. 호스트 자신의 runId와 RESULTS, 다음 LOBBY를 확인한 뒤 명령을 보내도록 검사를 고쳤다. 같은 순서 보존 지연에서 10/10을 다시 확인했다. | 10/10 |
| signature-growth-v3 | 18/18 · 6.16초 | chooseClass 응답 3,600ms | 재접속·확인 후 직업 확정 ACK가 3,500ms를 초과했다. 동일 영수증 재시도·두 슬롯 ID·완료 빌드와 실제 출전 일치 검사를 유지했다. 신규 경제와 개인별 히든 복습 회귀 검사도 추가했다. | 22/22 |

세션 사례는 교사와 학생 간 상태 전달 순서로 설명할 수 있었다. 다른 네 건은 지연만으로 같은 증상이 발생한다는 점까지 확인했다. 과거 병목을 직렬화나 압축, 네트워크 중 한 원인으로 단정할 증거는 없다. 이번에도 대전 워커와 브라우저가 함께 작동하던 예비 20명 토너먼트에서 최대 요청 3,874ms, 응원 상태 대기 실패가 한 번 있었다. 동시 부하가 있는 이 예비 실행은 [독립 18회](network.md)에서 제외했다.

재현에는 원본의 apps, packages, tools, tests, public 및 package.json이 필요하다. 기존 프로젝트와 의존성을 공유할 수 있도록 임시 폴더에 추출한다. npm test가 복제 테스트까지 탐색하지 않도록 원본은 별도 테스트 폴더 안에 둔다.

```powershell
$base = 'artifacts/v34-delay/node_modules/base'
New-Item -ItemType Directory -Force $base
git archive --format=zip -o artifacts/v34-delay/base.zip 0f65db43af98e7b0d7fac5c03a94eedf876f2168 apps packages tools tests public spec package.json
tar.exe -xf artifacts/v34-delay/base.zip -C $base
node tools/clarity-delay.mjs $base
node tools/clarity-delay.mjs . --verify-host
```

실험 도구는 자체 하위 테스트 프로세스의 수신만 지연한다. 직전 버전에서 예상한 다섯 실패가 맞는지 확인한 뒤 종료한다. 현행 호스트 검사는 지연을 넣어도 통과해야 한다.

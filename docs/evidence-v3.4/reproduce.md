# 재현 방법

기준은 `0f65db43af98e7b0d7fac5c03a94eedf876f2168`이다. 저장소 루트에서 Node 24, Git, tar를 사용했다. 사용자 데이터 없이 고정된 빌드와 합성 계정만 사용한다. 모든 소켓은 127.0.0.1 임의 포트에서 생기고 각 검사에서 닫힌다.

## 자료와 제품 검증

첨부 패키지를 별도 폴더에 풀고 해당 폴더를 아래에서 `$spec`으로 참조한다. 저장소의 [규칙](../../spec/rules.json)은 패키지의 원본 사본이다. 시안 HTML은 게임에 포함하지 않았다.

```powershell
npm ci
npm run build
npm test
node "$spec/qa/check-contract.mjs"
node "$spec/qa/check-contract.mjs" .
```

새 빈 폴더에서 `node "$spec/qa/economy.mjs"`를 실행한 뒤 두 CSV를 첨부 표와 대조한다. 브라우저, 소켓 실행법은 [성장](economy.md), [전투](visual.md), [네트워크](network.md)에 있다. 부하 검사는 따로 실행한다.

## 대조군 만들기

`node tools/clarity-stages.mjs`는 과거 커밋에서 packages만 읽고 무작위 이름의 artifacts 하위 폴더에 전용 복사본을 만든다. 각 단계 사이의 소스 차이는 [검사용 Git 패치 묶음](../../tools/fixtures/clarity-stages.json.gz)에 있다. 압축 해제한 JSON은 label, patch, 변경 파일의 SHA-256을 갖는다. 도구는 복사본에 한 번씩 적용하고 해시를 확인한다. 브라우저·서버·빌드는 이 폴더를 가져오지 않는다. 실행이 끝나면 출력된 공통 상위 폴더를 아래의 `$tree`로 지정한다. 별도 자료 비교가 필요하면 패키지를 `artifacts/v34-spec`에 둔다.

```powershell
node tools/clarity-legacy.mjs "$tree/base232"
node tools/clarity-duels.mjs "$tree/base232" base232 fixed 4
foreach ($label in 'size240','six','seven','twin','aux') {
    node tools/clarity-duels.mjs "$tree/stage-$label" $label fixed 4
}
node tools/clarity-duels.mjs "$tree/stage-twin" test55 mace 3
node tools/clarity-duels.mjs "$tree/stage-aux" auxMace mace 3
node tools/clarity-duels.mjs "$tree/stage-pre20" pre20 20 4
node tools/clarity-duels.mjs . final fixed 4
node tools/clarity-duels.mjs . fresh fresh 4
node tools/clarity-duels.mjs . trans 20 4
node tools/clarity-duels.mjs . up 20v19 4
node tools/clarity-duels.mjs . upset 15v19 4
node tools/clarity-compare.mjs
```

`aux`는 Windows 예약 장치 이름이므로 중간 산출물만 orbit.json과 orbit.csv에 쓴다. [원자료](trials.csv.gz)에서 p와 q는 클래스 순서에 대응하며 swap은 투입 순서만 뒤집는다. p 승률은 좌우 우위가 아니다. 한 경기는 끝까지 포함한다. tick은 60분의 1초다. 20 대 19와 15 대 19는 같은 클래스끼리도 대결하며 좌우를 바꿔도 앞 숫자가 p다.

자료의 validation.mjs에서 대진, 난수식, 도메인 순서, 경기 ID 및 종료 조건을 옮겨 워커별로 독립 실행했다. 제공본의 base 열은 이미 240이다. 232 원본과 혼동하지 않는다. 제공된 V8 표와 Node 실행 사이 틱 차이, 독립 수정 파편과 반사탄을 구별하는 제품 판정 차이가 있어 [대조표](balance.md)에 일치 건수를 그대로 기록했다. 시드와 빌드 문자열의 불일치는 검사에서 거부한다. 일반 상대 직업별 분모는 11 × 4 × 4 × 2 또는 12 × 4 × 4 × 2다.

[해시](digests.json)는 각 경기에서 시간순 실제 양수 피해의 틱·출발·대상·종류·수치와 승자·사유·마지막 틱을 누적한 뒤 대진 순서로 합친 SHA-256이다. 같은 입력에서 표시 유무에 따른 틱 단위 사건과 마지막 프레임의 일치는 `tests/clarity-v34.test.js`가 별도로 검사한다. [과거 기록 검사](legacy.json)는 v3.3.1과 v3.4가 각자 생성한 압축 프레임을 현행 디코더로 모두 읽고 임의 순서로 다시 탐색한다. 복원 과정은 시뮬레이터를 호출하지 않는다.

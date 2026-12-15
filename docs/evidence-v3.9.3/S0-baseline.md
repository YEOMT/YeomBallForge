# S0 · v3.9.2 기준 동결

[main 95ac5d7](https://github.com/YEOMT/YeomBallForge/commit/95ac5d7ad338a3255df56de2c05a63bd6e48e701) 에서 분기한 `codex/v3.9.3-superarmor-balance`의 원본을 검사했다. 추출한 기준 엔진의 `packages/content/signature-v3.js`에서 전투·빌드·콘텐츠 3.9.2, 능력 11, 경제 `signature-economy-v3.9.2`, 일반 16종과 히든 10종, 보존 전용 `sig_bomb` 1종을 확인했다. 통합 패키지의 26종 CSV와 [기존 주 표본](../evidence-v3.9.2/balance/final/summary.csv) 및 [기존 독립 표본](../evidence-v3.9.2/balance/holdout/summary.csv)에서 직업별 동종 제외 승률을 대조했다. 주 전체·5레벨 156개와 독립 전체 26개, 합계 **182/182 일치**했다.

## 보존한 v3.9.2 결과

[기존 보고서](../evidence-v3.9.2/balance/README.md)의 49,008전을 비교 기준으로만 사용한다. 각 디렉터리의 matchups.csv를 UTF-8 및 LF 기준으로 읽은 SHA-256이다.

|표본|경기|시드|표시 레벨|SHA-256|
|---|---:|---|---|---|
|final|28,080|390001–390008|3·9·16·20·22|06e664feb7d855da633471f0cdd288febc27db74f3b4a2cb6a6ffac6f9e9322f|
|holdout|7,020|592201–592202|3·9·16·20·22|1757515034c9ae14f41fdf2aca077d63af7f44a03762f3d65f8808409d308013|
|growth|2,808|692201–692202|18·19|4aa3bb4fca43e263a99a682df902e1e26c6fc57b7f6d9deb2664db79769a9d33|
|growth-mixed|600|792201–792202|18·19|6e936f2b6ae418b4ac1b521beb1414789ff6167fa4fa7dbcb84d504b02ae7b4a|
|crosscheck|4,500|892201–892206|3·9·16·20·22|719d4d595e630b178207cee3d6dfe6228ebf6953ca9dc4d92e26dc47065c4de7|
|holdout-extended|6,000|592211–592218|3·9·16·20·22|4f3e4b0fde9bcde24f3866c4accc6dfea7e0e48c3e385fcad33b6fe373ca0a13|

## 대진 정의

- 기준 [측정 코드](../../tools/roster-matrix-v392.mjs)에서 같은 공 26쌍과 다른 공 325쌍을 양쪽 배치로 실행했다. 총 351쌍 × 2배치 × 5레벨 × 8시드로 28,080전이다. 각 직업 성적은 동종 제외 25상대 × 2배치 × 8시드로 레벨별 400전이다. 동종전은 양측이 같은 직업이므로 직업별 지표에 양쪽을 더하면 승률이 50% 쪽으로 움직인다.
- 주 표본은 원본 순서대로 각 시드에 a, b, c, abc, bca, cab, acb, bac를 순환 배정했다. 반대편 직업은 세 칸 뒤 패턴을 사용한다. 각성은 패턴 순번 0부터 B/A를 교대한다. 좌우 전환 시 빌드를 유지했다. 기존 독립 표본은 다른 시드와 12개 혼합 패턴을 함께 사용했다. 두 변수를 구분하기 위해 S5에서 같은 조건을 하나씩 교차한다.
- 패키지 탐색 JSON의 4,374조합 중 무효 239건 및 920전은 이전 실험이다. 아머 적용 후 성능은 S1 이후 결과에서 별도로 검토한다.

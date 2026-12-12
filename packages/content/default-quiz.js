// Original default vocabulary bank. This public copy is for local practice;
// uploaded classroom banks and their answer keys remain server-only.
export const DEFAULT_BANK_NAME='중3~고1 영단어 · 50문항 문제은행';
export const DEFAULT_BANK_TEXT=`achieve|성취하다|망설이다|빌리다|숨기다
adapt|적응하다|초대하다|거절하다|측정하다
avoid|피하다|수리하다|축하하다|비교하다
behavior|행동|기후|재료|경계
challenge|도전|도서관|온도|이웃
compare|비교하다|허락하다|발명하다|휴식하다
consider|고려하다|운반하다|사라지다|소비하다
contribute|기여하다|의심하다|연기하다|분리하다
convenient|편리한|위험한|희귀한|조용한
curious|호기심이 많은|피곤한|정확한|비싼
develop|발전시키다|잊어버리다|경고하다|거절하다
discover|발견하다|반복하다|선택하다|보호하다
effort|노력|소음|소문|속도
encourage|격려하다|방해하다|대체하다|추측하다
environment|환경|약속|질문|습관
evidence|증거|수입|경험|일정
experience|경험|가격|재능|표면
explain|설명하다|연결하다|숨기다|도착하다
improve|개선하다|빌리다|소유하다|망설이다
include|포함하다|파괴하다|기다리다|후회하다
increase|증가하다|동의하다|출발하다|구별하다
influence|영향|거리|휴가|질병
instead|대신에|갑자기|거의|이미
knowledge|지식|도구|기회|비용
opportunity|기회|책임|설명|증거
participate|참여하다|사라지다|용서하다|계산하다
predict|예측하다|수집하다|보호하다|완료하다
prevent|예방하다|초대하다|허락하다|선택하다
protect|보호하다|비교하다|운반하다|주문하다
provide|제공하다|발견하다|줄이다|떠나다
purpose|목적|결과|기온|속도
realize|깨닫다|거절하다|경쟁하다|수리하다
reduce|줄이다|증가시키다|상상하다|기록하다
require|필요로 하다|기다리다|용서하다|공유하다
respond|응답하다|성장하다|빌리다|실패하다
responsible|책임이 있는|재미있는|비어 있는|목마른
similar|비슷한|유명한|위험한|친절한
solution|해결책|질문|이웃|습관
valuable|가치 있는|졸린|거친|엄격한
confident|자신감 있는|외로운|불편한|정직한
analyze|분석하다|예측하다|허락하다|견디다
benefit|이점|방향|한계|표면
concentrate|집중하다|포함하다|연기하다|합의하다
consequence|결과|도전|방향|배경
determine|결정하다|초대하다|빌리다|보존하다
efficient|효율적인|귀중한|다양한|느린
maintain|유지하다|인정하다|계산하다|확장하다
significant|중요한|가벼운|평범한|세심한
temporary|일시적인|영구적인|빈번한|조용한
variety|다양성|책임|허가|결심`;

export const DEFAULT_PRACTICE_QUESTIONS=Object.freeze(DEFAULT_BANK_TEXT.split('\n').map(line=>{
  const [word,...answers]=line.split('|');
  return Object.freeze([word,Object.freeze(answers),0,`${word}: ${answers[0]}`]);
}));

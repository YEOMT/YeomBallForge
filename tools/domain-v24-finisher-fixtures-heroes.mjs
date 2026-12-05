import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena,stepArena} from '../packages/sim/arena.js';
import {prepareSignatureFixture} from '../tests/domain-fixtures.js';

// Ordinary objects are admitted through the actual spawn scheduler first.
// Only disclosed prior positions/health and late-domain readiness are prepared.
export function createHeroFinisherFixture(id,{enabled=true,level=20}={}){
 if(level!==20||!['bubble_crafter','thread_puppet','ember_pact'].includes(id))throw Error('unsupported legal Lv.20 hero finisher fixture');
 const build=(profile,pid)=>{const f=BALL_CATALOG.find(f=>f.classId===profile&&f.level===19);return {...f,id:pid,name:profile,ballId:f.id};};
 const a=createArena([build(id,'demo'),build('blade','target')],{seed:24591,limitTicks:1000}),[b,q]=a.balls;
 for(const [i,p]of a.balls.entries()){Object.assign(p,{x:i?155:60,px:i?155:60,y:100,py:100,vx:0,vy:0,kx:0,ky:0,heading:0,next:1e6});p.cl.speed=0;if(p.hero){p.hero.baseSpeed=0;p.hero.next=1;p.hero.aim=0;}}
 stepArena(a);stepArena(a);b.hero.next=1e6;
 const setup=['합법 Lv.20 두 공과 정상 HP/공격 계수. 상대 주기 공격과 자연 이동만 중지','첫2tick은 실제 객체/부품 생성 스케줄러를 실행','영역 마지막90tick을 준비한 종결 진단; 자연발동/수업 빈도 증거 아님'];
 if(id==='bubble_crafter'){
  const o=a.objects.find(o=>o.owner===b&&o.kind==='hero-bubble');if(!o)throw Error('ordinary bubble was not really admitted');
  Object.assign(o,{x:100,y:100,vx:20,vy:0});setup.push('이미 생성된 정상 HP/수명의 거품 하나를 x100에 배치. 상대x155는 기존 팝 밖/큰 팝 안. 새 거품이나 HP 보충 없음');
 }
 if(id==='thread_puppet'){
  const o=a.objects.find(o=>o.owner===b&&o.kind==='hero-puppet');if(!o)throw Error('ordinary puppet was not really admitted');
  Object.assign(o,{x:82,y:100,returning:true});Object.assign(q,{x:110,px:110,y:100,py:100});setup.push('실제 생성된 귀환 인형x82. HP/수명 보존. 반경17에서 초기 객체 접촉을 피한 표적x110: 사전100,105,110,115,120,125,130,140 격자의 첫 유효 배치. 과거 적중 주입 없음');
 }
 if(id==='ember_pact'){
  b.hp=b.maxHp*.3;Object.assign(q,{x:120,px:120});setup.push('기존 계약 자해 비용 기록은 첫2tick의 실제 값 보존. 이전 적대 피해로 남은 HP30% 상태와 x120 표적. 추가 자해/회복/가짜 적중 없음');
 }
 prepareSignatureFixture(a,b);
 if(!enabled){b.domainState.signatureAvailable=false;b.domainState.signatureUsed=true;setup.push('종결만 이미 소비된 대조군. 일반 영역/폼/객체/HP/자원/시간은 동일');}
 a.demo={profileId:id,awakening:true,domainPrepared:true,setup};return a;
}

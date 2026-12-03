import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena} from '../packages/sim/arena.js';
import {prepareSignatureFixture} from '../tests/domain-fixtures.js';

// Explicit late-domain fixtures, never evidence of a natural start. These
// prepare ordinary positions/resources/history; all actions and hits run live.
export function createLegacyFinisherFixture(id,{enabled=true,level=20}={}){
  if(level!==20)throw Error('this fixture demonstrates legal Lv.20 finishers only');
  if(!['portal','seed','rewind'].includes(id))throw Error('unsupported legacy finisher');
  const build=(classId,pid)=>{const f=BALL_CATALOG.find(f=>f.classId===classId&&f.level===19);return {...f,id:pid,ballId:f.id};};
  const a=createArena([build(id,'demo'),build('blade','target')],{seed:24590,limitTicks:1000}),[b,q]=a.balls;
  for(const [i,p]of a.balls.entries()){Object.assign(p,{x:i?145:60,px:i?145:60,y:100,py:100,vx:0,vy:0,kx:0,ky:0,next:1e6});p.cl.speed=0;}
  prepareSignatureFixture(a,b);b.next=a.tick+1;
  a.demo={profileId:id,awakening:true,domainPrepared:true,setup:['합법 Lv.20 두 공, 평상시 HP/공격 계수 유지','영역 마지막90tick을 명시적으로 준비; 자연발동 증거 아님','이동속도0과 상대 주기 공격 지연으로 고정 예고의 기하를 분리 측정']};
  if(id==='portal'){q.x=q.px=a.width-q.r;a.demo.setup.push('상대는 오른쪽 실제 벽에 배치; 일반 포털 예고와 순간이동, 직접타 및 벽 반동이 실제 실행됨');}
  if(id==='rewind'){b.hp=b.maxHp*.7;b.state.history=Array.from({length:4},(_,i)=>({x:100,y:100,hp:b.maxHp,tick:a.tick-40+i}));a.demo.setup.push('이미30% HP를 잃은 공과 과거 x100/y100 정상HP 기록4개; 원래 한 번 되감기와 회복 조건만 준비');}
  if(id==='seed'){
    for(const [i,x]of [110,200].entries())a.objects.push({id:'prior-seed-'+i,kind:'seed',owner:b,creatorId:b.id,damageOwnerId:b.id,field:true,x,y:100,r:b.cl.triggerRange,born:a.tick-50+i*10,expires:a.tick+160+i*10,rootAttackId:'prior-seed-root-'+i,budgetIds:[]});
    a.demo.setup.push('평범한 기존 씨앗2개: 가장 오래된 씨앗x110, 더 최근 씨앗x200; 상대x145는 기존 발동거리27 밖/종결 발아범위44.8 안');
  }
  if(!enabled){b.domainState.signatureAvailable=false;b.domainState.signatureUsed=true;a.demo.setup.push('대조군은 종결만 이미 소비된 상태로 고정; 일반 영역과 합법 빌드 동일');}
  return a;
}

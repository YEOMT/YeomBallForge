import {setupDomainScenario} from '../packages/sim/domain-demo.js';
import {BALL_CATALOG} from '../packages/content/balls.js';
import {createArena} from '../packages/sim/arena.js';
const IDS=new Set(['crimson','ring','tide','cannon','magnet','mace','thorn','blade','trinity','frost','summoner','idol','berserk','thermal','curse','saw','sniper','trail','greatsword','storm','current','fracture','combo']);
export function setupLegacyContactFixture(a,id,level){
  if(!IDS.has(id))return false;
  const b=a.balls[0];let q=a.balls[1];
  if(['crimson','trinity','idol','greatsword','combo'].includes(id)){
    const form=BALL_CATALOG.find(f=>f.classId==='titan'&&f.level===level-1);
    q=createArena([{id:b.id,classId:b.classId,ballId:b.ballId,level:b.level},{...form,id:q.id,ballId:form.id}],{seed:24077}).balls[1];
    q.state.large=true;q.r=15*19/13;q.cl.mass=1.7;q.cl.bodyPower=1.4;
    a.balls[1]=q;a.index.set(q.id,q);
  }
  for(const [i,p]of a.balls.entries()){Object.assign(p,{x:75+i*55,px:75+i*55,y:109,py:109,vx:0,vy:0,kx:0,ky:0,heading:0,next:i?1e6:24});p.cl.speed=0;if(p.hero){p.hero.next=1e6;p.hero.baseSpeed=0;}}
  a.objects=[];a.demo.setup=['양쪽 자연 이동 0인 준비 훈련 표적, 원래 체력·공격·질량 유지','소유자 첫 기술24틱, 18틱 영역 예고 뒤 실제 동작; 상대 주기기술 지연'];
  if(q.classId==='titan')a.demo.setup.push('같은 합법레벨의 거신 표적, 이미 큰 형태의 실제 반지름·질량·최대HP 사용');
  if(['mace','cannon','blade','summoner'].includes(id)){setupDomainScenario(a,id);return true;}
  if(['ring','trinity','thorn','saw'].includes(id)){
    q.x=q.px=b.x+Math.max(b.r+q.r+4,b.cl.orbit+6);b.angle=-(b.cl.spin??.032)*30;b.previousAngle=b.angle;
    a.demo.setup.push('실제 회전 무기 궤도 안의 표적, 30틱 전후 접근하는 초기 무기각');
  }
  if(id==='tide'){
    b.charge=1;b.heading=0;q.x=q.px=180;
    a.objects.push({id:'fixture-incoming',kind:'crescent',tags:['physical','metal','small','reflectable','capturable','absorbable'],owner:q,creatorId:q.id,damageOwnerId:q.id,field:false,x:230,y:109,vx:-220,vy:0,r:6,power:.8,born:0,expires:140,hit:new Set(),maxTargets:1,reflected:0,rootAttackId:'fixture-incoming'});
    a.demo.setup.push('이전 전면방어1회와 멀리서 접근하는 실제 일반탄1개');
  }
  if(id==='crimson'){b.x=b.px=190;b.vx=120;b.cl.speed=120;b.charge=1;q.x=q.px=265;b.domainState.lastWall=0;a.demo.setup.push('실제 벽 접촉 뒤 이동하는 화염 돌격');}
  if(id==='thorn'){q.dots.set('fixture-poison',{owner:b,kind:'poison',power:.13,stacks:2,next:90,end:240,attackId:'fixture-poison'});a.demo.setup.push('같은 소유자가 앞서 남긴 유한 독2중첩');}
  if(id==='berserk'){b.rage=65;b.next=1e6;b.vx=85;b.cl.speed=85;q.x=q.px=120;a.demo.setup.push('기존 직접피격 투지65, 상대에게 실제 접근하는 몸체');}
  if(id==='idol'){b.beat=1;q.x=q.px=123;a.demo.setup.push('앞선 첫 박자를 완료한 다음 두번째 박자');}
  if(id==='greatsword'){b.state.travel=70;b.x=b.px=190;q.x=q.px=245;a.demo.setup.push('앞선 이동 축력70, 고정 베기 사거리');}
  if(id==='trail'){b.state.point={x:165,y:109};q.x=q.px=125;b.vx=30;b.cl.speed=30;a.demo.setup.push('이전 실제 광로 좌표와 현재 몸체 사이의 표적');}
  if(['curse','fracture','combo'].includes(id)){q.x=q.px=b.x+Math.max(35,b.r+q.r+4);b.state.targetId=q.id;b.state.marks=id==='combo'?3:2;b.state.markAt=0;b.state.stored=b.atk;a.demo.setup.push('동일 대상에게 앞서 쌓은 유효 표식, 다음 실제 직접타로 소모');}
  if(id==='storm'||id==='current'){q.x=q.px=125;a.demo.setup.push('첫 장치의 실제 영향 사거리 안의 표적');}
  return true;
}

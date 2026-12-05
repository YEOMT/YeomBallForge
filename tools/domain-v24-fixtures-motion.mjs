import {configureTactic} from '../packages/sim/tactics.js';
const ids=new Set(['beam','bolt','ninja','elastic','returner','pendulum','reactor','gravity','chain','titan']);
export function setupMotionFixture(a,id,level){
  if(!ids.has(id))return false;
  const [b,q]=a.balls,pose=(p,x,y,vx=0,vy=0)=>Object.assign(p,{x,px:x,y,py:y,vx,vy,kx:0,ky:0});
  b.next=24;q.next=600;b.heading=0;
  const descriptions=['고유 행동의 준비 상태를 둔 비교 실험 · 이벤트와 성공 타격은 생성하지 않음'];
  if(id==='beam'){
    pose(b,70,80);pose(q,170,80,0,48);b.cl.speed=0;q.cl.speed=48;b.charge=0;
    descriptions.push('v2.5 반경17 경계 표적: 24틱부터 실제 광축 차지 · 48unit/s 횡이동 · 고정 예고 뒤 재조준하지 않음. 사전48/50/52/55 격자의 첫 유효 배치');
  }
  if(id==='chain'){
    pose(b,85,110);pose(q,140,110);b.cl.speed=q.cl.speed=0;
    descriptions.push('55단위 사슬 사거리 · 두 공의 자연 이동을 정지한 표적 실험 · 실제 당김은 유지');
  }
  if(id==='titan'){
    pose(b,160,110,135,0);pose(q,270,110);q.cl.speed=0;b.state.large=true;b.r=b.baseRadius*19/13;b.cl.mass=1.7;b.cl.speed=135;b.cl.bodyPower=1.4;b.next=600;
    descriptions.push('이미 거대 형태의 실제 반지름·질량·속도 · 전방 벽 앞 정지 표적 · 충돌 반사 유지');
  }
  if(id==='pendulum'){
    // A legal wall anchor and an almost completed ordinary swing. Release is
    // still executed by newMove, then the moving body must actually collide.
    pose(b,70,95,0,172);pose(q,17,185);q.cl.speed=0;
    q.traitId='stability';configureTactic(q);
    b.state.swing={x:0,y:95,r:70,angle:0,until:30};b.next=180;
    descriptions.push('실제 왼쪽 벽 고리에 매달린 완료 직전 원호 · 30틱 해제 경로의 정지 표적 · 상대의 합법 무게 중심 특성');
  }
  a.demo.setup.push(...descriptions);
  return true;
}

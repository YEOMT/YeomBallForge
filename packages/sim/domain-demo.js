// Disclosed codex fixtures only. Live/ranked arenas never call this function.
// No event, successful hit, active domain or finisher flag is fabricated.
export function setupDomainScenario(a,profileId){
  const b=a.balls.find(ball=>ball.id==='demo')??a.balls[0],q=a.balls.find(ball=>ball!==b);
  if(!b||!q)return a;
  const mirrored=b.domainState?.side==='right',x=n=>mirrored?a.width-n:n,y=a.height/2;
  const place=(ball,n)=>Object.assign(ball,{x:x(n),px:x(n),y,py:y,vx:0,vy:0,kx:0,ky:0});
  place(b,45);place(q,105);b.cl.speed=q.cl.speed=0;b.next=24;q.next=a.limitTicks+1;
  b.heading=mirrored?Math.PI:0;q.heading=b.heading+Math.PI;
  if(b.hero){b.hero.next=24;b.hero.aim=b.heading;}
  if(q.hero)q.hero.next=a.limitTicks+1;
  const setup=['양쪽의 시간 게이지 준비, 실제 18틱 예고와 영역 판정 사용','소유자의 고정 절반 안에 두 공 배치 · 상대는 자기 영역 밖','자연 이동 속도 0의 훈련 표적 · 충돌·넉백·공격은 공통 엔진','첫 기술 24틱, 상대의 주기 기술은 시연 뒤로 지연'];
  if(profileId==='mace'){
    place(b,80);place(q,35);b.heading=mirrored?0:Math.PI;b.state.wallCharge=3;
    b.angle=b.heading-(b.cl.spin??.032)*30;b.previousAngle=b.angle;
    setup.push('과거 벽 반사 충전 3회 · 벽 앞의 표적 · 철퇴의 실제 회전이 예고 뒤 접근');
  }
  if(profileId==='cannon'){
    place(b,65);b.vx=mirrored?120:-120;b.cl.speed=120;b.heading=mirrored?0:Math.PI;
    b.charge=1;b.domainState.lastWall=0;
    setup.push('과거 벽 반사 충전 1회 · 실제 이동으로 24틱 이후 벽에 닿아 포격');
  }
  if(profileId==='chronarch'){
    place(q,95);if(q.classId==='titan'){q.state.large=true;q.r=q.baseRadius*19/13;q.cl.mass=1.7;q.cl.bodyPower=1.4;setup.push('이미 거대 형태인 거신 표적 · 실제 반지름과 질량 유지');}setup.push('시계장 사거리 안의 50단위 표적');
  }
  if(profileId==='room_surgeon')setup.push('공간 교환 구역 안의 60단위 표적');
  if(profileId==='sand_regent'){
    b.hero.resource=3;setup.push('모래 자원 3개 · 실제 전면 손바닥 사거리');
  }
  if(profileId==='scrap_mech'){
    place(b,60);place(q,102);b.hero.resource=1;b.hero.armorDamage=b.maxHp*.2;
    b.hero.progress=2;b.hero.stage=1;b.evolution.stage=1;b.hp=b.maxHp*.75;
    b.angle=b.heading-(b.cl.spin??.032)*30;b.previousAngle=b.angle;
    setup.push('장갑 2개가 이미 분리된 합법 상태 · 누적 장갑 피해 20% · 현재 체력 75%');
  }
  a.demo??={};a.demo.setup=[...(a.demo.setup??[]),...setup];
  a.demo.preparedScenario={profileId,stationary:true,ownerSide:b.domainState?.side,owner:{x:b.x,y:b.y},target:{x:q.x,y:q.y}};
  return a;
}

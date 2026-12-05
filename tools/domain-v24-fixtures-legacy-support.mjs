// Explicit laboratory prerequisites. Both counterfactual arenas use the same
// inputs; only the caller toggles domain activation. No event, HP ceiling,
// damage coefficient, budget, or hit result is injected here.
const SUPPORTED=new Set(['seed','hourglass','star','captor','rewind','mason','morph','phoenix','cards','decoy','mycelium','vampire','mimic','portal']);
function place(b,x,y=108,vx=0,vy=0){Object.assign(b,{x,y,px:x,py:y,vx,vy,kx:0,ky:0,heading:0});b.cl.speed=Math.hypot(vx,vy);}
function shot(a,owner,id,x,y,vx=-180,power=.8){
  a.objects.push({id,kind:'crescent',owner,creatorId:owner.id,damageOwnerId:owner.id,
    field:false,x,y,vx,vy:0,r:6,power,born:-1,expires:600,hit:new Set(),
    maxTargets:1,reflected:0,rootAttackId:id,
    tags:['physical','metal','small','reflectable','capturable','absorbable']});
}
function field(a,b,id,kind,props){a.objects.push({id,kind,owner:b,creatorId:b.id,damageOwnerId:b.id,field:true,born:0,rootAttackId:id,...props});}
export function setupLegacySupportFixture(a,id,level){
  if(!SUPPORTED.has(id))return false;
  const [b,q]=a.balls;if(b.classId!==id||b.level+1!==level)throw new Error('Fixture requires the requested legal profile and level');
  // Replace the older illustration's objects, not live engine-created objects.
  if(a.tick!==0)throw new Error('Support fixtures can only prepare an unstarted arena');
  a.objects.length=0;place(b,90);place(q,165);b.next=24;q.next=9999;
  q.slowUntil=0;q.slowFactor=1;
  const setup=['영역 전후 비교에 같은 정지 훈련 표적과 실제 물리 상태 사용','상대의 주기 기술은 검사 종료 뒤로 지연, 기존 상시 기술은 유지'];
  switch(id){
    case 'seed':
      place(b,50);place(q,132);b.next=9999;
      [[90,108],[175,108],[132,108]].forEach(([x,y],i)=>field(a,b,'support-seed-'+i,'seed',{x,y,r:b.cl.triggerRange,expires:b.cl.life}));
      setup.push('최대 3개의 기존 씨앗: 표적 아래 씨앗이 실제 준비 20틱 후 발아하며 남은 두 씨앗 사이를 통과하는 표적');break;
    case 'hourglass':
      place(q,200);shot(a,q,'support-hourglass-shot',255,108);
      setup.push('예고 뒤 도착하는 일반 탄환 한 발, 기존 방어 재사용 대기 완료');break;
    case 'star':
      b.charge=0;delete b.state.absorbedRoot;b.next=9999;
      shot(a,q,'support-star-shot',255,108);
      setup.push('저장량 0에서 시작, 실제로 도착한 일반 탄환을 흡수한 뒤 기존 반환 타이머로 반격');break;
    case 'captor':
      b.state.held=[0,1].map(i=>({power:.8,kind:'crescent',rootAttackId:'support-prior-capture-'+i,creatorId:q.id,causalRootId:'support-prior-capture-'+i,budgetIds:[]}));b.state.releaseAt=24;
      setup.push('앞서 포획한 일반 탄환 2개의 저장 상태, 기존 24틱 반환 시점');break;
    case 'rewind':
      place(b,55);place(q,150);b.hp=b.maxHp*.75;b.state.used=false;
      b.state.history=Array.from({length:8},()=>({x:115,y:108,hp:b.maxHp}));b.kx=-25;
      setup.push('최근 체력 25% 손실·실제 한 번의 복귀용 위치 기록·직전 피격 관성, 복귀점 고리 안의 표적');break;
    case 'mason':
      place(q,185);b.next=9999;
      field(a,b,'support-wall','wallsegment',{x:150,y:73,x2:150,y2:143,r:3,armAt:20,expires:185,warning:true});
      shot(a,q,'support-wall-shot',255,108,-150);
      setup.push('20틱 준비 중인 기존 벽 하나와 이후 실제로 벽을 가로지를 일반 탄환');break;
    case 'morph':
      b.state.form=0;setup.push('다음 순서가 사격형인 기존 형태 주기, 정상 전환 공백과 탄환 충돌 사용');break;
    case 'phoenix':
      place(q,130,65,0,15);b.hp=8;b.state.revived=false;
      shot(a,q,'support-phoenix-shot',255,108,-180,1);
      setup.push('체력 8이며 유일한 재형성 미사용, 실제 치명 탄환과 초속 15로 잔불 범위를 지나는 표적');break;
    case 'cards':
      b.state.card=0;setup.push('다음 순서가 공격 카드인 기존 고정 카드 주기');break;
    case 'decoy':
      place(q,195);b.next=9999;
      field(a,b,'support-decoy','decoy',{x:135,y:108,r:12,hp:24,maxHp:24,expires:150});
      shot(a,q,'support-decoy-shot',255,108,-180,.2);
      shot(a,q,'support-decoy-second',111,0,0,.4);a.objects.at(-1).vy=90;
      setup.push('기존 내구도 24의 분신 한 개, 약한 일반 탄환. 반경17을 피해 예고 뒤 고리를 가르는 x111 경로: 사전111/112/114 격자의 첫 유효 배치');break;
    case 'mycelium':
      place(b,50,75);place(q,132);b.next=9999;
      [[90,108],[175,108],[175,155]].forEach(([x,y],i)=>field(a,b,'support-node-'+i,'mycelium',{x,y,r:5,expires:230}));
      setup.push('기존 균사 노드 3개와 첫 연결선 위 표적, 원래 연속 적중 간격 유지');break;
    case 'vampire':
      place(b,90,108,30);place(q,132);b.hp=b.maxHp*.7;
      setup.push('체력 70%, 초속 30의 접근으로 예고 후 실제 근접 충돌과 기존 흡혈 간격을 검사');break;
    case 'mimic':
      place(q,145);setup.push('실제 허용된 회전 날 상대의 베기를 복사하는 고정 사거리');break;
    case 'portal':
      place(b,50);place(q,260);delete b.state.portalExit;
      setup.push('오른쪽 벽 앞 정지 표적에 대해 엔진이 출구를 계산하고 예고·이동·출구 공격·실제 벽 반동을 순서대로 수행');break;
  }
  a.demo.setup=[...a.demo.setup,'아래 조건으로 이전 시안의 배치와 설치물을 대체',...setup];
  a.demo.fixture='legacy-support';return true;
}

import {HERO_IDS,HEROES} from '../packages/content/heroes.js';

// Reproducible counterfactual placements, not natural-match activation claims.
// The normal and domain-enabled arms receive the identical legal pose/resource
// setup. No damage, successful hit, active domain, HP maximum or outcome is set.
const IDS=new Set([...HERO_IDS,'prism','crystal']);
const pose=(b,x,y,vx=0,vy=0)=>Object.assign(b,{x,y,px:x,py:y,vx,vy,kx:0,ky:0,heading:Math.atan2(vy,vx)});
function projectile(a,owner,id,x,y,vx,vy=0){
  return {id,kind:'crescent',owner,creatorId:owner.id,damageOwnerId:owner.id,field:false,x,y,vx,vy,r:4,power:.5,push:35,born:-1,expires:180,hit:new Set(),maxTargets:1,rootAttackId:id,tags:['physical','metal','small','capturable','reflectable','absorbable']};
}
export function setupHeroFixture(a,id,level){
  if(!IDS.has(id))return false;
  const [b,q]=a.balls;if(b.level!==level-1)throw new Error(`Fixture requires actual Lv.${level}: ${id} has internal ${b.level}`);
  a.demo??={setup:[]};a.demo.setup??=[];const note=x=>a.demo.setup.push(x),place=(bx,by,qx,qy)=>{pose(b,bx,by);pose(q,qx,qy);};
  place(90,108,140,108);b.cl.speed=q.cl.speed=0;b.next=24;q.next=99999;b.heading=0;b.domainState.side='left';q.domainState.side='right';
  if(b.hero){b.hero.next=24;b.hero.aim=0;b.hero.baseSpeed=0;}
  note('영역 on/off 양쪽에 같은 정지 훈련 배치와 이전 성장 상태를 사용. 피격 성공·영역 활성·최대 HP·승패를 주입하지 않음.');
  switch(id){
    case 'prism':place(70,108,155,108);note('고정 굴절선을 향하는 실제 최초 삼연탄 경로.');break;
    case 'crystal':
      place(90,108,250,108);b.next=99999;a.objects=a.objects.filter(o=>!String(o.id).startsWith('demo-guard'));
      a.objects.push(projectile(a,q,'fixture-crystal-first',190,108,-240),projectile(a,q,'fixture-crystal-second',280,108,-240));
      note('앞선 실제 전면 방어 뒤 반사 결정 예고가 끝나면 도달하는 일반 탄 두 개. 태그·첫 반사 정책 유지.');break;
    case 'fuse_bomber':place(90,108,205,108);note('굴러가는 기존 두 폭탄의 고정선 통과 및 예고 후 폭발 사거리.');break;
    case 'spark_alchemist':note('가루와 실제 점화 탄의 교차 사거리.');break;
    case 'ember_pact':place(200,108,235,108);b.hp=b.maxHp*.8;note('실제 계약 체력 비용을 지불할 수 있는 현재 HP80%, 실제 양쪽 뿔의 거리35.');break;
    case 'tai_chi':b.hero.resource=180;b.hero.storedImpulse=180;b.hero.storedAim=0;note('앞서 받은 충격으로 가득 찬 기존 저장 자원. 새 충격은 실제 피격만 인정.');break;
    case 'bubble_crafter':place(230,108,270,108);pose(q,270,108,-35,0);q.cl.speed=35;note('거품의 실제 밀기와 파괴/만료 범위를 벽 옆에서 확인. 상대는35unit/s로고리안쪽을통과해되돌아옴.');break;
    case 'iceberg_sculptor':place(195,108,245,108);note('실제 얼음이 주인에게서 밀려 훈련 상대를 만나는 경로.');break;
    case 'magnet_lord':
      a.objects.push(projectile(a,q,'fixture-moving-metal',145,90,-120));note('영역 이후 실제 자장에 들어오는 비각성 금속 탄 1개.');break;
    case 'photon_disc':place(230,100,260,125);note('실제 오른쪽 벽 반사가 수평 정면 귀환과 다른 비스듬한 원반 경로.');break;
    case 'volt_yoyo':place(90,108,135,108);note('머리가 실제로 타격하고 완전 회수할 수 있는 고정 거리. 줄에는 피해를 주입하지 않음.');break;
    case 'sand_regent':b.hero.resource=3;b.hero.recoverAt=90;b.vx=60;b.cl.speed=b.hero.baseSpeed=60;note('기존 모래3칸, 정상 손 공격/전면 방어와 동일 은행을 소비. 주인이 실제60unit/s 이동하여 고정 손 예고와 움직이는 몸의 차이를 검사.');break;
    case 'scrap_mech':
      place(90,108,125,108);b.hero.resource=0;b.hero.armorDamage=b.maxHp*.3;b.hero.stage=2;b.hp=b.maxHp*.25;b.angle=-1.4;b.hero.next=level===20?410:24;
      note('앞서 실제 장갑3개가 떨어진 HP25% 상태. 부품은영역준비전먼저맞지않도록상방−1.4rad에서회전시작하며 타격과 회수는 엔진에서 새로 발생해야 발전. Lv20 다음 기계 행동은 영역 후반410tick에 예약.');break;
    case 'domino_builder':place(190,108,235,108);note('세 실제 도미노 낙하와 벽 옆 상대의 연쇄 사거리.');break;
    case 'symbiote':place(90,108,140,122);b.hero.side=0;note('살아 있는 두 촉수 HP를 유지한 첫 우측 끝의 접촉 사거리.');break;
    case 'gulper':
      b.hero.resource=0;b.hero.spitDeadline=0;b.hero.stage=0;b.hero.progress=0;
      a.objects.push(projectile(a,q,'fixture-edible-first',245,108,-180),projectile(a,q,'fixture-edible-second',280,112,-90));
      note('식량 재고는0에서 시작. 두 실제 허용 탄이 서로 다른 입 열림에 도달할 수 있도록 배치. 실패한 포획은 그대로 실패로 집계.');break;
    case 'burrower':place(70,108,190,108);q.vy=20;q.cl.speed=20;note('120단위 실제 잠복 경로와 초속20의 옆이동 표적. 실제50단위 이동을 채운 경우에만 출구 방향 보정 기회를 얻음.');break;
    case 'flash_draw':place(190,108,240,108);note('실제 돌진과 벽 반사가 발생하는 오른쪽 훈련 배치.');break;
    case 'duel_guard':place(200,108,245,108);b.hero.phase='idle';b.hero.parried=false;b.hero.next=24;q.state.punchAim={angle:Math.PI};q.next=30;note('실제13tick 방어 자세와, 이미 방향을 고정한 상대 주먹의30tick 공격 예약. 패링 성공 여부는 엔진 판정.');break;
    case 'crescent_reaper':place(90,108,130,108);note('실제 회전 낫 끝과 끌기 경로를 확인하는 거리40.');break;
    case 'infinity_adept':note('기존 시연의 공간 에너지 소진 준비 상태를 보존, 실제 방출 판정.');break;
    case 'chronarch':note('실제 시간장 준비 위치와 훈련 상대. 제어 시간 및 면역은 그대로.');break;
    case 'room_surgeon':note('겹치지 않는 두 합법 좌표 사이의 실제 교환·후속 절단.');break;
    case 'trickster':place(30,108,70,108);note('실제 스프링 반경 안에서 시작하고 실제 모루 예고는 그대로 기다림. 왼쪽벽방향스프링효과와연계. 사전열거10위치×3레벨진단의첫양수배치를사용하며전체실패행도docs/evidence-v2.4/trickster-fixture-grid.json에보존.');break;
    case 'turret_engineer':b.hero.demoTurret=true;note('이전 유효 공격4회의 성장 상태인 기존 포탑 한 개. 발사·파괴는 공통 엔진.');break;
    case 'thread_puppet':place(230,108,273,108);note('반경17에서 초기 몸체 비접촉. 사전220/265,230/273,235/273,200/250 격자의 첫 전등급 유효 배치. 실제 인형 귀환과 벽 반동을 검사.');break;
    case 'one_punch':place(180,108,230,108);note('사전70/120,100/150,180/230 격자의 첫 전등급 유효 배치. 실제 긴 충전·고정 예고·넉백 뒤 영역 판정. 충전시간을 단축하지 않음.');break;
    case 'cue_master':{
      place(90,108,230,115);b.hero.next=120;const hp=b.maxHp*.14;
      a.objects.push({id:'fixture-cue-in-motion',kind:'hero-cue',hero:true,owner:b,creatorId:b.id,damageOwnerId:b.id,field:true,x:270,y:50,vx:80,vy:130,r:10,hp,maxHp:hp,mass:1.15,power:HEROES[id].power,born:-1,expires:420,solid:true,tags:['physical','cuttable'],bounces:0,ownerPropelled:true,lastImpulseActor:b.id,rootAttackId:'fixture-cue-original',attackCap:2.4,hit:new Set()});
      note('이미밀린기존흰공한개가오른쪽벽에실제로반사한뒤상대와접촉. 반사횟수0에서시작하며별도공을추가하지않음.');break;
    }
    case 'wall_runner':place(a.inset+b.r,108,70,108);b.hero.wallReady=true;b.vy=80;b.cl.speed=b.hero.baseSpeed=172;note('실제 왼쪽 벽 접촉에서 벽 달리기를 시작하는 기존 이동 상태.');break;
    case 'balloon_brawler':place(205,108,255,108);note('실제 팽창과 공기 질주가 벽 옆 표적과 만나는 배치.');break;
  }
  return true;
}

import {signaturePick} from '../content/signature-v3.js';

// The battle HUD uses these short aliases. Keep saved report text independent
// of the renderer; the parity test checks every lane and level against the HUD.
const moves={
  gomu_pirate:['교차 난타','이중 팽창','반동 돌진','쐐기 연타','거대 낙하','접힘 강타','폭풍 난타','초거대 철권','반동 유성'],
  muhahan:['접힘 절단','엇갈린 파동','반전 장막','이중 수렴','사출 회랑','접근 봉쇄','푸른 접힘','자색 해일','무한 경계'],
  mace:['벽 파편','회전 돌풍','내리치기','반동 올려치기','쌍철퇴 소용돌이','균열 추적','사방 압착','거신의 쌍추','천공 낙하'],
  seed:['덩굴 연결','세 갈래 꽃잎','가시 갑옷','가시 발아','연쇄 꽃폭죽','거대 열매','세계수 포위','나선 개화','정원 재생'],
  cue_master:['두 번째 쿠션','흰 공 가속','정조준','세 벽 폭발','더블 히트','귀환 사격','네 벽 결정타','브레이크 샷','관통 직격'],
  scrap_mech:['파츠 추적','장갑 복구','코어 가속','협공','로켓 주먹','배기 궤적','편대 강하','거신 합체','대기권 돌파'],
  crimson:['벽 폭발','잔불 누적','재돌진','연쇄 폭발','재점화','불새 추격','태양 폭발','일식','불새 돌격'],
  frost:['서리 파쇄','빙판 자국','냉기 반격','조각 재결집','빙벽 돌출','얼음꽃','빙하 파쇄','눈사태','빙결 반격'],
  bolt:['추가 질주','전류 연결','종점 낙뢰','지그재그','핀 왕복','과충전 방전','백색 섬광','연쇄 전도','뇌운 방전'],
  blade:['역회전','갈래 검기','발도','원형 베기','쌍월 귀환','재참격','열두 달','보름달','그림자 발도'],
  portal:['공간 충격','입구 전이','탄환 보관','재출현','폐문 폭발','출구 사격','기습','균열 붕괴','차원 포화'],
  summoner:['잔상 돌진','표적 도약','그림자 확대','교차 협공','쌍방 급습','재합류','군단 돌진','포위 사냥','거대 그림자'],
  crystal:['반사','저장 파편','방패 밀치기','거울상','파편 회수','방벽 돌진','반사 역류','파편 폭풍','성문 압착'],
  beam:['관통파','부채꼴','재조준','중심선','광선 합류','마무리탄','집중 관통','수평선','광탄 연사'],
  prism:['벽 분광','빛 회수','굴절','세 색 섬광','백색탄','굴절 고리','일곱 빛','백색 별','무지개 감옥'],
  gravity:['중심 충격','벽 충격파','위성 이탈','우물 붕괴','역방향 파동','별똥별','특이점','초신성','위성 낙하'],
  hourglass:['모래탄','잔상 재현','위치 회귀','반격선','시간 협공','귀환 관통','기억 반격','열두 시각','열두 갈래']
};
// Short names for secondary steps in order 3ABC, 6ABC, 12ABC, 18ABC.
// Used on confirmed actions only. Selection cards retain their full copy.
const supporting={
  gomu_pirate:['짧은 잽','풍선 방어','벽 차기','쌍주먹','압축 포탄','맞반동','엇박자 훅','충돌 팽창','회수 주먹','갑판 협공','대폭발','마지막 반동'],
  muhahan:['청색 매듭','밀어내기','간격 방어','끌림 선','역류','잔류 장막','회수 고리','측면 사출','차단 반격','접힘 격자','경계 방출','중앙 결계'],
  mace:['끝 밀기','회전 가속','중량 타격','반동 납추','보조 철구','인양 관절','벽 연타','반경 확장','벽 균열','벽 충격 저장','회전축 전진','추가 낙하'],
  seed:['씨앗 심기','개화 유도','씨앗 회수','뿌리 갈고리','꽃가루 주머니','씨앗 바구니','덩굴 감속','새싹 생성','갑옷 씨앗','추가 덩굴','꽃 재발사','열매 수확'],
  cue_master:['첫 쿠션','보조 공','조준선','경로 띠','넓은 큐','각도 조준','충전 보존','보조 공 복귀','조준 연장','경계 쿠션','추가 보조 공','중심 재조준'],
  scrap_mech:['장갑 분리','장갑 회수','경량 가속','추진 장갑','자석 팔','방열판','파츠 전환','조립 반발','저체력 가속','파츠 재점화','원거리 회수','코어 과충전'],
  crimson:['불씨 심기','열기','벽 가속','화약 고리','불꽃 꼬리','분사구','쌍불씨','점화','방향 전환','폭탄 꽃','불길 재생','경계 도약'],
  frost:['서리 파동','벽 서리','얼음막','얼음 송곳','스케이트','얼음 왕관','남은 냉기','고드름','얼음막 복원','경계 파쇄','얼음 통로','왕관 재결정'],
  bolt:['신속 조준','전하','전력 저장','점화 코일','전도 핀','낙뢰 고리','준비 단축','추가 핀','전력 보존','즉시 충전','모서리 핀','잔여 전력'],
  blade:['첫 휘두르기','초승달 연장','칼집 충전','작은 달','갈라진 날','달빛 칼집','검무 연결','초승달 재생','잔상 회피','추가 달','검기 반사','발도 완충'],
  portal:['후방 출구','잔류 입구','방향 유지','가속 링','접촉 테두리','보조 링','출구 보정','재진입 파열','공간탄','양쪽 출구','경계 입구','출구 발사대'],
  summoner:['충돌 잔상','표식','그림자 회수','그림자 리본','추적 발톱','검은 망토','잔상 조준','쌍둥이 소환','그림자 분리','잔상 재생','표식 이전','그림자 결집'],
  crystal:['정면 방어','조각 생성','몸통 방패','반사경','위성 고리','방패 날개','결정탄','파편 고정','방패 수리','반사탄 분리','조각 순환','보조 방벽'],
  beam:['충전 연장','넓은 파동','속사','집속 렌즈','보조 렌즈','보조 전지','충전 보존','양방향 파동','세 번째 탄','추가 파동','부채꼴 반사','추가 사격'],
  prism:['세 갈래 광선','중심 집중','빛 자국','보조 프리즘','오목 렌즈','회전 유리','바깥 빛','집광 폭발','재굴절','색 추가','끝빛 회수','경계 굴절면'],
  gravity:['중심 인력','반발','작은 별','중량 고리','반발 링','두 번째 위성','후방 우물','근접 반발','타원 궤도','추가 인력','척력 확장','공전축 이동'],
  hourglass:['피격 기록','발자취','귀환점','기록 구슬','추적 시침','모래 고리','방향 기록','잔상 조정','모래 폭발','기록 복제','궤적 역재생','귀환점 재사용']
};

const offsets={9:0,15:3,20:6};
const subOffsets={3:0,6:3,12:6,18:9};
const hiddenBase={
  gomu_pirate:{'signature-piston':'탄성 주먹','signature-piston-burst':'주먹 반동'},
  muhahan:{'signature-blue-fold':'청색 인력','signature-gap-ward':'접근 차단','signature-gap-release':'장막 반발'}
};
// Only actions that can actually deal damage for this owner. A reflected
// projectile can retain the original kind while its source is the new owner.
const attacks={
  crimson:{blaze:'불꽃 돌진',burn:'화상'},frost:{icewave:'서리 파동','ice-fracture':'빙결 파쇄'},
  bolt:{dash:'번개 돌진'},mace:{mace:'철퇴 강타'},seed:{bloom:'씨앗 개화'},
  blade:{crescent:'초승달 검격'},portal:{portalstrike:'차원 급습','exit-cut':'출구 베기'},
  summoner:{shadow:'그림자 협공'},crystal:{shard:'수정 파편'},beam:{beam:'집중 포격'},
  cue_master:{'hero-cue':'쿠션 타격'},scrap_mech:{scrap_mech:'분리 장갑'},
  prism:{prism:'분광 사격'},gravity:{collapse:'중력 붕괴'},hourglass:{echo:'시간 잔상'}
};
const common={body:'몸체 충돌',wallslam:'벽 충돌',block:'유효 방어',ko:'KO',absorb:'흡수',
  'largest-hit':'가장 큰 피격',blade:'검격',trinity:'회전 검격','ice-shatter':'빙결 파쇄',familiar:'소환 공격',poison:'독'};
const legacy=Object.assign({},...Object.values(attacks));
const get=(o,k)=>o&&Object.hasOwn(o,k)?o[k]:undefined;
const move315={
  sig_stormcloud:{'storm-wire':'전선 감전','storm-lightning':'삼각뇌옥','storm-surge':'대낙뢰','storm-center':'중심 낙뢰','storm-net':'천둥 그물','storm-after':'추가 낙뢰'},
  sig_blackfang:{'fang-bite':'물기','fang-devour':'포식','fang-return':'역도약','fang-extra':'추가 물기'},
  sig_tagbomb:{'tag-blast':'시한폭탄'},
  sig_baseball:{'baseball-homer':'홈런','baseball-hit':'안타','baseball-wall':'벽 충격'},
  sig_iai:{'iai-cut':'발도','iai-trace':'잔흔','iai-twin':'이도류','iai-flash':'절공일섬'},
  sig_siege:{'siege-shell':'기동탄','siege-blast':'곡사포','siege-barrage':'탄막포격','siege-carpet':'융단폭격','siege-heavy':'천공중포'},
  sig_angler:{'angler-hook':'낚싯바늘','angler-harpoon':'작살낚시','angler-reel':'낚시 충돌','angler-fly':'플라이피싱','angler-splash':'월척','angler-fish':'바다의 왕'},
  sig_bido:{'bido-throw':'비도 투척','bido-recall':'비도 회수','bido-reverse':'역류','bido-echo':'천수귀환','bido-bleed':'출혈','bido-burst':'과다출혈','bido-cut':'사망유희'},
  sig_judge:{'judge-reparation':'손해배상','judge-verdict':'유죄','judge-penalty':'추가 처벌','judge-fine':'벌금형','judge-prison':'무기징역','judge-final':'최후의 심판'},
  sig_potential:{'potential-discharge':'전위차'},
  sig_meteor:{'meteor-front':'유성 돌진','meteor-tail':'유성 분사'},
  sig_daesong:{'daesong-jab':'송풍권','daesong-heavy':'종결 정권'},
  sig_slot:{'slot-reward':'위로타','slot-flare':'당첨 강타'},
  sig_golden:{'golden-shot':'슛','golden-goal':'득점','golden-miss':'빗나감','golden-win':'3골 승리'}
};
const expansionNames={
  sig_stormcloud:'삼각뇌옥',sig_blackfang:'그림자 사냥',sig_tagbomb:'폭탄 돌리기',sig_baseball:'스윙',
  sig_iai:'발도',sig_siege:'곡사포',sig_angler:'낚시',sig_bido:'비도 투척',sig_judge:'재판',
  sig_potential:'전위차',
  sig_meteor:'유성 분사',
  sig_daesong:'송풍권',
  sig_slot:'트리플 릴',
  sig_golden:'골문 슈팅',
  sig_fencing:"투셰",
  sig_eclosion:"고치와 두 날개",
  sig_polarity:"주먹과 별",
  sig_paint:"스탬프 인쇄",
  sig_twin_shadow:'반가면의 수호',sig_daldong:'열네 가지 손맛',sig_shooter:'고정 스코프',sig_rebound:'벽 반사 열기',
  sig_bomb_reborn:'부착 기폭',
  sig_current:'밀물과 썰물',
  sig_dice:'운명의 1~6',
  sig_mason:'임시 연성벽',
  sig_pendulum:'천장 진자운동',
  sig_sporearmor:'방어 포자갑옷',
  sig_golden_spin:'회전 철구',sig_vampire:'송곳니',
  sig_brawler:'난투 연타',sig_taichi:'태극 되치기',sig_rail:'레일 충각',sig_bomb:'도화 폭발',
  sig_one_punch:'거대 주먹',sig_balloon:'탄성 반발',sig_warlord:'잡아 메치기'
};
function skillName(id,event,owner){
  if(typeof id!=='string')return;
  const [prefix,job,step,dir]=id.split(':');
  if(prefix==='v3'&&get(expansionNames,job)){
    if(owner&&owner.classId!==job)return job==='sig_bomb'&&event.kind==='bomb-blast'?'폭탄 되치기':undefined;
    if(step==='base'&&dir==='a')return get(get(move315,job),event.kind)??expansionNames[job];
    const pick=signaturePick(job,step,dir);
    if(!pick||pick.id!==id||owner&&owner.level+1<pick.level)return;
    if(owner&&(step==='domain'?owner.awakeningPick:owner.augmentPicks?.[step])!==dir)return;
    return pick.name;
  }
  if(prefix!=='v3'||!get(moves,job)||owner&&owner.classId!==job)return;
  if(id==='v3:'+job+':base:a')return get(get(hiddenBase,job),event.type==='signature-spawn'?'signature-'+event.kind:event.kind);
  const card=signaturePick(job,step,dir);
  if(!card||card.id!==id)return;
  if(owner){
    const pick=step==='domain'?owner.awakeningPick:owner.augmentPicks?.[step];
    if(owner.level+1<card.level||(pick!=null||owner.augmentPicks)&&pick!==dir)return;
  }
  if(step==='domain')return card.name;
  const i='abc'.indexOf(dir);
  return moves[job][offsets[step]+i]||supporting[job][subOffsets[step]+i];
}

// Resolve against this match only. Leave unrecognised IDs explicit so an
// audit can flag them. Never substitute the player's present inventory.
export function attackName(e,builds=[]){
  if(e.type==='block'||e.type==='ko')return common[e.type];
  if(e.kind==='wallslam'||e.kind==='largest-hit')return common[e.kind];
  const owner=ownerOf(e,builds);
  const id=e.abilityId??e.domainId;
  if(e.reflected){
    const creator=builds.find(b=>b.id===e.creatorId);
    const original=get(get(attacks,creator?.classId),e.kind);
    return original?original+' 반사':'투사체 반사';
  }
  const skill=skillName(id,e,owner);
  if(skill)return skill;
  return get(get(attacks,owner?.classId),baseKind(e,owner))||get(common,e.kind)||
    (!owner||!owner.rulesetId?get(legacy,e.kind):null)||'기타 피해';
}

// One representative signal per base move. In particular, the field owns
// the later pulse, and a volley of shards/prisms shares one attack root.
const baseSignals={
  gravity:['field/gravity','collapse'],seed:['field/seed','bloom'],
  beam:['skill/beam','beam'],frost:['skill/icewave','icewave'],bolt:['skill/dash','dash'],
  blade:['shot/crescent','crescent'],portal:['skill/portal','portalstrike'],
  summoner:['shot/shadow','shadow'],crystal:['shot/shard','shard'],prism:['shot/prism','prism'],
  cue_master:['field/hero-cue','hero-cue'],mace:['hit/mace','mace'],
  crimson:['hit/blaze','blaze'],hourglass:['hit/echo','echo'],scrap_mech:['hit/scrap_mech','scrap_mech']
};
function baseKind(e,b){
  const pair=get(baseSignals,b?.classId);
  return pair&&pair[0]===e.type+'/'+e.kind?pair[1]:e.kind;
}
export function lockedBuilds(frame){
  return frame.balls.map(b=>({id:b.id,classId:b.classId,level:b.level,rulesetId:frame.rulesetId,
    augmentPicks:b.signature?.augmentPicks??b.augmentPicks,awakeningPick:b.signature?.awakeningPick??b.awakeningPick}));
}
function ownerOf(e,builds){
  const b=builds.find(b=>b.id===e.sourceId);
  return b?.signature?lockedBuilds({balls:[b],rulesetId:b.rulesetId})[0]:b;
}
export function attackKey(e,builds=[]){
  if(e.kind==='wallslam')return e.kind;
  const owner=ownerOf(e,builds);
  const id=e.abilityId??e.domainId;
  if(e.reflected)return 'reflect:'+(e.creatorId??'')+':'+e.kind;
  if(id?.endsWith?.(':base:a'))return id+':'+e.kind.replace(/^signature-/,'');
  return id??baseKind(e,owner);
}
export function knownAbility(e,builds=[]){
  const id=e.abilityId??e.domainId;
  return !id||!!skillName(id,e,ownerOf(e,builds));
}
export function castIdentity(e,builds=[]){
  const root=e.rootAttackId??e.attackId??e.objectId??e.eventId??e.seq;
  return JSON.stringify([e.matchId,e.sourceId,root,attackKey(e,builds)]);
}

export function resolveCast(e,builds=[]){
  if(e.kind==='spore311-dot'||!e.sourceId||e.cancelled||e.rejected||e.failed||e.warning||e.active===false||e.phase==='setup'||e.phase==='route-warning')return null;
  if(!['signature','signature-spawn','domain-start','field','shot','skill','hit'].includes(e.type))return null;
  const b=ownerOf(e,builds);
  if(!b||b.classId==='sig_rebound')return null;
  const id=e.abilityId??e.domainId;
  let priority;
  if(id){
    if(!skillName(id,e,b))return null;
    const step=id.split(':')[2];
    if(e.type==='signature'&&e.kind==='transcend'&&step==='20')priority=5;
    else if(e.type==='domain-start'&&step==='domain')priority=4;
    // The Lv.15 build-defining move may interrupt an ordinary augment.
    // Within either group preserve first appearance and then sequence.
    else if(e.type==='signature'&&e.kind==='augment'&&/^(3|6|9|12|15|18)$/.test(step))priority=step==='15'?3:2.5;
    else if(step==='base'&&get(expansionNames,b.classId)&&
      (e.type==='hit'&&e.damage>0||e.type==='skill'&&['brawler-start','taichi-release','rail-launch','bomb-spawn','grab-start'].includes(e.kind)))priority=2;
    else if(e.type==='signature-spawn'&&step==='base'&&['piston','blue-fold','gap-ward'].includes(e.kind))priority=2;
    else return null;
  }else{
    if(get(baseSignals,b.classId)?.[0]!==e.type+'/'+e.kind)return null;
    if(e.type==='hit'&&!(e.damage>0))return null;
    priority=e.type==='hit'||b.classId==='crystal'?1:2;
  }
  return {name:attackName(e,builds),key:attackKey(e,builds),priority,duration:priority===5?960:priority===4?880:660};
}

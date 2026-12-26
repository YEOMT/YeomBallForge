import {signatureStats,signatureProfile,ordinaryBodyScale} from './packages/content/signature-stats.js';
import {SIGNATURE_CLASSES,SIGNATURE_ARCHIVE,signatureName,SIGNATURE_RULESET} from './packages/content/signature-v3.js';
import {resolveBallVisual,barrelUrl} from './visual-assets.js';
import {displayLevelText} from './packages/content/economy.js';
import {signatureElement,signatureMatchup,SIGNATURE_ELEMENT_NAMES as names} from './packages/content/signature-elements.js';
import {catalog} from './ball-catalog.js';
import { CLASSES, SIGNATURE_PROFILES, ELEMENTS, COMBAT } from './packages/content/classes.js';
import { getBall, PATHS, tierOf } from './packages/content/balls.js';
import {evolutionDescription} from './packages/content/evolution.js';
import {DOMAINS} from './packages/content/domains.js';

export const htmlEsc = value => String(value ?? '').replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
export const tierLabel = build => 'Lv.' + displayLevelText(build);
export function ballOf(build){
  if(build?.rulesetId===SIGNATURE_RULESET||build?.ballId?.startsWith('v3:')){
    const [,id,lv]=build.ballId?.split(':')||[],level=build.level??Number(lv)-1;
    const classId=build.classId||id||'basic',row=SIGNATURE_CLASSES[classId]??SIGNATURE_ARCHIVE[classId];
    const name=build.ballName||signatureName(classId,level);
    return {id:build.ballId,classId,element:build.element,level,prestige:build.prestige??0,tier:tierOf(level),color:row?.c,name,profileName:name,hidden:!!row?.hidden,rulesetId:SIGNATURE_RULESET,
      finalBulkPick:build.finalBulkPick??build.signature?.finalBulkPick,abilityRevision:build.abilityRevision,targetDisplayLevel:build.targetDisplayLevel,
      modifiers:build.modifiers,augmentPicks:build.augmentPicks??build.signature?.augmentPicks,
      awakeningPick:build.awakeningPick??build.signature?.awakeningPick};
  }
  return getBall(build?.ballId) || { ...(CLASSES[build?.classId] || CLASSES.basic), classId:build?.classId || 'basic', tier:tierOf(build?.level || 0) };
}
export const pathLabel = path => PATHS[path]?.name || '공용';
const portraitSource=(v,large)=>(large?v.cardUrl:v.iconUrl)||v.fallbackPortraitUrl;
export function portraitUrl(ball,large=false){
  return portraitSource(resolveBallVisual(ball),large);
}

export function portrait(ball, className = '') {
  const v=resolveBallVisual(ball),large=className.includes('hero')||className.includes('art-card');
  const backup=v.visualId?' data-ball-fallback="'+v.classId+'" data-ball-stage="'+(['attack','deployed'].includes(v.form)?v.form+'-':'')+v.stage+'" data-ball-kind="'+(large?'card':'icon')+'"':'';
  const src=portraitSource(v,large);
  // Baseball card and icon textures already contain the resting bat.
  const barrel=v.classId==='sig_siege'?barrelUrl(v):null;
  const gun=barrel?'<img style="position:absolute;left:39%;top:'+(v.form==='deployed'?'12.6%':'18%')+';width:'+(v.form==='deployed'?'83.4%':'71.2%')+';height:auto;transform-origin:15% 50%;transform:translateY(-50%) rotate(-12deg);pointer-events:none" src="'+htmlEsc(barrel)+'" alt="" decoding="async" loading="lazy">':'';
  return '<span class="ball-portrait ' + className + '" style="'+(barrel?'position:relative;overflow:visible;':'')+'--ball-color:' + htmlEsc(ball?.color || v.accent || '#a3b7ce') + '"><img'+backup+' src="' + htmlEsc(src) + '" alt="" decoding="async" loading="lazy">'+gun+'</span>';
}

export function weightLine(ball,{compact=false,party=false}={}){
  const {maxHp,bodyDamage}=signatureStats(ball.classId,ball.level,ball.modifiers,ball.prestige,ball.signature??ball,undefined,party);
  const scale=ball.classId==='sig_pendulum'?(party?.85:.92):ordinaryBodyScale(ball.classId,ball.level,party);
  // Round as the server does before formatting fractional contact damage.
  const hp=Math.round(maxHp*10)/10,contact=Math.round(bodyDamage*scale*10)/10;
  if(compact)return '<small>HP '+hp+' · 몸통 데미지 '+contact+'</small>';
  return '<span class="sf-weight"><span>최대HP <b>'+hp+'</b></span><span>몸통 데미지 <b>'+contact.toFixed(1)+'</b></span></span>';
}
export function ballStats(ball, level = 20 - (ball?.tier || 20)) {
  if(ball?.rulesetId===SIGNATURE_RULESET){
    const build=ball.signature??ball;
    const cl=signatureProfile(ball.classId,level,build);
    const stats=signatureStats(ball.classId,level,ball.modifiers,ball.prestige,build,cl);
    return {hp:stats.maxHp,attack:stats.baseAttack,speed:Math.round((cl.speed||1)*(ball.modifiers?.speed||1)*100)/100};
  }
  const cl = SIGNATURE_PROFILES[ball?.classId] || CLASSES[ball?.classId] || CLASSES.basic;
  return {
    hp:Math.ceil((COMBAT.hpBase + level * COMBAT.hpPerLevel) * (cl.hpScale || 1) * (ball?.modifiers?.hp || 1)),
    attack:Math.round((COMBAT.attackBase + level * COMBAT.attackPerLevel) * (ball?.modifiers?.attack || 1) * 10) / 10,
    speed:Math.round((cl.speed || 1) * (ball?.modifiers?.speed || 1) * 100) / 100,
  };
}

export function statLine(ball, level) {
  const stats = ballStats(ball, level);
  if(ball.classId==='sig_pure_basic')return weightLine({...ball,level:level??ball.level});
  return '<span class="ball-stats"><span>♥ HP <b>' + stats.hp + '</b></span><span>✦ 기본 공격 <b>' + stats.attack + '</b></span><span>➜ 속도 <b>' + stats.speed + '</b></span></span>';
}
export function combatIdentity(ball){
  const evolution=evolutionDescription(ball.classId),awakening=ball.tier<=3?DOMAINS[ball.classId]:null;
  return `<span class="ball-evolution"><b>전투 진화</b> ${htmlEsc(evolution)}</span>${awakening?`<span class="ball-awakening"><b>영역 · ${htmlEsc(awakening.name)}</b> ${htmlEsc(awakening['grade'+(ball.rulesetId===SIGNATURE_RULESET?effectiveDisplayLevel(ball):21-ball.tier)])}<br>충전 뒤 8초간 전개<br>대응 · ${htmlEsc(awakening.counterplay)}</span>`:''}`;
}

export function ballCard(ball, {action, disabled = false, selected = false, compact = false, discovery = false, level} = {}) {
  const cl = CLASSES[ball.classId] || CLASSES.basic;
  const info=ball.rulesetId===SIGNATURE_RULESET&&catalog[ball.classId];
  const element=info?ball.element??signatureElement(ball.classId):null;
  const tag = info?(ball.hidden?'히든 · ':'')+names[element]:ball.hidden ? '히든' : ball.common ? '공용' : pathLabel(ball.path);
  const heading = '<span class="ball-card-top">' + portrait(ball) + '<span><span class="ball-tag">' + (discovery ? '' : (ball.rulesetId===SIGNATURE_RULESET?tierLabel(ball):'Lv.'+(21-ball.tier)) + ' · ') + htmlEsc(tag) + '</span><strong>' + htmlEsc(ball.rulesetId===SIGNATURE_RULESET?ball.name:cl.name||ball.name) + '</strong></span></span>';
  const detail = statLine(ball, level) + '<span class="ball-trigger">출전 속성 · '+htmlEsc(ball.hidden?'선택한 경로의 속성':ELEMENTS[ball.element]?.name||'무속성')+'</span><span class="ball-description">' + htmlEsc(ball.description || cl.description) + '</span>' +
    (!compact ? '<span class="ball-trigger"><b>전투 스킬</b> ' + htmlEsc(ball.trigger || cl.trigger) + '</span><span class="ball-weakness"><b>약점</b> ' + htmlEsc(ball.weakness || cl.weakness) + '</span>' : '');
  const summary='<span class="ball-description">'+htmlEsc(cl.shortDescription||cl.cardLine||ball.cardLine||cl.trigger||ball.trigger||cl.description)+'</span>';
  const description=ball.classId==='sig_pure_basic'
    ?(compact?'':statLine(ball,level))+'<span class="ball-description">패시브 · 고유 공격 없음</span>'
    :info?(compact?'':statLine(ball,level))+'<span class="ball-trigger">'+
      htmlEsc(info.style)+'</span>'+
      '<span class="ball-description">'+htmlEsc(info.intro)+'</span>'
    :compact?summary:detail+combatIdentity(ball);
  const contents = heading + (discovery?'':description) + (action ? '<span class="ball-pick">' + (selected ? '현재 공 유지' : '이 공 선택 →') + '</span>' : '');
  return action ? '<button type="button" class="ball-card' + (compact?' ball-card-compact':'') + (selected ? ' is-selected' : '') + '" data-action="' + action + '" data-value="' + htmlEsc(ball.id) + '"' + (disabled ? ' disabled' : '') + '>' + contents + '</button>' : '<article class="ball-card'+(compact?' ball-card-compact':'')+'">' + contents + '</article>';
}

export function pathCards({action = 'choosePath', disabled = false,paths} = {}) {
  return '<div class="ball-path-grid">' + Object.values(PATHS).filter(p=>!paths||paths.includes(p.id)).map(path => '<button type="button" class="ball-path-card" data-action="' + action + '" data-value="' + htmlEsc(path.id) + '"' + (disabled ? ' disabled' : '') + '><span style="color:' + htmlEsc(path.color) + '">' + htmlEsc(path.icon) + '</span><strong>' + htmlEsc(path.name) + '</strong></button>').join('') + '</div>';
}

export function affinitySummary(key){
  const {strong,weak}=signatureMatchup(key);
  return strong?names[strong]+'에 강함 · '+names[weak]+'에 약함':'상성 없음';
}
export function affinityLines(key){
  const {strong,weak}=signatureMatchup(key);
  return strong?`<span>${names[strong]}에게 주는 데미지 +6%</span><span>${names[weak]}에게 받는 데미지 +6%</span>`:
    '<span>주는 데미지와 받는 데미지 모두 그대로</span>';
}

// Legacy rulesets only.
export function elementMatchup(elementId) {
  const element = ELEMENTS[elementId];
  return element?.strong ? element.name + ' · ' + ELEMENTS[element.strong].name + '에게 ×1.20 · ' + ELEMENTS[element.weak].name + '에게 ×0.85' : '공용 속성 · 상성 보정 없음';
}

export function eliminationText(row, room) {
  if (!row) return '';
  const killer = row.killedByName || room?.players?.find(p => p.id === (row.killedById || row.eliminatedBy))?.name;
  if (killer) return killer + '에게 탈락';
  if (row.rank === 1) return '최후의 승자';
  if (row.cause === 'timeout' || row.reason === 'timeout') return '제한시간 판정';
  if (row.cause === 'pressure') return '전장 압박으로 탈락';
  if (row.cause === 'storm' || row.cause === 'arena') return '전장 피해로 탈락';
  return row.alive === false ? '탈락' : row.rank ? '경기 종료' : '생존 중';
}

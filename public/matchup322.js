import {SIGNATURE_CLASSES} from './packages/content/signature-v3.js';
import {signatureElement,signatureBonus,SIGNATURE_ELEMENT_NAMES as names} from './packages/content/signature-elements.js';
import {htmlEsc as esc} from './ball-ui.js';

const assigned=ball=>ball?.ready!==false&&ball?.classLocked!==false&&Object.hasOwn(SIGNATURE_CLASSES,ball?.classId)
  ?signatureElement(ball.classId):null;
const known=key=>Object.hasOwn(names,key);

function hint(a,b,first='내',second='상대'){
  if(!known(a)||!known(b))return '<span class="elm322 pending">출전 공 확정 후 표시</span>';
  const mine=signatureBonus(a,b)>1,theirs=signatureBonus(b,a)>1;
  const text=mine?first+' 데미지 +6%':theirs?second+' 데미지 +6%':'상성 없음';
  return '<span class="elm322 '+(mine?'plus':theirs?'against':'even')+'">'+text+'</span>';
}

// Only confirmed entries count. A last-used portrait or a growing ball does
// not identify the current opponent or the student's selected battle slot.
export function challengeHint(own,opponent){
  return hint(assigned(own),assigned(opponent));
}

function row(left,right,viewer){
  const personal=left.id===viewer;
  const label=personal?'내 공':esc(left.name);
  return '<li><span><b>'+label+'</b> '+names[left.element]+'</span><i>vs</i><span><b>'+
    esc(right.name)+'</b> '+names[right.element]+'</span>'+
    (personal?hint(left.element,right.element):hint(left.element,right.element,'왼쪽','오른쪽'))+'</li>';
}

// The consent and final snapshots both keep the two seats on each side
// together. Use the invitation snapshot even if the leaderboard changes.
export function duoPreview(sides,viewer){
  const side=sides.findIndex(pair=>pair.some(p=>p.id===viewer));
  if(side<0||sides.length!==2||sides.some(pair=>pair.length!==2))return '';
  const seat=p=>({...p,element:assigned(p)});
  const own=seat(sides[side].find(p=>p.id===viewer));
  const targets=sides[1-side].map(seat);
  if(!known(own.element)||targets.some(p=>!known(p.element)))return hint(null,null);
  return '<ul class="targets322" aria-label="내 공과 상대별 상성">'+targets.map(p=>row(own,p,viewer)).join('')+'</ul>';
}

// Never rebuild the elements for an old chart from the current class table.
export function chartHints(chart,viewer){
  if(!chart.every(p=>known(p.element)))return '';
  const me=chart.find(p=>p.id===viewer);
  if(chart.length===2){
    const a=me??chart[0],b=chart.find(p=>p.id!==a.id);
    if(!b)return '';
    return '<footer class="match322">'+names[a.element]+' vs '+names[b.element]+' · '+
      (me?hint(a.element,b.element):hint(a.element,b.element,esc(a.name),esc(b.name)))+'</footer>';
  }
  if(chart.length!==4||chart.some(p=>!p.team))return '';
  const left=chart.filter(p=>p.team===(me??chart[0]).team),right=chart.filter(p=>!left.includes(p));
  if(left.length!==2||right.length!==2)return '';
  const sources=me?[me]:left;
  return '<details class="match322"><summary>상대별 상성</summary><ul class="targets322">'+
    sources.map(a=>right.map(b=>row(a,b,viewer)).join('')).join('')+'</ul></details>';
}

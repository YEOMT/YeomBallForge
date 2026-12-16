import {FINAL_BULK} from './packages/content/signature-stats.js';
import {effectiveDisplayLevel} from './packages/content/economy.js';
import {SIGNATURE_CLASSES as classes,AUGMENT_LEVELS,signatureName} from './packages/content/signature-v3.js';
import {signaturePreset} from './packages/content/signature-build.js';
import {choiceInfo,passiveStage} from './signature-choice.js';
import {portrait,htmlEsc as esc} from './ball-ui.js';

// Keep the home lab normal-only. Results can temporarily unlock accepted
// classes from the current lesson, never public spectators' discoveries.
export const reviewIds=ids=>Object.values(classes).filter(c=>c.hidden&&Array.isArray(ids)&&ids.includes(c.id)).map(c=>c.id);
const available=state=>Object.values(classes).filter(c=>!c.hidden||state.acceptedHidden?.includes(c.id));
const levels=Array.from({length:23},(_,i)=>[i,i===22?'Lv.23 MAX':'Lv.'+(i+1)]);
const choices=[...AUGMENT_LEVELS,16].sort((a,b)=>a-b);
const select=(label,key,current,items)=>`<label>${label}<select data-practice-setting="${key}">${items.map(([id,name,title])=>
  `<option value="${esc(id)}" ${String(current)===String(id)?'selected':''} title="${esc(title||name)}">${esc(name)}</option>`).join('')}</select></label>`;
export function labBuild(state,side){
  const level=Number(state[side+'Level']);
  const pattern=AUGMENT_LEVELS.map(lv=>state[side+lv]||'a').join('');
  const jobs=available(state),job=jobs.find(c=>c.id===state[side])??jobs[0];
  return signaturePreset(job.id,Math.min(19,level),pattern,state[side+16]||'a',Math.max(0,level-19),level===22?state[side+23]||'a':null);
}

export function labPreview(state,side){
  const b=labBuild(state,side),c=classes[b.classId];
  const lanes=Object.values(b.augmentPicks).join('').toUpperCase();
  const lane=c?.u['ABC'.indexOf(lanes[0])]?.[0];
  const pattern=new Set(lanes).size===1?lane+' × '+lanes.length:[...lanes].join(' · ');
  const area=c?.a['ab'.indexOf(b.awakeningPick)]?.[0];
  return '<article data-side="'+side+'"><small>'+(side==='left'?'내 공':'상대 공')+' · Lv.'+(b.finalBulkPick?'23 MAX · '+FINAL_BULK[b.finalBulkPick].name:effectiveDisplayLevel(b))+'</small>'+
    portrait(b,'ball-portrait-hero')+'<strong>'+esc(signatureName(b.classId,b.level))+'</strong>'+
    (lanes?'<small>'+esc(pattern)+'</small>':'')+(area?'<small>'+esc(area)+'</small>':'')+'</article>';
}

export function signatureSide(state,side){
  const b=labBuild(state,side),c=classes[b.classId],level=effectiveDisplayLevel(b);
  const tune=choices.filter(lv=>lv<=level).map(lv=>{
    const options=Array.from(lv===16?'ab':'abc',(dir,i)=>{
      if(c.pickNames){
        const {name,description}=choiceInfo(c,lv,dir);
        return [name,description];
      }
      return lv===16?c.a[i]:[lv===20&&c.ult?c.ult[i]:c.u[i][0],c.u[i][AUGMENT_LEVELS.indexOf(lv)+1]];
    });
    const pick=state[side+lv]||'a';
    const stage=['sig_pure_basic','sig_rebound'].includes(c.id)?passiveStage(lv):lv===16?'각성':lv===20?'초월':'증강';
    return select('Lv.'+lv+' '+stage,side+lv,pick,
      options.map(([name,desc],i)=>['abc'[i],'ABC'[i]+' · '+name,desc]));
  }).join('');
  const tag=side==='left'?'내 연습 공':'상대 공';
  return `<div class="lab-side"><h4>${tag}</h4>
    ${select('레벨',side+'Level',level-1,levels)}
    ${c?select('직업',side,b.classId,available(state).map(row=>[row.id,row.n[0]])):''}
    <div class="sig-tuning">${tune}${level===23?select('Lv.23 MAX · 체급',side+23,b.finalBulkPick,
      Object.entries(FINAL_BULK).map(([id,v])=>[id,id.toUpperCase()+' · '+v.name,v.description])):''}</div></div>`;
}

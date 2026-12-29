import {perkLabel} from './special325.js';
import {htmlEsc as esc,portrait} from './ball-ui.js';
import {effectiveDisplayLevel} from './packages/content/economy.js';

const art=p=>portrait({...p,targetDisplayLevel:p.displayLevel},'ball-portrait-hero');
const name=p=>(p.ai?'<small>AI</small> ':'')+esc(p.ai?p.name.replace(/^AI +/,''):p.name);
function entrant(p,room){
  const level=p.displayLevel??effectiveDisplayLevel(p);
  const stage=level>=20?'초월':level>=16?'각성':'기본';
  const focus=/^[abc]$/.test(p.focus)?' · '+p.focus.toUpperCase()+' 특화':'';
  return '<figure>'+art(p)+'<figcaption><strong>'+name(p)+'</strong><b>'+esc(p.ballName)+
    '</b><span>Lv.'+level+' · '+stage+focus+'</span>'+perkLabel(room.lastPickIds?.[p.id]??p.lastPickId)+'</figcaption></figure>';
}

// Seek once to the server clock on entry/reconnect. Routine snapshots must
// not restart the animation. The scene has no timer or authority of its own.
export function showFinal(el,sides,kind,remainingMs,{room,options}){
  if(!sides){
    if(el.firstChild)el.replaceChildren();
    el.hidden=true;delete el.dataset.key;
    return;
  }
  const reduced=!!(options.low||options.reduced);
  const key=[room.runId,kind,...sides.flat().map(p=>p.id),room.paused,reduced].join('/');
  if(el.dataset.key===key)return;
  el.dataset.key=key;el.hidden=false;
  const captain=kind==='captain',paired=sides[0].length===2;
  const labels=captain?['흑팀','백팀']:['A','B'];
  const heading=captain?'대장전':paired?'듀오 결승':'개인 결승';
  const side=(rows,i)=>'<div class="stars-side"><div class="stars-label">'+labels[i]+'</div>'+
    '<div class="stars-cast">'+rows.map(p=>entrant(p,room)).join('')+'</div></div>';
  el.innerHTML='<section class="stars-final" data-kind="'+kind+'" data-paired="'+paired+
    '" data-still="'+reduced+'" data-paused="'+!!room.paused+'" style="--seek:'+Math.min(0,remainingMs-4000)+'ms">'+
    '<header><span>'+(captain?'CAPTAIN MATCH':'GRAND FINAL')+'</span><h2>'+heading+'</h2></header>'+
    '<div class="stars-versus">'+side(sides[0],0)+'<i aria-hidden="true">VS</i>'+side(sides[1],1)+'</div></section>';
}

export function winnerRibbon(division,players){
  if(!players?.length)return '';
  return '<div class="stars-winner"><b>'+esc(division)+'</b><div>'+
    players.map(p=>'<div>'+art(p)+'<strong>'+name(p)+'</strong></div>').join('')+'</div></div>';
}

export function awardFaces(room,winner,kind){
  const cast=room.results?.awardEntrants?.[kind]??winner.seats;
  if(!cast?.length)return '';
  return '<div class="stars-medal">'+cast.map(p=>'<figure>'+art(p)+'<figcaption>'+
    (cast.length>1?name(p)+' · ':'')+esc(p.ballName)+'</figcaption></figure>').join('')+'</div>';
}

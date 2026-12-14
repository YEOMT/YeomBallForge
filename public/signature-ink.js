// Stamps are unfilled, faint heraldry on the floor. Only the server shapes
// below use strong outlines. No paint function creates an object or a hit.
import {drawInfall} from './impact-motifs.js';
const crests={
  sig_vampire:['M0 -26C-8 -12 -22 0 -22 10A22 22 0 0 0 22 10C22 0 8 -12 0 -26Z M0 -4V20 M-12 8H12',
    'M-30 -19Q0 -6 30 -19L19 19 11 -8 M-30 -19L-19 19 -11 -8 M-14 14Q0 26 14 14'],
  sig_golden_spin:['M-32 -20H32V20H-32Z M-32 20A40 40 0 0 1 8 -20A24 24 0 0 1 32 4A16 16 0 0 1 16 20A8 8 0 0 1 8 12',
    'M-25 0A25 25 0 1 1 25 0A25 25 0 1 1 -25 0 M-24 7Q-12 -12 20 -14 M-14 20Q-10 3 25 -1 M1 23Q7 11 22 10'],
  sig_brawler:['M-31 -16L-15 0 -31 16 M-15 -16L1 0 -15 16 M1 -16L17 0 1 16 M17 -16L33 0 17 16',
    'M-20 -8L-15 -19 0 -24 15 -19 20 -8 16 6 8 10 8 23H-8V10L-16 6Z M-9 -21V-9 M0 -22V-9 M9 -21V-9'],
  sig_taichi:['M-28 0A28 28 0 1 1 28 0A28 28 0 1 1 -28 0 M0 -28C-34 -18 34 18 0 28 M-5 -14H0 M0 14H5',
    'M-28 -4Q0 -46 28 -4H8L22 -19 M28 4Q0 46 -28 4H-8L-22 19'],
  sig_rail:['M-32 -20L32 -20 M-32 20L32 20 M-20 -12L-9 0 -20 12 M-2 -12L9 0 -2 12 M16 -12L27 0 16 12',
    'M-25 24V-6Q-25 -25 -6 -25H25 M-15 24V-6Q-15 -15 -6 -15H25 M-3 21L20 -2 M7 -2H20V11'],
  sig_bomb:['M0 -20L6 -9 20 -14 14 0 24 7 8 9 2 22 -3 10 -23 13 -14 0 -23 -11 -7 -8Z M-2 -22L6 -30',
    'M-9 0A14 14 0 1 1 -9 .1 M9 0A14 14 0 1 0 9 .1 M-20 -14L-14 -25 M20 -14L14 -25'],
  sig_one_punch:['M-28 0L-8 0 -17 -25 2 -12 15 -30 10 -4 29 0 10 4 15 28 -8 8 -20 18 -8 1Z',
    'M-24 0A24 24 0 1 1 -24 .1 M-14 0A14 14 0 1 1 -14 .1 M0 -31V31'],
  sig_balloon:['M-25 -4A25 25 0 1 1 -25 -3 M-6 27L0 21 6 27Z M-17 -6Q-16 -20 -5 -19',
    'M-19 -25H19 M-19 25H19 M-14 -23L16 -15 -16 -5 16 5 -16 15 14 23'],
  sig_warlord:['M-26 -5L-21 -24 -8 -29 -8 -11 0 -5 8 -11 8 -29 21 -24 26 -5 18 14 7 9 0 27 -7 9 -18 14Z',
    'M-25 0Q0 -45 25 0L9 -4 M25 0Q0 45 -25 0L-9 4 M0 -12L10 0 0 12 -10 0Z'],
  gomu_pirate:['M-31 18Q0 -42 31 18 M-26 21Q0 -31 26 21 M-14 -21L-6 -13M14 -21L6 -13',
    'M-25 -27L-8 -10M25 -27L8 -10M-25 27L-8 10M25 27L8 10M-12 0L0 -12 12 0 0 12Z'],
  muhahan:['M-26 0C-26 -27 -8 -13 0 0S26 27 26 0 8 -13 0 0 -26 27 -26 0',
    'M-23 -25V25 M23 -25V25 M-13 -20V20 M13 -20V20 M-7 -4L0 -11 7 -4 0 3Z'],
  mace:['M-28 -24V24 M-23 -18V18 M28 -24V24 M23 -18V18 M-16 -10L-5 0 -16 10 M16 -10L5 0 16 10',
    'M-29 0H-12L0 -28 -5 -3 10 -8 1 22 15 0H29 M-17 14L-9 11 -13 26 M20 -23L16 -13 8 -14'],
  seed:['M-27 -23Q-26 28 21 22 M27 -22Q19 31 -26 23 M-8 -5Q-20 -9 -18 -19Q-8 -18 -8 -5 M6 6Q26 3 21 -9Q9 -6 6 6',
    'M0 -4Q-18 -32 0 -29Q18 -32 0 -4 M4 0Q32 -18 29 0Q32 18 4 0 M0 4Q18 32 0 29Q-18 32 0 4 M-4 0Q-32 18 -29 0Q-32 -18 -4 0'],
  cue_master:['M-27 -13V-27H27V-13 M-27 13V27H27V13 M-27 0L0 -23 27 0 0 23Z M-10 2L0 -7 10 2',
    'M-29 -13Q-12 -12 -12 -29 M29 -13Q12 -12 12 -29 M-29 13Q-12 12 -12 29 M29 13Q12 12 12 29 M-10 -10L10 10 M10 -10L-10 10'],
  scrap_mech:['M-24 -24V5A24 24 0 0 0 24 5V-24H10V5A10 10 0 0 1 -10 5V-24Z M-23 -14H-10 M23 -14H10',
    'M-24 -14L0 -28 24 -14V14L0 28 -24 14Z M-24 -14L0 0 24 -14 M0 0V28 M-13 -8L0 -16 13 -8V8L0 16 -13 8Z'],
  crimson:['M-28 21L-11 -7 -3 -1 12 -8 28 21Z M-6 -13L-15 -27 M4 -14L9 -27 M-22 -8L-29 -13',
    'M0 24L-28 -7 -27 -22 -6 -4 0 -12 6 -4 27 -22 28 -7Z M-18 11L0 28 18 11'],
  frost:['M-26 21V-12L-17 -25 -11 -8 -2 -14 5 -7 16 -27 26 -9V21Z M-12 -7V16 M5 -6V16',
    'M0 -29V29 M-25 -14L25 14 M25 -14L-25 14 M-8 -23L0 -16 8 -23 M-8 23L0 16 8 23 M-20 -20V-10L-28 -5 M20 20V10L28 5'],
  bolt:['M-25 -23V23 M25 -23V23 M-24 -4H-10L-3 -14 -1 13 10 0H25',
    'M-10 -27H-27V-10 M10 27H27V10 M3 -26L-14 5H1L-5 26 15 -6H0Z'],
  blade:['M20 -24A29 29 0 1 0 20 24Q-21 0 20 -24Z M14 -12L17 -3 25 0 17 3 14 12',
    'M-27 -15L27 15 M-27 15L27 -15 M-12 -25A28 28 0 0 0 -12 25 M12 25A28 28 0 0 0 12 -25'],
  portal:['M-6 -26H-24V26H-6 M6 26H24V-26H6 M-18 -6H14L7 -13 M18 6H-14L-7 13',
    'M-21 -21Q-4 -36 21 -21T21 21 -21 21 -21 -21 M-16 0H-5L0 -5 5 0H16 M0 -16V16'],
  summoner:['M-5 -26L-15 -15 -27 -21Q-26 18 -6 25Z M5 -26L15 -15 27 -21Q26 18 6 25Z M-20 -5L-12 2 M20 -5L12 2',
    'M-25 19L0 -27 25 19Z M-12 10L0 -11 12 10Z M-24 -17L-13 -11 M24 -17L13 -11 M0 16V28'],
  crystal:['M0 -28L25 -17 20 10 0 28 -20 10 -25 -17Z M0 -28V27 M-20 10L0 -9 20 10',
    'M-14 -24L-5 4 -26 -6Z M14 -24L5 4 26 -6Z M0 7L-11 15 0 28 11 15Z'],
  beam:['M-27 -20H27 M-27 20H27 M-20 -8H20V8H-20Z M-28 0H28',
    'M-28 -20L0 0 28 -20 M-28 20L0 0 28 20 M-28 0H28 M0 -23V23'],
  prism:['M0 -27L28 19H-28Z M-29 3L0 -6 29 -12 M0 -6L29 -3 M0 -6L29 8',
    'M0 -28L5 -7 27 0 5 7 0 28 -5 7 -27 0 -5 -7Z M-15 -15L15 15 M-15 15L15 -15'],
  gravity:['M-24 -15Q0 -36 19 -14T4 22 -19 4 1 -10 M-9 0Q0 17 12 2',
    'M-8 0H-26L-19 -7 M8 0H26L19 7 M0 8V26L7 19 M0 -8V-26L-7 -19'],
  hourglass:['M-17 -24H17Q18 -4 0 0Q-18 4 -17 24H17Q18 4 0 0Q-18 -4 -17 -24 M-12 -16H12 M-12 19H12',
    'M0 -29V-2L13 9 M-21 0H-28 M21 0H28 M0 21V28 M20 -20L15 -15 M-20 20L-15 15 M-20 -20L-15 -15 M20 20L15 15']
};
const stamps=new Map(),turn=Math.PI*2;
const spectrum=['#d84068','#e56809','#b78d07','#179e57','#168fa5','#6253ce','#9d31bd'];
export function drawCrest(c,b,width,height,col,opening=false,adornment=1){
  const fade=opening?1:Math.min(.85,adornment),scale=opening?1:.92;
  if(b.abilityRevision>=5&&['gravity','muhahan'].includes(b.classId)){
    const r=Math.min(width,height)*.39*scale;
    c.save();c.globalAlpha*=opening ? .38:.19*fade;
    c.strokeStyle=col;c.lineWidth=1.25;
    for(const i of [-1,1]){
      c.beginPath();
      if(b.classId==='gravity'){
        c.ellipse(0,0,r,r*.36,i*.55,0,turn);
      }else{
        c.moveTo(i*r*.78,-r);c.lineTo(i*r*.4,-r*.25);
        c.lineTo(i*r*.4,r*.25);c.lineTo(i*r*.78,r);
      }
      c.stroke();
    }
    c.restore();return;
  }
  const path=crests[b.classId]?.[b.signature.awakeningPick==='a'?0:1];
  if(!path||typeof Path2D==='undefined')return;
  if(!stamps.has(path))stamps.set(path,new Path2D(path));
  const k=Math.min(width,height)/104*scale;
  c.save();c.globalAlpha*=fade;c.scale(k,k);c.strokeStyle=col+(opening?'57':'29');c.lineWidth=1.75;
  c.lineJoin='round';c.lineCap='round';c.stroke(stamps.get(path));c.restore();
}

// Keep the server's round caps and disk boundaries visible during both
// windup and contact. The cut and arrowheads entirely fit these footprints.
export function foldBoundary(c,o,warning,t){
  const r=o.r,line=Number.isFinite(o.x2),pull=o.part==='pull',ward=o.part==='barrier';
  const dark='#102d62',ice='#48e7ff',length=line?Math.hypot(o.x2-o.x,o.y2-o.y):0;
  const phase=t?((t-o.readyAt+120)%24)/24:.5;
  if(line)c.rotate(Math.atan2(o.y2-o.y,o.x2-o.x));
  c.beginPath();
  if(line){
    c.arc(0,0,r,Math.PI/2,Math.PI*1.5);
    c.arc(length,0,r,-Math.PI/2,Math.PI/2);c.closePath();
  }else c.arc(0,0,r,0,turn);
  c.fillStyle=ice+(warning?'13':ward?'17':'27');c.fill();
  if(warning)c.setLineDash([4,3]);
  c.lineWidth=.85;c.strokeStyle=dark+(warning?'aa':'cb');c.stroke();
  c.setLineDash([]);
  c.lineCap='round';c.lineJoin='round';
  if(line){
    c.beginPath();c.moveTo(0,0);c.lineTo(length,0);
    c.strokeStyle=dark;c.lineWidth=warning?1.3:3.1;c.stroke();
    c.strokeStyle=warning?ice:'#f0feff';c.lineWidth=warning ? .6:1.7;c.stroke();
  }
  if(ward){
    // A spent ward has already disappeared. A fracture is drawn only
    // from the matching server cue, never on an arbitrary animation tick.
    for(const i of [-1,1]){
      const x=i*r*.72;
      c.beginPath();c.moveTo(x*.7,-r*.7);c.lineTo(x,-r*.49);
      c.lineTo(x,r*.49);c.lineTo(x*.7,r*.7);
      c.strokeStyle=dark;c.lineWidth=2.8;c.stroke();
      c.strokeStyle=ice;c.lineWidth=1.45;c.stroke();
    }
    return;
  }
  const span=line ? .5*length:r*.6;
  const reach=warning?span*.65:span*(.25+.65*(pull?1-phase:phase));
  const size=Math.min(5,r*.45);
  for(const side of [-1,1]){
    const x=length*.5+side*reach;
    c.beginPath();
    if(o.kind==='blue-fold'){
      // The knot draws toward the nearest point of the lane, not its ends.
      const y=side*r*(warning ? .75:.75-.3*phase);
      c.moveTo(length*.5-size,y);c.lineTo(length*.5,y-side*size);c.lineTo(length*.5+size,y);
    }else{
      const tip=x+size*(line&&!pull?1:side*(pull?-1:1));
      c.moveTo(x,-size);c.lineTo(tip,0);c.lineTo(x,size);
    }
    c.strokeStyle=dark;c.lineWidth=2.7;c.stroke();
    c.strokeStyle=ice;c.lineWidth=1.5;c.stroke();
  }
}

export function orbitField(c,o,warning,t){
  const r=o.r;
  if(t&&!warning&&r>18&&['inward','corepull','well','binary','singularity','gravity-well'].includes(o.kind))
    drawInfall(c,r,t,o.expires);
  c.save();c.beginPath();c.arc(0,0,r,0,turn);
  c.fillStyle=warning?'#39204b12':'#39204b25';c.fill();
  if(warning)c.setLineDash([3,2]);
  c.lineWidth=.9;c.strokeStyle='#30204fd1';c.stroke();c.setLineDash([]);
  if(r>=10){
    const phase=t?(t-o.readyAt)*.073:0;
    const a=.74*r,b=.36*r;
    c.rotate(-.46);
    c.beginPath();c.ellipse(0,0,a,b,0,0,turn);
    c.lineWidth=2;c.strokeStyle='#30204f';c.stroke();
    c.lineWidth=1.15;c.strokeStyle='#ffc866';c.stroke();
    c.beginPath();c.arc(0,0,Math.min(8,.2*r),0,turn);
    c.fillStyle='#170e2b';c.fill();
    c.beginPath();c.arc(a*Math.cos(phase),b*Math.sin(phase),Math.min(3,.15*r),0,turn);
    c.fillStyle='#ffdf7d';c.fill();c.strokeStyle='#30204f';c.lineWidth=.7;c.stroke();
  }
  c.restore();
}

// Rays occupy the authoritative capsule, including its circular endpoints.
// All decorations sit inside that shape. Warnings never draw a hit.
export function ray(c,o,style,col,ready,t,cheap){
  const dx=o.x2-o.x,dy=o.y2-o.y,r=o.r,L=Math.hypot(dx,dy);
  c.rotate(Math.atan2(dy,dx));c.lineCap='round';c.lineJoin='round';
  const lane=(a,b,y,ink,w)=>{
    c.beginPath();c.moveTo(a,y);c.lineTo(b,y);c.strokeStyle=ink;c.lineWidth=w;c.stroke();
  };
  const ink=style.job==='prism'?spectrum[(o.wave??style.lane)%7]:col;
  lane(0,L,0,ink+(ready?o.priority===3?'51':'31':'19'),r*2);
  if(!ready){
    c.setLineDash([5,3]);lane(0,L,0,ink,1.1);
    lane(0,L,-r+.52,ink+'aa',.9);lane(0,L,r-.52,ink+'aa',.9);
    return;
  }
  const strong=o.priority===3;
  const cut=Math.min(r*1.3,strong?6:3);
  const phase=t?((t+7*(o.wave??0))%26)/26:.5;
  if(!cheap&&['seed','bolt','mace','crimson','frost'].includes(style.job)&&L>8){
    // Thorns, a narrow electric ribbon or a fault line.
    const n=Math.min(16,Math.max(4,Math.floor(L/19)));
    c.beginPath();c.moveTo(0,0);
    for(let i=1;i<n;i++){
      const x=L*i/n,h=r*(i%2?-.68:.68);
      if(style.job==='seed'){c.lineTo(x,0);c.lineTo(x+2,h);c.lineTo(x+4,0);}
      else if(style.job==='mace'){c.lineTo(x-3,h);c.lineTo(x+2,h*.35);}
      else c.lineTo(x,h*(i%3?.55:1));
    }
    c.lineTo(L,0);c.lineWidth=Math.min(cut,2.3);c.strokeStyle=ink;c.stroke();
    c.lineWidth=.65;c.strokeStyle='#fff9d9';c.stroke();
    return;
  }
  if(style.job==='cue_master'&&!strong)c.setLineDash([3,2]);
  lane(0,L,0,ink,cut);lane(0,L,0,'#fffef2',Math.min(cut*.48,1.8));
  if(cheap)return;
  if(strong||style.job==='beam'||style.job==='crystal'){
    for(const side of [-1,1])lane(0,L,side*r*.68,ink+'c4',.9);
  }
  if(style.job==='hourglass'){
    c.setLineDash([1,6]);lane(0,L,-r*.5,ink,1.9);
  }else if(style.job==='prism'){
    lane(0,L,-r*.41,'#e23b79',1.5);lane(0,L,r*.41,'#22afb4',1.5);
  }else if(style.job==='blade'&&L>20){
    c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(L*.64,-r*1.45,L,0);c.fillStyle=ink+'94';c.fill();
  }
  if(t)lane(L*phase,L*Math.min(1,phase+.09),0,'#fff',Math.min(2.5,r));
}

export function disc(c,o,style,col,ready,t,cheap){
  const r=o.r,job=style.job,angle=o.angle||0;
  const ink=job==='prism'?spectrum[(o.wave??style.lane)%7]:col;
  c.fillStyle=ink+(ready?r>22?'1c':'4a':'12');
  const stroke=Math.min(r*.2,o.priority===3?1.65:1);
  c.beginPath();c.arc(0,0,r-stroke/2,0,turn);
  c.fill();c.strokeStyle=ink;c.lineWidth=stroke;
  if(!ready)c.setLineDash([3,2]);
  c.stroke();c.setLineDash([]);
  if(!ready){
    // Aim chevrons use recorded velocity, not a guessed intercept.
    c.save();
    if(o.vx||o.vy){
      c.rotate(Math.atan2(o.vy,o.vx));c.beginPath();
      c.moveTo(-r*.3,-r*.52);c.lineTo(r*.45,0);c.lineTo(-r*.3,r*.52);
      c.strokeStyle=ink;c.stroke();
    }else{
      const k=t?Math.min(1,Math.max(0,1-(o.readyAt-t)/18)):.62;
      c.beginPath();c.arc(0,0,r*.72,-Math.PI/2,turn*k-Math.PI/2);c.strokeStyle=ink+'af';c.stroke();
    }
    c.restore();return;
  }
  if(cheap||r<9)return;
  c.save();c.rotate(angle+(t?t*.025:0));c.strokeStyle=ink+'ac';c.lineWidth=Math.min(2,r*.08);
  c.beginPath();
  if(job==='seed'&&r>=17){
    for(let i=0;i<6;i++){
      c.moveTo(0,-r*.23);c.quadraticCurveTo(-r*.37,-r,0,-r*.89);
      c.quadraticCurveTo(r*.37,-r,0,-r*.23);c.rotate(turn/6);
    }
    c.fillStyle=style.side==='b'?'#ff638a4c':'#80c95445';c.fill();
  }else if(['gravity','portal','summoner','blade'].includes(job)){
    for(let i=0;i<3;i++){
      const pull=job==='gravity'&&style.side==='b';
      c.moveTo(0,-r*.9);c.quadraticCurveTo(r*(pull?-.7:.7),-r*.7,r*.42,0);c.rotate(turn/3);
    }
  }else if(job==='hourglass'||job==='cue_master'){
    const n=job==='hourglass'?12:4;
    for(let i=0;i<n;i++){c.moveTo(0,-r*.92);c.lineTo(0,-r*(i%3?.78:.57));c.rotate(turn/n);}
  }else if(['frost','crystal','prism','scrap_mech'].includes(job)){
    const n=job==='prism'?3:job==='crystal'?4:6;
    for(let i=0;i<n;i++){c.lineTo(0,-r*.87);c.rotate(turn/n);}
    c.closePath();
  }else if(job==='mace'||job==='bolt'){
    for(let i=0;i<5;i++){
      c.moveTo(0,-r*.25);c.lineTo(r*.15,-r*.63);c.lineTo(0,-r*.56);
      c.lineTo(r*.12,-r*.91);c.rotate(turn/5);
    }
  }else{
    c.arc(0,0,r*.76,0,turn);c.setLineDash([r*.35,3]);
  }
  c.stroke();c.restore();
}

// Compact confirmation marks live at the recorded point only. These have no
// damage numbers or blast footprint, and cannot be confused with hostile AoE.
export function drawLink(c,e,age,options){
  if(age>=285||!e.signal||!Number.isFinite(e.x+e.y))return;
  const ink=e.signal.style.job==='seed'?'#17673c':e.signal.style.job==='scrap_mech'?'#b14413':'#263656';
  const idle=options.low||options.reduced;
  const n=Math.max(1,Math.min(3,e.count||1)),phase=idle?0:age/285;
  c.save();c.translate(e.x,e.y);c.globalAlpha=(idle?.88:1)*(1-Math.min(1,Math.max(0,age-100)/185));
  if(e.kind==='gap-crack'){
    c.rotate(Math.atan2(e.ny??0,e.nx??1));c.lineJoin='round';
    c.beginPath();c.moveTo(2,-13);c.lineTo(-2,-6);c.lineTo(2,-3);
    c.lineTo(-2,1);c.lineTo(1,5);c.lineTo(-3,13);
    c.moveTo(-2,1);c.lineTo(-8,4);c.lineTo(-10,8);
    c.strokeStyle='#102d62';c.lineWidth=2.7;c.stroke();
    c.strokeStyle='#48e7ff';c.lineWidth=1.4;c.stroke();
    if(!idle&&e.objectId!=null&&e.phase==='resolve'){
      c.globalAlpha*=1-phase;
      for(const side of [-1,1]){
        c.beginPath();c.ellipse(side*(2+phase*6),0,1.5+phase,5+phase*12,0,0,turn);
        c.strokeStyle='#b8faff';c.lineWidth=.86;c.stroke();
      }
    }
  }else if(['cushion','rail-charge'].includes(e.kind)){
    c.beginPath();c.arc(0,0,3+n+phase*5,0,turn);c.strokeStyle=ink;c.lineWidth=.8+n*.6;c.stroke();
    c.strokeStyle='#ffd35d';c.lineWidth=.75;c.stroke();
    for(let i=0;i<n;i++){c.fillStyle='#ffe691';c.fillRect(3*i-1.5*n,-2,2,3);}
  }else if(['harvest','reassemble','reassembly'].includes(e.kind)){
    for(let i=0;i<n;i++){
      c.fillStyle=ink;c.fillRect((i-n/2)*5,-7+phase*4,4,4);
      c.fillStyle='#dfffaf';c.fillRect((i-n/2)*5+1,-6+phase*4,2,2);
    }
  }else{
    for(let i=0;i<4;i++){
      c.fillStyle=ink;c.fillRect(-.6,-7+phase*3,1.2,3);c.rotate(turn/4);
    }
  }
  c.restore();
}

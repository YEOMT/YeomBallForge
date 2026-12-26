import {randomStream,shuffled} from './random.js';
import {untouchable} from './signature-grab39.js';
import {mergeArmor} from './unstoppable-v393.js';

const symbols=['cherry','lightning','fire','gem'];
const stopped=[33,54,84];
const counts=()=>({miss:0,double:0,triple:0,jackpot:0});

// Percent points move only from miss. Compare against exact final
// boundaries, avoiding accumulated floating point error in the cutoffs.
export function slotOdds317(p,zone){
  const triple=16+2*(p(3)==='a')+2*(p(6)==='a')+2*(p(12)==='a');
  const jackpot=2+2*(p(9)==='a')+!!(zone&&p(18)==='a');
  return {miss:53-triple-jackpot,double:47,triple,jackpot};
}
export function grade315(r,table){
  const {miss,jackpot}=table?.miss==null?{miss:35,jackpot:2}:table;
  return r<miss/100?'miss':r<(miss+47)/100?'double':r<(100-jackpot)/100?'triple':'jackpot';
}
function roll(rng,table){
  const grade=grade315(rng(),table);
  return {grade,prize:grade==='jackpot'?'star':symbols[Math.floor(rng()*4)]};
}
function reels(rng,grade,prize,superstar,retry){
  if(grade==='jackpot')return ['star','star','star'];
  if(grade==='miss')return shuffled(symbols,rng).slice(0,3);
  const other=shuffled(symbols.filter(s=>s!==prize),rng)[0];
  const strip=[prize,prize,grade==='triple'?prize:other];
  if(retry)return strip;
  if(superstar)return [...shuffled(strip.slice(1),rng),'star'];
  if(rng()<.2)strip[0]='star';
  return shuffled(strip,rng);
}

function start(c,f){
  f.draw=randomStream(c.a.seed+':slot:'+c.b.tie+':'+(++f.spin));
  f.start=c.tick;
  f.base=null;
  f.result=null;
  f.paid=false;
}
function lock(c,f){
  const zone=c.zone(),table=slotOdds317(c.p,zone);
  f.base??=roll(f.draw,table);
  f.baseCounts[f.base.grade]++;
  let {grade,prize}=f.base;
  const reroll=zone==='a'&&grade==='miss';
  if(reroll)({grade,prize}=roll(f.draw,table));
  const retry=c.p(15)==='a'&&grade==='double';
  if(retry&&f.draw()<.25)grade='triple';

  // Only an ordinary outcome can be promoted or make a fresh reservation.
  const insured=grade==='miss'&&!!(f.reserve||(c.p(9)==='c'&&f.previousMiss));
  if(insured){grade='double';prize=f.reserve||prize;}
  f.reserve=null;
  const eligible=!insured&&(grade==='miss'||grade==='double');
  const deferred=c.ult==='a'&&!eligible;
  const ult=f.fever||f.miracle||deferred?undefined:c.use();
  let fallback=false;
  if(ult==='a')grade=grade==='miss'?'double':'triple';
  if(ult==='b')f.fever=2;
  if(ult==='c'){f.miracle=2;f.consoled=false;}
  if(f.miracle){
    if(grade==='double'&&!insured){grade='triple';f.miracle=0;}
    else{
      if(grade==='triple'||grade==='jackpot')f.consoled=true;
      if(!--f.miracle&&!f.consoled)fallback=true;
    }
  }
  if(zone==='b'&&grade==='double'&&!insured)f.reserve=prize;
  f.result={grade,prize:grade==='miss'?'miss':prize,zone,ult,fallback,insured,reroll,retry,
    reels:reels(f.draw,grade,prize,ult==='a',retry)};
  f.draw=null;
}
function shield(c,f,fraction,duration){
  const cap=f.result.zone&&c.p(18)==='c'?.14:.12;
  const amount=Math.min(cap,fraction)*c.b.initialMaxHp;
  if(amount>0){
    f.shield=Math.min(cap*c.b.initialMaxHp,Math.max(f.shield,amount));
    f.shieldUntil=Math.max(f.shieldUntil??0,c.tick+duration);
  }
}
function reward(c,f){
  const {tick,b,p}=c;
  const {grade,prize,zone,ult,fallback}=f.result;
  const triple=grade==='triple',miss=grade==='miss';
  const extra=c.s.focus==='a'&&(triple||grade==='jackpot')?30:0;
  f.paid=true;f.procs++;f.finalCounts[grade]++;
  f.previousMiss=miss;
  f.next=f.start+(f.fever?180:Math.max(210,300-24*(p(6)==='b')-30*(p(15)==='b')
    -12*(miss&&c.s.focus==='b')-18*(miss&&p(9)==='b')-18*!!(zone&&p(18)==='b')));
  if(f.fever)f.fever--;
  const units=(miss?.12:0)+.70*fallback;
  if(units>0&&!untouchable(c.t,tick)){
    const amount=c.skillUnit*units;
    c.hit(c.root(amount),'slot-reward',amount,{abilityId:fallback?c.s.ultimate.id:undefined});
  }
  switch(prize){
    case 'cherry':{
      const permitted=Math.max(0,Math.min(b.initialMaxHp*((triple?.08:.025)+
        .005*(p(3)==='c')),b.initialMaxHp*.18-f.healed));
      const healed=Math.max(0,Math.min(b.maxHp-b.hp,permitted));
      if(healed){
        b.hp+=healed;f.healed+=healed;
        c.m.emit(c.a,'heal','slot-cherry',b,b,b.x,b.y,{amount:healed});
      }
      const overflow=p(12)==='c'?.04:triple?.02:0;
      shield(c,f,Math.min(overflow,(permitted-healed)/b.initialMaxHp),90);
      break;
    }
    case 'lightning':
      f.speed=Math.max(tick<f.lightningUntil?f.speed:0,triple?.40:.15);
      f.lightningUntil=Math.max(f.lightningUntil??0,tick+extra+(triple?180:120)+30*(p(12)==='b'));
      if(triple)f.lightningHit=true;
      break;
    case 'fire':
      f.fire=Math.max(f.fireHits&&tick<f.fireUntil?f.fire:0,triple?.75:.32);
      f.fireHits=Math.max(tick<f.fireUntil?f.fireHits:0,triple?2:1);
      f.fireUntil=tick+360+extra;
      break;
    case 'gem':
      shield(c,f,(triple?.12:.04)+.01*(p(6)==='c')+.01*(c.s.focus==='c'),240+extra+60*(p(15)==='c'));
      if(triple)mergeArmor(c.a,b,'slot-gem',b.id+':gem:'+f.spin,36);
      break;
    case 'star':
      f.jackpotUntil=tick+180+extra;
      b.cl.mass=b.baseCombat.mass*1.25;
      shield(c,f,.12,180);
      mergeArmor(c.a,b,'slot-jackpot',b.id+':star:'+f.spin,48);
      break;
  }
  c.note('slot-paid',{grade,prize,natural:f.base.grade});
}
function flare(c,f,e){
  if(!e.body||!(e.measuredClosing>0)||untouchable(c.t,c.tick))return;
  // Resolve ties by precedence. Non-winning limited effects retain their uses.
  const fire=c.tick<f.fireUntil&&f.fireHits>0?f.fire:0;
  const lightning=c.tick<f.lightningUntil&&f.lightningHit?.35:0;
  const star=c.tick<f.jackpotUntil;
  const power=star?.75:Math.max(fire,lightning);
  if(!power)return;
  if(!star){
    if(power===fire){if(!--f.fireHits)f.fireUntil=0;}
    else f.lightningHit=false;
  }
  const amount=power*c.D,r=c.root(amount,e),direct=amount*r.scale;
  Object.assign(e.body,{kind:'slot-flare',signatureDirect:direct,
    signatureLimit:r.bodyAllocated+direct,power:e.body.power+direct/c.b.atk});
}
export function slot315(c,phase,e){
  const {s,tick,b}=c;
  if(phase==='init'){
    s.state.v315={next:90-24*(c.p(3)==='b'),start:0,spin:0,shield:0,healed:0,procs:0,
      baseCounts:counts(),finalCounts:counts()};
    return;
  }
  const f=s.state.v315;
  if(phase==='contact')flare(c,f,e);
  if(phase==='end'){f.draw=null;return;}
  if(phase!=='before'||!b.alive||b.hp<=0)return;
  if(tick>=f.shieldUntil)f.shield=0;
  if(tick>=f.lightningUntil)f.lightningHit=false;
  if(f.jackpotUntil&&tick>=f.jackpotUntil){
    b.cl.mass=b.baseCombat.mass;
    f.jackpotUntil=0;
  }
  if(tick===f.next&&f.start!==tick){
    if(!c.ult&&!f.fever&&c.disarmed?.())f.next=tick+21;
    else start(c,f);
  }
  if(f.start&&tick===f.start+33&&!f.result)lock(c,f);
  if(f.start&&tick===f.start+84&&!f.paid)reward(c,f);
  s.state.drive=1+Math.max(tick<f.lightningUntil?f.speed:0,tick<f.jackpotUntil?.35:0);
}
export function slotView315(c){
  const f=c.s.state.v315,age=c.tick-f.start;
  return {start:f.start,reels:stopped.map((at,i)=>f.result&&age>=at?f.result.reels[i]:'?'),
    grade:f.paid?f.result.grade:undefined,prize:f.paid?f.result.prize:undefined,
    retry:age>=54&&f.result?.retry||undefined,shield:f.shield,shieldUntil:f.shieldUntil,
    fireUntil:f.fireUntil,fireHits:c.tick<f.fireUntil?f.fireHits:0,
    lightningUntil:f.lightningUntil,lightningHit:f.lightningHit,jackpotUntil:f.jackpotUntil};
}

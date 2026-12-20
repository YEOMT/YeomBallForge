import {randomStream,shuffled} from './random.js';
import {untouchable} from './signature-grab39.js';

const symbols=['cherry','lightning','fire','gem'];
const stopped=[33,54,84];
const counts=()=>({miss:0,double:0,triple:0,jackpot:0});
export function grade315(r){
  return r<.35?'miss':r<.82?'double':r<.98?'triple':'jackpot';
}
function roll(rng){
  const grade=grade315(rng());
  return {grade,prize:grade==='jackpot'?'star':symbols[Math.floor(rng()*4)]};
}
function reels(rng,grade,prize,superstar){
  if(grade==='jackpot')return ['star','star','star'];
  if(grade==='miss')return shuffled(symbols,rng).slice(0,3);
  const other=shuffled(symbols.filter(s=>s!==prize),rng)[0];
  const strip=[prize,prize,grade==='triple'?prize:other];
  if(superstar)return [...shuffled(strip.slice(1),rng),'star'];
  if(rng()<.2)strip[0]='star';
  return shuffled(strip,rng);
}

// One stream per owner and round: conditional rolls in a previous round or
// another player's adapter cannot change a future natural draw.
function start(c,f){
  const draw=randomStream(c.a.seed+':slot:'+c.b.tie+':'+(++f.spin));
  f.start=c.tick;
  f.base=roll(draw);
  f.baseCounts[f.base.grade]++;
  f.draw=draw;
  f.result=null;
  f.paid=false;
}
function lock(c,f){
  const zone=c.zone();
  let {grade,prize}=f.base;
  if(zone==='a'&&grade==='miss')({grade,prize}=roll(f.draw));
  // Reservation lasts one round and cannot renew itself.
  const reserved=grade==='miss'&&f.reserve;
  if(reserved){grade='double';prize=f.reserve;}
  f.reserve=null;
  // A natural jackpot is not an ordinary combination. Preserve the
  // Superstar charge for a result it is actually allowed to promote.
  const deferred=grade==='jackpot'&&c.ult==='a';
  const ult=f.fever||f.miracle||deferred?undefined:c.use();
  let fallback=false;
  if(ult==='a'){
    if(grade==='miss')grade='double';
    else if(grade==='double')grade='triple';
  }
  if(ult==='b')f.fever=2;
  if(ult==='c')f.miracle=2;
  if(f.miracle){
    if(grade==='double'){grade='triple';f.miracle=0;}
    else if(!--f.miracle)fallback=true;
  }
  if(zone==='b'&&grade==='double'&&!reserved)f.reserve=prize;
  f.result={grade,prize:grade==='miss'?'miss':prize,zone,ult,fallback,
    reels:reels(f.draw,grade,prize,ult==='a')};
  f.draw=null;
}
function shield(c,f,fraction,duration){
  const cap=f.result.zone&&c.p(18)==='c'?.14:.12;
  const amount=Math.min(cap,fraction)*c.b.initialMaxHp;
  if(amount>0&&amount>=f.shield){
    f.shield=amount;f.shieldUntil=c.tick+duration;
  }
}
function reward(c,f){
  const {tick,b,p}=c;
  const {grade,prize,zone,ult,fallback}=f.result;
  const triple=grade==='triple',miss=grade==='miss';
  f.paid=true;f.procs++;f.finalCounts[grade]++;
  f.next=f.start+(f.fever?180:Math.max(210,300-10*(p(6)==='b')-14*(p(15)==='b')
    -18*(miss&&p(9)==='b')-20*!!(zone&&p(18)==='b')));
  if(f.fever)f.fever--;
  const units=(miss?.22+.08*(p(3)==='a'):0)+.14*(triple&&p(12)==='a')+
    .12*!!(zone&&p(18)==='a')+.70*fallback;
  if(units>0&&!untouchable(c.t,tick)){
    const amount=c.skillUnit*units;
    c.hit(c.root(amount),'slot-reward',amount,{abilityId:ult||fallback?c.s.ultimate.id:undefined});
  }
  switch(prize){
    case 'miss':if(p(9)==='c')shield(c,f,.015,90);break;
    case 'cherry':{
      const permitted=Math.max(0,Math.min(b.initialMaxHp*(triple?.07:.03)+
        b.initialMaxHp*.005*(p(3)==='c'),b.initialMaxHp*.18-f.healed));
      const healed=Math.max(0,Math.min(b.maxHp-b.hp,permitted));
      if(healed){
        b.hp+=healed;f.healed+=healed;
        c.m.emit(c.a,'heal','slot-cherry',b,b,b.x,b.y,{amount:healed});
      }
      if(p(12)==='c')shield(c,f,Math.min(.02,(permitted-healed)/b.initialMaxHp),90);
      break;
    }
    case 'lightning':
      f.speed=(triple?.40:.20)+.05*(p(9)==='a');
      f.lightningUntil=tick+(triple?180:120)+30*(p(12)==='b');
      break;
    case 'fire':
      f.fire=(triple?.65:.40)+.06*(p(6)==='a');
      f.fireHits=triple?2:1;
      f.firePush=p(15)==='a'?.18:0;
      f.fireUntil=tick+360;
      break;
    case 'gem':shield(c,f,(triple?.12:.05)+.01*(p(6)==='c'),240+60*(p(15)==='c'));break;
    case 'star':
      f.jackpotUntil=tick+180;
      shield(c,f,.1,180);
      break;
  }
  c.note('slot-paid',{grade,prize});
}
function flare(c,f,e){
  if(!e.body||!(e.measuredClosing>0)||untouchable(c.t,c.tick))return;
  const fire=c.tick<f.fireUntil&&f.fireHits>0,star=c.tick<f.jackpotUntil;
  if(!fire&&!star)return;
  const power=Math.max(fire?f.fire:0,star?.60:0);
  const push=c.J*Math.max(fire?f.firePush:0,star?.25:0);
  if(fire){
    if(!--f.fireHits)f.fireUntil=0;
    f.firePush=0;
  }
  const amount=power*c.D,r=c.root(amount,e),direct=amount*r.scale;
  Object.assign(e.body,{kind:'slot-flare',push,signatureDirect:direct,
    signatureLimit:r.bodyAllocated+direct,power:e.body.power+direct/c.b.atk});
}
export function slot315(c,phase,e){
  const {s,tick,b}=c;
  if(phase==='init'){
    s.state.v315={next:90-12*(c.p(3)==='b'),start:0,spin:0,shield:0,healed:0,procs:0,
      baseCounts:counts(),finalCounts:counts()};
    return;
  }
  const f=s.state.v315;
  if(phase==='contact')flare(c,f,e);
  if(phase!=='before'||!b.alive||b.hp<=0)return;
  if(tick>=f.shieldUntil)f.shield=0;
  if(tick===f.next&&f.start!==tick)start(c,f);
  if(f.start&&tick===f.start+33&&!f.result)lock(c,f);
  if(f.start&&tick===f.start+84&&!f.paid)reward(c,f);
  s.state.drive=1+Math.max(tick<f.lightningUntil?f.speed:0,tick<f.jackpotUntil?.35:0);
}
export function slotView315(c){
  const f=c.s.state.v315,age=c.tick-f.start;
  // Store deadlines, never publish the future reel contents.
  return {start:f.start,reels:stopped.map((at,i)=>f.result&&age>=at?f.result.reels[i]:'?'),
    grade:f.paid?f.result.grade:undefined,prize:f.paid?f.result.prize:undefined,
    shield:f.shield,fireUntil:f.fireUntil,lightningUntil:f.lightningUntil,jackpotUntil:f.jackpotUntil};
}

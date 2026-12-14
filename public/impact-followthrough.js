// Display envelopes only. They never schedule damage, move a collider or
// change an archived combat outcome. Reduced motion retains opacity fades.
const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=n=>{const t=clamp(n);return t*t*(3-2*t);};

export const FOLLOWTHROUGH=Object.freeze({flightMs:780,largeFlightMs:980,retireMs:180});
export function flightDuration(large,revision){
  return revision>=8?(large?FOLLOWTHROUGH.largeFlightMs:FOLLOWTHROUGH.flightMs):(large?740:560);
}
export function readableOpacity(age,duration){
  if(!Number.isFinite(age)||!Number.isFinite(duration)||age<0||duration<=0)return 0;
  // A readable opening followed by a long, smooth tail, including low-FX.
  return 1-smooth((age/duration-.42)/.58);
}
export function releasePose(hit,now,reduced=false){
  const age=Math.max(0,now-hit.at),duration=hit.duration||180;
  const progress=clamp(age/duration),power=1-progress;
  const light=hit.light,peak=hit.dry?.14:light?.27:hit.heavy?.66:.45;
  const flash=peak*(1-smooth((age-18)/(hit.heavy?104:82)));
  if(reduced)return {power,angle:0,rotation:0,x:0,y:0,sx:1,sy:1,flash:flash*.52};
  // Compression is followed by one small release along the impact normal.
  // The sprite/parts share this transform; world coordinates stay untouched.
  const compress=1-smooth((age-16)/(duration*.47));
  const release=progress>.36?Math.sin(Math.PI*clamp((progress-.36)/.64))*.22:0;
  const spring=compress-release;
  return {power,angle:hit.direction??0,rotation:(hit.turn??0)*Math.sin(progress*Math.PI)*power*.24,
    x:0,y:0,sx:1-spring*hit.squash,sy:1+spring*hit.stretch,flash};
}

const fadingParts=new Set(['head','ember','spark','pollen','seed','crescent','shard','satellite','gear','fist','burst']);
const fadingShots=new Set(['crescent','shard','prism','starcounter','triad-crescent','snipe','thermal']);
// Preserve only the last recorded small projectile image. Fields, danger
// boundaries and warnings disappear at their authoritative end, without a
// lingering attack silhouette. This queue is never sent back to the server.
export class EffectAfterglow{
  constructor(){this.tails=[];}
  reset(){this.tails.length=0;}
  capture(previous,next,now,{low=false}={}){
    if(!previous||!(next.abilityRevision>=8)||previous.id!==next.id||next.done||next.skipEndAnimation||
      next.tick<=previous.tick||next.tick-previous.tick>12){this.reset();return;}
    const active=new Set(next.objects.map(o=>o.id));
    for(const object of previous.objects){
      if(active.has(object.id)||object.domainId||object.warning||object.r>22||
        !Number.isFinite(object.expires)||object.readyAt>previous.tick||
        Number.isFinite(object.x2)||!Number.isFinite(object.x+object.y)||
        !(object.signature?fadingParts.has(object.part):fadingShots.has(object.kind)))continue;
      const owner=next.balls.find(b=>b.id===object.ownerId);
      if(!owner?.alive)continue;
      this.tails.push({object:{...object,expires:Infinity},owner,at:now});
    }
    this.tails=this.tails.filter(e=>now-e.at<160).slice(-(low?4:10));
  }
  view(now){
    this.tails=this.tails.filter(e=>now-e.at<160&&now>=e.at);
    return this.tails.map(e=>({...e,opacity:.38*(1-smooth((now-e.at)/160))}));
  }
}

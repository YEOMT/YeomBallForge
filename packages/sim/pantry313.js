import {mergeArmor} from './unstoppable-v393.js';
import {clamp,crossing,round,bodyBudget} from './geometry313.js';

export const ingredients='garlic scallion onion pear apple ginger soy_sauce sugar salt pepper sesame_oil sesame honey chili_powder'.split(' ');
function lay(c){
  const {a,b}=c,items=[];
  // Stratified jitter keeps the 14 small pickups apart. Mirrored owners have
  // separate masks and use opposite halves of each cell.
  const cells=Array.from({length:16},(_,i)=>i);
  const mirror=c.t.classId===b.classId;
  for(let id=0;id<14;id++){
    const cell=cells.splice(Math.floor(a.random()*cells.length),1)[0];
    const fx=a.duo?.12+.21*b.tie+a.random()*.13:mirror?.23+b.tie*.36+a.random()*.17:.21+a.random()*.58;
    items.push({id,x:a.width*(cell%4+fx)/4,y:a.height*(Math.floor(cell/4)+.23+a.random()*.54)/4});
  }
  return {items,count:0,mask:0,last:0,helpAt:0,season:false};
}
function gather(c,d){
  const {a,b,t,p,tick,zone}=c;
  if(b.hp<=0||!b.alive||!d.items.length||t.hp<=0&&(!a.duo||!b.foes.some(o=>o.alive&&o.hp>0)))return;
  const inside=zone(),dist=i=>Math.hypot(i.x-b.x,i.y-b.y);
  const nearest=list=>list.slice().sort((x,y)=>dist(x)-dist(y)||x.id-y.id)[0];
  if(d.help&&tick>=d.help.until){d.help=null;d.helpAt=tick+60;}
  const delay=(p(12)==='b'?180:240)-(b.level>=15?48:0);
  if(!d.help&&d.count>=10&&tick-d.last>=delay&&tick>=d.helpAt){
    d.help={id:nearest(d.items).id,from:tick+18,until:tick+138};
  }
  const guide=inside==='b'&&nearest(d.items.filter(i=>zone(i)&&dist(i)<=b.r*2.5));
  const picked=[];
  for(const item of d.items){
    const boosted=inside&&zone(item);
    const radius=Math.min(16,7+(c.s.focus==='b'?2:0)+(p(3)==='b'?2:0)+(d.count>=10&&p(9)==='b'?3:0)+(boosted&&p(18)==='b'?2:0));
    const assist=d.help?.id===item.id&&tick>=d.help.from;
    const v=assist?(p(15)==='b'?45:30):guide===item?25:0;
    item.px=item.x;item.py=item.y;
    if(v){
      const k=Math.min(1,v/60/Math.max(.001,dist(item)));
      item.x+=(b.x-item.x)*k;item.y+=(b.y-item.y)*k;
    }
    const at=crossing(a,b,item,b.r+radius);
    if(at<=1)picked.push({id:item.id,at});
  }
  if(!picked.length)return;
  const before=d.count;
  let fresh=0;
  for(const {id} of picked.sort((a,b)=>a.at-b.at||a.id-b.id)){
    if(d.mask&(1<<id))continue;
    fresh|=1<<id;d.mask|=1<<id;d.count++;
    if(p(6)==='a'&&d.count%3===0)d.season=true;
  }
  d.items=d.items.filter(i=>!(d.mask&(1<<i.id)));
  d.help=null;d.last=tick;d.fresh=fresh;
  if(p(6)==='b')d.sprint=tick+90;
  if(p(9)==='c'){d.shield=b.initialMaxHp*.025;d.expires=tick+72;}
  c.note('pantry-pick',{count:d.count,mask:fresh});
  if(before<12&&d.count>=12&&b.level>=15)mergeArmor(a,b,'pantry-twelve',b.id+':twelve',24);
  if(before<14&&d.count===14){
    d.completed=tick;d.markId=t.id;
    mergeArmor(a,b,'pantry-complete',b.id+':fourteen',60);
    c.note('pantry-complete',{count:14,mark:15});
  }
}
export function pantry(c,phase,e){
  const {s,b,t,p,tick,zone}=c;
  if(phase==='init'){s.state.pantry=lay(c);return;}
  const d=s.state.pantry,done=d.count===14;
  if(phase==='before'){
    if(done&&!c.a.index.get(d.markId)?.alive)d.markId=t.id;
    if(tick>=d.expires)d.shield=0;
    if(tick>=d.trio?.until)d.trio=null;
    b.cl.mass=b.baseCombat.mass*(done?1.30:1);
    s.state.drive=1+(tick<=d.sprint?.05:0)+(done?.30+(zone()==='b'?.05:0):0);
  }
  if(phase==='post')gather(c,d);
  if(phase==='hit'&&e.h.reward317==='pantry'&&!d.firstSmash){
    d.firstSmash=tick;
    c.note('pantry-smash',{x:e.h.x,y:e.h.y,rootAttackId:e.h.attackId});
  }
  if(phase!=='contact'||!e.body)return;
  const z=zone();
  const growth=clamp(d.count*(.02+(p(3)==='a'?.0015:0)+(p(12)==='a'?.002:0)+(z==='a'?.006:0))+
    (p(9)==='a'&&d.count>=7?.04:0)+(done?(p(15)==='a'?.68:.62):0),0,1.20);
  const unit=c.D*(1+growth)*(done?(b.level>=15?1.34:1.16):.91*.97);
  if(done)e.body.reward317='pantry';
  let bonus=(done&&!d.firstSmash&&s.focus==='a'?.12*unit:0)+unit*((d.season?.05:0)+(z&&p(18)==='a'?.05:0));
  d.season=false;
  const lane=d.trio?'b':c.use();
  if(lane==='a')bonus+=.35*unit;
  if(lane==='b'){
    d.trio??={portion:.20*unit,until:tick+180,left:3};
    bonus+=d.trio.portion;
    if(!--d.trio.left)d.trio=null;
  }
  if(lane==='c'){bonus+=.20*unit;c.kick(b,-e.nx,-e.ny,.10*e.J_actual);}
  const push=(done&&s.focus==='c'?.10:0)+(p(6)==='c'?.05:0)+(done?(p(15)==='c'?.68:.60):0)+(lane==='c'?.25:0);
  if(push)c.kick(t,e.nx,e.ny,push*e.J_actual);
  if(lane)c.note('pantry-'+lane,{rootAttackId:e.rootAttackId,count:d.trio?.left??0,abilityId:s.ultimate.id});
  bodyBudget(c,e,unit*(b.contactScale??1)+bonus);
}
export function pantryView(d){
  return {count:d.count,mask:d.mask,last:d.last,fresh:d.fresh,completed:d.completed,guide:d.help?.id,
    guideFrom:d.help?.from,markId:d.markId,firstSmash:d.firstSmash,
    shield:round(d.shield||0),items:d.items.map(i=>[i.id,round(i.x),round(i.y)])};
}

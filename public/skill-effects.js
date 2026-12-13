// Additional ink for existing collisions and server-declared attack shapes.
// Coordinates are in arena space. These painters own no timers, state or RNG.
const TAU = Math.PI * 2;
const validPoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const tierOf = v => Math.max(0, Math.min(4, Math.floor(v) || 0));
const gold = '#ffd879', light = '#fff9df', ink = '#233445';

const flights = new Map(Object.entries({
  crescent:'edge', 'copy-crescent':'edge', 'triad-crescent':'edge', 'mythic-triad':'edge',
  'hero-reaper-tip':'edge','hero-scrap-blade':'edge', shard:'facet', prism:'facet',
  'hero-ice':'facet', 'hero-metal':'facet', snipe:'dart', 'hero-needle':'dart',
  'hero-turret-shot':'dart', missile:'rocket', 'hero-spit':'rocket', starcounter:'star','hero-spark':'star',
  shadow:'shade', 'memory-bolt':'shade', 'mirror-return':'shade', copybolt:'shade', morphshot:'shade',
  wave:'wave', 'hero-bubble':'wave', returnshield:'disc', 'hero-disc':'disc', 'hero-yoyo-head':'disc', cardshot:'card',
}));
const fields = new Map(Object.entries({
  seed:'sprout',gravity:'well',watercurrent:'current',cloudmark:'cloud',phoenixfire:'flame',
  'hero-time-field':'clock','hero-magnetic-field':'well','hero-room-zone':'gate','hero-space-barrier':'gate',
}));
const directionalKinds = new Set(['blade-warning','hero-path','hero-wall-path','hero-draw-path','hero-burrow-path']);
const finishers = new Set(['greatslash','combo-finish','hero-fist','hero-anvil','swingdash','wallslam']);

function stroke(c, points, color, width, closed = false) {
  c.beginPath();c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  if(closed)c.closePath();
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function ring(c,x,y,r,a,b,color,width){
  c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
function filled(c,points,fill,border){
  c.beginPath();c.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
  c.closePath();c.fillStyle=fill;c.fill();
  if(border){c.strokeStyle=border;c.lineWidth=.75;c.stroke();}
}

function flight(c,o,family,color,{tier,low,reduced,from,painted,trail=1}) {
  const r=o.r, maxTail=r*(1+tier*.55);
  // Interpolate only between two supplied samples of this projectile. Heading
  // sets its nose, but never supplies missing trajectory or attack distance.
  if(!reduced && validPoint(from) && (!from.id||from.id===o.id) && from.teleportedAt===o.teleportedAt){
    const dx=o.x-from.x,dy=o.y-from.y,len=Math.hypot(dx,dy);
    if(len>.6 && len<60){
      const extent=Math.min(maxTail,len)*trail,nx=dx/len,ny=dy/len;
      c.save();c.globalAlpha*=.38;
      filled(c,[o.x-ny*r*.46,o.y+nx*r*.46,o.x-nx*extent,o.y-ny*extent,o.x+ny*r*.46,o.y-nx*r*.46],color);
      if(tier>=2&&!low)stroke(c,[o.x-nx*extent*.84,o.y-ny*extent*.84,o.x,o.y],tier===4?gold:light,1.1);
      c.restore();
    }
  }
  if(painted)return; // Keep the measured taper, leave the part artwork unobscured.
  c.translate(o.x,o.y);c.rotate(o.angle||0);
  // The base renderer keeps the collision boundary and its icon. Interior
  // marks encode projectile shape, including in reduced-motion mode.
  const accent=tier===4?gold:light;
  const n=low?1:1+Math.floor(tier/2);
  switch(family){
    case 'facet':
      filled(c,[r*.88,0,0,-r*.66,-r*.67,0,0,r*.66],color,ink);
      stroke(c,[-r*.57,0,0,-r*.21,r*.76,0],accent,.8+tier*.12);
      if(tier>1)stroke(c,[0,-r*.58,0,r*.59],accent,.7);
      break;
    case 'edge':
      ring(c,-r*.23,0,r*.76,-1.15,1.15,ink,2);
      ring(c,-r*.23,0,r*.73,-1.08,1.08,accent,1);
      for(let i=1;i<=n;i++)ring(c,-r*.23-i*.8,0,r*.53,-.9,.8,color,.75);
      break;
    case 'dart': case 'rocket':
      filled(c,[r*.94,0,-r*.57,-r*.53,-r*.28,0,-r*.57,r*.53],color,ink);
      stroke(c,[-r*.24,0,r*.72,0],accent,1);
      if(family==='rocket'||tier>1)stroke(c,[-r*.73,-r*.34,-r*.51,0,-r*.73,r*.34],gold,.9);
      break;
    case 'disc': case 'wave':
      for(let i=0;i<n;i++)ring(c,-r*.12,0,r*(.72-i*.19),family==='disc'?-2.8:-1.25,1.25,i?accent:ink,i?.85:1.3);
      if(tier>=1)stroke(c,[-r*.35,0,r*.35,0],accent,1);
      break;
    case 'card':
      filled(c,[-r*.55,-r*.65,r*.55,-r*.65,r*.55,r*.65,-r*.55,r*.65],light,ink);
      filled(c,[0,-r*.39,r*.3,0,0,r*.39,-r*.3,0],color);
      break;
    case 'star':
      for(let i=0;i<4;i++){c.rotate(Math.PI/2);filled(c,[0,-r*.22,r*.78,0,0,r*.22],i%2?color:accent);}
      break;
    case 'shade':
      ring(c,-r*.08,0,r*.56,-1.72,1.72,accent,1.2);
      stroke(c,[-r*.61,-r*.37,-r*.18,0,-r*.61,r*.37],color,1);
      break;
  }
  if(tier>=3&&!low){ring(c,0,0,r*.78,2.15,2.85,accent,1);ring(c,0,0,r*.78,-2.85,-2.15,accent,1);}
}

// Chevron points are strictly between the recorded endpoints and within the
// real capsule half-width. The outer warning remains the original renderer’s.
function markLane(c,x,y,x2,y2,r,tier,color,low,phase) {
  const dx=x2-x,dy=y2-y,length=Math.hypot(dx,dy);
  if(!Number.isFinite(length)||length<3||!(r>0))return false;
  c.save();c.translate(x,y);c.rotate(Math.atan2(dy,dx));
  const count=low?1:Math.min(1+tier,Math.max(1,Math.floor(length/22)));
  const side=Math.min(r*.62,4),half=Math.min(length/(count*8),side*1.45);
  for(let i=0;i<count;i++){
    const at=length*((i+.43+.14*phase)/count);
    stroke(c,[at-half,-side,at+half,0,at-half,side],tier===4&&i===count-1?gold:color,.85+tier*.12);
  }
  c.restore();return true;
}
function inscribeField(c,o,family,color,tier,low,phase){
  c.translate(o.x,o.y);
  const r=o.r,accent=tier===4?gold:color;
  const n=low?2:2+tier;
  c.globalAlpha*=.8;
  if(family==='sprout'||family==='flame'||family==='cloud'){
    for(let i=0;i<n;i++){
      c.save();c.rotate(i*TAU/n);
      if(family==='sprout'){
        filled(c,[0,-r*.11,-r*.10,-r*.26,-r*.23,-r*.31,-r*.19,-r*.19],accent);
      }else if(family==='flame'){
        filled(c,[-r*.06,-r*.49,0,-r*.72,r*.09,-r*.55,r*.025,-r*.58],accent);
      }else ring(c,0,-r*.45,r*.09,0,Math.PI*1.63,accent,1);
      c.restore();
    }
  }else if(family==='current'){
    c.rotate(o.angle||0);
    for(let i=0;i<n;i++){const x=r*(-.55+(i+.5)/n);stroke(c,[x-r*.08,-r*.18,x+r*.07,0,x-r*.08,r*.18],accent,.95);}
  }else{
    c.rotate(phase*.20);
    for(let i=0;i<n;i++){
      c.save();c.rotate(i*TAU/n);
      if(family==='well')ring(c,0,-r*.08,r*.68,-1.3,-.86,accent,1.4);
      else if(family==='clock')stroke(c,[0,-r*.65,0,-r*.83],accent,1.2);
      else stroke(c,[-r*.09,-r*.65,0,-r*.76,r*.09,-r*.65],accent,1.2);
      c.restore();
    }
  }
}

export function drawSkillTelegraph(c,o,owner,options={}) {
  if(!o||!validPoint(o)||!Number.isFinite(o.r)||o.r<=0||o.domainId||o.kind?.startsWith('domain-'))return false;
  const tier=tierOf(options.tier), low=!!options.low, reduced=!!options.reduced;
  const phase=reduced?0:Math.sin((options.tick||0)*.10);
  const color=owner?.color||'#4488a0';
  const family=flights.get(o.kind), field=fields.get(o.kind);
  if(directionalKinds.has(o.kind)){
    if(Number.isFinite(o.x2)&&Number.isFinite(o.y2))return markLane(c,o.x,o.y,o.x2,o.y2,o.lineR??o.r,tier,color,low,phase);
    if(!Array.isArray(o.waypoints)||o.returning)return false;
    let previous=o,marked=false;
    for(const point of o.waypoints.slice(Math.max(0,o.waypoint||0),3)){
      if(!validPoint(point))break;
      // Waypoints describe travel only. Keep them a narrow centreline; the
      // independently supplied attack capsule still owns the blade's reach.
      marked=markLane(c,previous.x,previous.y,point.x,point.y,Math.min(2,o.r),tier,color,low,phase)||marked; previous=point;
    }
    return marked;
  }
  if(o.kind==='shield'||o.kind==='crystal'){
    if(o.ready===false||!Number.isFinite(o.angle))return false;
    c.save();c.translate(o.x,o.y);c.rotate(o.angle);const n=low?2:2+tier;
    for(let i=0;i<n;i++){const a=-.83+i*1.66/(n-1);ring(c,0,0,o.r*.91,a-.06,a+.06,tier===4?gold:light,1.4);}
    c.restore();return true;
  }
  if(family&&!o.warning&&!Number.isFinite(o.x2)&&!Number.isFinite(o.halfAngle)){
    c.save();flight(c,o,family,color,{tier,low,reduced,from:options.from,painted:options.painted,trail:options.trail});c.restore();return true;
  }
  if(field&&!Number.isFinite(o.halfAngle)&&!Number.isFinite(o.innerR)&&!Number.isFinite(o.x2)){
    if(field==='sprout'&&options.painted)return false;
    c.save();inscribeField(c,o,field,color,tier,low,phase);c.restore();return true;
  }
  return false;
}

const beamKinds=new Set(['beam','thermal','snipe']);
const windups=new Set(['charge','beamcharge','punchcharge','snipercharge']);
export function drawSkillSignature(c,e,age,{color='#426c84',low=false,reduced=false,painted:hasPart=false}={}) {
  if(!e||!validPoint(e)||!Number.isFinite(age)||age<0||age>=260||e.domainId||e.type?.startsWith('domain-'))return false;
  const beam=e.type==='skill'&&beamKinds.has(e.kind)&&Number.isFinite(e.endX)&&Number.isFinite(e.endY)&&e.r>0&&age<120;
  const arc=e.type==='hit'&&e.damage>0&&e.kind==='arc'&&Number.isFinite(e.fromX)&&Number.isFinite(e.fromY)&&age<150;
  const block=e.type==='block'&&e.blocked>0;
  const reflect=e.type==='hit'&&e.damage>0&&e.reflected===true&&age<145&&
    Number.isFinite(e.nx)&&Number.isFinite(e.ny)&&Math.hypot(e.nx,e.ny)>.01;
  const finisher=e.type==='hit'&&e.damage>0&&(finishers.has(e.kind)||e.wallFullyCharged);
  const windup=e.type==='skill'&&windups.has(e.kind)&&Number.isFinite(e.angle)&&age<135;
  if(!beam&&!arc&&!block&&!finisher&&!windup&&!reflect)return false;
  const tier=tierOf(e.presentationTier), fade=1-age/(windup?135:beam?120:arc?150:reflect?145:260);
  const accent=tier===4?gold:light;
  let painted=false;
  c.save();c.globalAlpha*=fade;
  if(windup){
    // A short ignition mark at the recorded charge origin. A moving shooter's
    // live path owns the aim preview, so this mark never projects a hit range.
    c.translate(e.x,e.y);c.rotate(e.angle);
    const size=3.6+tier*.6,offset=reduced?1:2.8*(1-age/135);
    for(const side of [-1,1])stroke(c,[-size*1.4,side*(size+offset),-size*.55,side*(size*.38+offset),0,side*(size*.38+offset)],color,1.25+tier*.1);
    if(!hasPart&&tier>=1)filled(c,[-size*.65,0,-size*.25,-size*.25,size*.32,0,-size*.25,size*.25],accent);
    if(tier>=3&&!low)stroke(c,[-size*1.85,-size*.45,-size*1.2,0,-size*1.85,size*.45],color,.8);
    painted=true;
  }else if(beam){
    painted=markLane(c,e.x,e.y,e.endX,e.endY,e.r,tier,accent,low,reduced?0:1-fade);
    if(painted&&!reduced&&!low){
      // A narrow core with butt caps. No rays beyond the recorded segment.
      c.lineCap='butt';
      stroke(c,[e.x,e.y,e.endX,e.endY],light,Math.min(e.r*.62,1.2+tier*.2)*fade);
    }
  }else if(arc){
    // Draw the discharge only between these two recorded contact points.
    const dx=e.x-e.fromX,dy=e.y-e.fromY,l=Math.hypot(dx,dy);
    if(l>1){
      c.translate(e.fromX,e.fromY);c.rotate(Math.atan2(dy,dx));
      const n=low?2:2+tier,amplitude=Math.min(2.3,l*.035);
      const points=[0,0];for(let i=1;i<=n;i++)points.push(l*i/(n+1),(i%2?1:-1)*amplitude);points.push(l,0);
      stroke(c,points,color,1.7);stroke(c,points,accent,.7);painted=true;
      if(!low&&!reduced&&l>=16){
        const x=points[2],y=points[3],d=Math.min(l*.12,6);
        stroke(c,[x,y,x+d*.48,y+amplitude,x+d,y+amplitude*.68,x+d*1.4,y+amplitude*1.7],color,.85);
      }
    }
  }else if(block){
    c.translate(e.x,e.y);
    const s=2.4+tier*.5;
    filled(c,[-s,-s*.7,0,-s,s,-s*.7,s*.8,s*.2,0,s,-s*.8,s*.2],color,light);
    if(tier>=2)stroke(c,[-s*.5,-s*.1,-s*.1,s*.25,s*.5,-s*.4],accent,1);
    if(!low&&!reduced)ring(c,0,0,s*(1.3+.48*(1-fade)),-2.38,-.76,'#56e5dc',1.3*fade);
    painted=true;
  }else if(reflect){
    c.translate(e.x,e.y);c.rotate(Math.atan2(e.ny,e.nx));
    const s=3+tier*.35,dx=reduced?0:(1-fade)*5;
    stroke(c,[dx-s,-s,dx,0,dx-s,s],'#0a6d82',2);
    if(!low)stroke(c,[dx,-s,dx+s,0,dx,s],'#62edd8',1.4);
    painted=true;
  }else if(finisher){
    c.translate(e.x,e.y);c.rotate(Math.atan2(e.ny||0,e.nx??1));
    const reach=4+tier*.7+(reduced?0:(1-fade)*7),width=1+tier*.24;
    for(const sign of [-1,1])stroke(c,[-reach*.62,sign*width,-reach,sign*reach*.57,-reach*.63,sign*reach*.48,-reach*.47,sign*reach*.77],color,1.3);
    if(tier>=2&&!low)stroke(c,[-reach*.55,0,-reach*.23,-width,0,0],accent,1.1);
    painted=true;
  }
  c.restore();return painted;
}

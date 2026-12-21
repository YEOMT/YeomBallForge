// Interpolation helpers for revision 24. Only committed actions can start
// a kick or a flash, even when an 8-tick windup fits between two packets.
const tau=2*Math.PI;
export function fields317(b,after,from,tick,events){
  if(!(b.abilityRevision>=24&&tick>from&&after))return b;
  const current=b.four,d=after.four;
  if(current&&b.classId==='sig_golden'){
    let out=current;
    for(const e of events||[]){
      if(e.type!=='skill'||e.sourceId!==b.id||e.tick<=from||e.tick>tick)continue;
      if(e.kind==='golden-windup'){
        out={...out,windup:{at:e.tick,until:e.until,targetId:e.targetId,x:e.x,y:e.y}};
      }else if(e.kind==='golden-shot'||e.kind==='golden-touch'){
        const shot=d?.shot?.at===e.tick?d.shot:
          {at:e.tick,until:e.until,targetId:e.targetId,oneTouch:e.kind==='golden-touch',startX:e.x,startY:e.y};
        out={...out,windup:null,shot};
      }else if(e.kind==='golden-cancel'||e.kind==='golden-miss'||e.kind==='golden-goal'){
        out={...out,windup:null,shot:null};
        if(e.kind==='golden-goal'&&d?.lastGoal?.at===e.tick)out.lastGoal=d.lastGoal;
      }
    }
    if(out!==current)return {...b,four:out};
  }
  if(d?.scope?.trace?.tick>from&&d.scope.trace.tick<=tick)
    return {...b,four:{...current,scope:{...current.scope,trace:d.scope.trace}}};
  if(d?.graze?.at>from&&d.graze.at<=tick)return {...b,four:{...current,graze:d.graze}};
  if(after.six?.rollAt>from&&after.six.rollAt<=tick)return {...b,six:after.six};
  return b;
}

// Gameplay trails are retained in reduced motion too. Reject a segment across
// a seek, warp or an out-of-order sample rather than inventing a trajectory.
export function traces317(c,players,tick,paths){
  for(const b of players){
    const phi=b.phiSpin;
    const shots=players.filter(p=>p.four?.shot?.targetId===b.id);
    if(!(tick<phi?.until||shots.length)){
      paths.delete(b.id);continue;
    }
    const points=paths.get(b.id)||[],last=points.at(-1);
    if(last&&(b.teleportedAt>last.tick||last.tick>tick||tick-last.tick>13||
      Math.hypot(last.x-b.x,last.y-b.y)>b.r*5))points.length=0;
    if(!points.length||tick-last.tick>=1){
      if(points.length===22)points.shift();
      points.push({x:b.x,y:b.y,tick});paths.set(b.id,points);
    }
    if(!(tick<phi?.until))continue;
    c.save();c.beginPath();
    for(const p of points)if(p.tick>=phi.from)c.lineTo(p.x,p.y);
    c.lineTo(b.x,b.y);c.lineJoin='round';c.strokeStyle='#ffd94a88';c.lineWidth=phi.first?7:4;c.stroke();
    c.strokeStyle='#fff6d5';c.lineWidth=1.7;c.stroke();
    c.translate(b.x,b.y);c.rotate((tick-phi.from)*phi.dir*.22);
    for(let i=0;i<2;i++){
      c.beginPath();c.arc(0,0,b.r+4,i*Math.PI,i*Math.PI+2.3);c.strokeStyle='#ffb533';c.lineWidth=2;c.stroke();
    }
    c.restore();
  }
}

// Only marks that are still in the owner's packet survive reconnect.
export function summonMarks317(c,players,tick){
  for(const owner of players.values())for(const mark of owner.link317||[]){
    const target=players.get(mark.targetId);
    if(!target?.alive||tick>=mark.until||!owner.alive)continue;
    const {x,y,r}=target,a=owner.slot?.endsWith('2')?2.5:.64;
    c.save();c.translate(x+(r+5)*Math.cos(a),y+(r+5)*(y>r+12?-1:1)*Math.sin(a));
    c.rotate(Math.PI/4);c.fillStyle='#8036c8';c.fillRect(-4,-4,8,8);
    c.strokeStyle='#ebcaff';c.lineWidth=1.5;c.strokeRect(-4,-4,8,8);c.restore();
  }
}

// Local accents belong to real, paid receipts. Existing contact feedback
// supplies the impact sound, camera pulse and text exactly once.
export function rewards317(c,fx,players,tick,o){
  const quiet=o.low||o.reduced||o.effects===false;
  for(const e of fx){
    const peak=e.type==='skill'&&e.kind==='pendulum-smash';
    if(!peak&&!(e.type==='hit'&&e.damage>0&&e.reward317))continue;
    const age=tick-e.tick;
    if(age<0||age>=16||!Number.isFinite(e.x+e.y))continue;
    if(['print','pantry','pure-lv20','golden'].includes(e.reward317))continue;
    const source=players.get(e.sourceId),target=players.get(e.targetId);
    const size=source?.r||16,k=quiet?.35:age/16;
    const dir=Math.atan2(e.ny||0,e.nx||0);
    c.save();
    // A rim may flash, but portraits and the tip of the swing stay legible.
    for(const b of [source,target]){
      if(!b)continue;
      c.beginPath();c.rect(-10,-10,2000,2000);c.moveTo(b.x+b.r*.68,b.y);
      c.arc(b.x,b.y,b.r*.68,0,tau);c.clip('evenodd');
    }
    c.translate(e.x,e.y);c.rotate(dir);c.scale(size/16,size/16);
    c.lineCap='round';c.lineJoin='round';c.lineWidth=2.4;c.globalAlpha*=1-(age/16)**2;
    const stroke=(color,...points)=>{
      c.beginPath();
      for(let i=0;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
      c.strokeStyle=color;c.stroke();
    };
    switch(peak?'swing':e.reward317){
      case 'bolt':
        for(const j of [-1,1])stroke('#ffea4f',-26,j*3,-4,j*(6+6*k),-8,j*2,19,j*12);
        break;
      case 'bloom':
        if(e.seedStage!==2)c.scale(.66,.66);
        for(let i=0;i<6;i++){
          c.rotate(tau/6);c.beginPath();c.ellipse(7+10*k,0,7,3,0,0,tau);
          c.fillStyle=i%2?'#f3ff85':'#ffa0e1';c.fill();
        }break;
      case 'ambush':
        c.rotate(-.72);stroke('#efb0ff',-19,6,-1,0,29,-5);stroke('#ffffff',-14,9,-3,4,22,-2);break;
      case 'chain':
        for(const x of [-8*k,10*k]){
          c.beginPath();c.ellipse(x,0,11,6,.65,0,tau);c.strokeStyle='#d397ff';c.stroke();
        }break;
      case 'return':
      case 'swing':
        for(let i=0;i<2;i++){
          c.beginPath();c.arc(0,0,(peak?12:6)+6*i+17*k,peak?0:5*k+i*Math.PI,peak?tau:5*k+i*Math.PI+4.2);
          c.strokeStyle=peak?'#ffd381':'#71ffff';c.stroke();
        }break;
      case 'crack':
        for(let i=0;i<4;i++){c.rotate(tau/4);stroke('#ffdd97',0,0,9,4,12,-1,18+8*k,2);}break;
      case 'heat':
        for(let i=0;i<2;i++){
          c.beginPath();c.arc(-12*i-18*k,0,18,-1.25,1.25);c.strokeStyle=i?'#ffa126':'#ff5647';c.stroke();
        }break;
      case 'fist':
        for(const j of [-1,1])stroke('#baff92',-28,j*(10+5*k),2,j*10,16,0);break;
    }
    c.restore();
  }
}

const windows={
  sig_brawler:'brawler',sig_one_punch:'one-punch',sig_taichi:'taichi',sig_rail:'rail'
};

const merged={
  sig_daldong:['pantry-twelve','pantry-complete'],sig_golden:['match-point'],
  sig_eclosion:['eclosion-open'],sig_slot:['slot-gem','slot-jackpot'],
  sig_pendulum:['pendulum-max'],sig_golden_spin:['phi-complete']
};

// A short guard can both start and end between two server snapshots.
// Project only committed receipts after the current snapshot, never a cooldown.
function armorAt(b,tick,frameTick,events){
  let s=b.superArmor;
  if(b.classId==='sig_pure_basic'&&!(b.abilityRevision>=24)){
    return s?.active===true&&s.mode==='permanent'&&s.reason==='pure-lv20'&&
      tick>=s.fromTick&&s.untilTick===null;
  }
  const reason=b.classId==='sig_pure_basic'?'pure-lv20':windows[b.classId];
  const allowed=b.abilityRevision>=24&&merged[b.classId]||[reason];
  if(!allowed[0])return false;
  if(s?.active!==true||s.mode!=='window'||!allowed.includes(s.reason))s=null;
  if(tick>frameTick)for(const e of events||[]){
    if(e.type!=='armor'||e.sourceId!==b.id||!allowed.includes(e.reason)||e.tick<=frameTick||e.tick>tick)continue;
    if(e.kind==='armor-start')s=e;
    if(e.kind==='armor-end'&&e.rootAttackId===(s?.root??s?.rootAttackId))s=null;
  }
  return s&&s.fromTick<=tick&&tick<s.untilTick?s:null;
}

// Called inside the sprite transform so the rim deforms with the ball.
export function drawSuperArmor(c,b,tick,frameTick=tick,events){
  if(!b.alive)return false;
  const guard=armorAt(b,tick,frameTick,events);
  if(b.abilityRevision>=24&&b.classId==='sig_pure_basic'&&b.level>=19){
    const r=b.r+2;
    c.save();
    c.strokeStyle=guard?'#e8faff':'#ffa578';c.lineWidth=guard?2.4:1.4;
    if(guard){
      c.beginPath();c.arc(0,0,r,0,2*Math.PI);c.stroke();
      if(guard.untilTick-tick<=30){
        for(let i=0;i<3;i++){
          c.rotate(2*Math.PI/3);c.beginPath();
          c.moveTo(0,-r-4);c.lineTo(-2,-r);c.lineTo(2,-r);c.lineTo(0,-r+4);
          c.strokeStyle='#552c41';c.lineWidth=3;c.stroke();
          c.strokeStyle='#ffb461';c.lineWidth=1.4;c.stroke();
        }
      }
    }else for(let i=0;i<3;i++){
      c.rotate(2*Math.PI/3);c.beginPath();c.arc(0,0,r+.8,.3,1.8);c.stroke();
    }
    c.restore();return !!guard;
  }
  if(!guard)return false;
  const pure=b.classId==='sig_pure_basic';
  c.save();
  c.beginPath();
  const active=b.abilityRevision>=24&&merged[b.classId];
  c.arc(0,0,b.r+(active?3:.4),0,2*Math.PI);
  c.strokeStyle=active?'#b1fff7':pure?'#edf3facc':b.color;
  c.lineWidth=active?2.1:pure?.75:1.05;
  c.stroke();
  c.restore();
  return true;
}

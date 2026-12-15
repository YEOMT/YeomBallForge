const windows={
  sig_brawler:'brawler',sig_one_punch:'one-punch',sig_taichi:'taichi',sig_rail:'rail'
};

// A short guard can both start and end between two server snapshots.
// Project only committed receipts after the current snapshot, never a cooldown.
function armorAt(b,tick,frameTick,events){
  let s=b.superArmor;
  if(b.classId==='sig_pure_basic'){
    return s?.active===true&&s.mode==='permanent'&&s.reason==='pure-lv20'&&
      tick>=s.fromTick&&s.untilTick===null;
  }
  const reason=windows[b.classId];
  if(!reason)return false;
  if(s?.active!==true||s.mode!=='window'||s.reason!==reason)s=null;
  if(tick>frameTick)for(const e of events||[]){
    if(e.type!=='armor'||e.sourceId!==b.id||e.reason!==reason||e.tick<=frameTick||e.tick>tick)continue;
    if(e.kind==='armor-start')s=e;
    if(e.kind==='armor-end'&&e.rootAttackId===(s?.root??s?.rootAttackId))s=null;
  }
  return s&&s.fromTick<=tick&&tick<s.untilTick;
}

// Called inside the sprite transform so the rim deforms with the ball.
export function drawSuperArmor(c,b,tick,frameTick=tick,events){
  if(!b.alive||!armorAt(b,tick,frameTick,events))return false;
  const pure=b.classId==='sig_pure_basic';
  c.save();
  c.beginPath();
  c.arc(0,0,b.r+.4,0,2*Math.PI);
  c.strokeStyle=pure?'#edf3facc':b.color;
  c.lineWidth=pure?.75:1.05;
  c.stroke();
  c.restore();
  return true;
}

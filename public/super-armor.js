// Called inside the sprite transform so the rim deforms with the ball.
export function drawSuperArmor(c,b,tick){
  const armor=b.superArmor;
  if(!b.alive||armor?.active!==true||tick<armor.fromTick)return false;
  if(b.classId!=='sig_pure_basic'||armor.mode!=='permanent'||
    armor.reason!=='pure-lv20'||armor.untilTick!==null)return false;
  c.save();
  c.beginPath();
  c.arc(0,0,b.r+.4,0,2*Math.PI);
  c.strokeStyle='#edf3facc';
  c.lineWidth=.75;
  c.stroke();
  c.restore();
  return true;
}
